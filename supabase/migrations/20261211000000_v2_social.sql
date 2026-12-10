-- CIMA revision app v2: class codes, richer profiles, avatars, leaderboards,
-- class challenge, badges, push reminders (contract: docs/DATA_V2.md).
--
-- Idempotent: every object is created with IF NOT EXISTS / OR REPLACE, or
-- dropped first, so the file can be re-run safely.
-- No secret, URL or class code is written here: the reminder job reads its
-- URL and shared secret from Supabase Vault at run time (see docs/deploy.md).

-- ===========================================================================
-- 1. Class codes (sign-up gate)
-- ===========================================================================
create table if not exists public.class_codes (
  code       text primary key check (char_length(btrim(code)) between 3 and 40),
  label      text,
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

-- Codes are matched case-insensitively ("cima-2026" == "CIMA-2026").
create unique index if not exists class_codes_code_lower_key
  on public.class_codes (lower(code));

-- Nobody reads or writes class codes through the API: only the sign-up
-- trigger (security definer) and the owner (SQL editor / service role).
alter table public.class_codes enable row level security;
revoke all on public.class_codes from public, anon, authenticated;

-- ===========================================================================
-- 2. profiles: new columns and constraints
-- ===========================================================================
alter table public.profiles
  add column if not exists first_name        text,
  add column if not exists username          text,
  add column if not exists avatar_url        text,
  add column if not exists daily_goal_min    int not null default 15,
  add column if not exists subjects          text[] not null default '{P2,E2,F2,MCS}',
  add column if not exists reminder_hour     smallint,
  add column if not exists reminders_enabled boolean not null default false;

alter table public.profiles
  drop constraint if exists profiles_first_name_len,
  add  constraint profiles_first_name_len
    check (first_name is null or char_length(first_name) between 1 and 50),
  drop constraint if exists profiles_username_format,
  add  constraint profiles_username_format
    check (username is null or username ~ '^[a-z0-9_.-]{3,20}$'),
  drop constraint if exists profiles_daily_goal_min_check,
  add  constraint profiles_daily_goal_min_check
    check (daily_goal_min in (5, 10, 15, 20, 30)),
  drop constraint if exists profiles_subjects_check,
  add  constraint profiles_subjects_check
    check (subjects <@ array['P2', 'E2', 'F2', 'MCS']::text[]),
  drop constraint if exists profiles_reminder_hour_check,
  add  constraint profiles_reminder_hour_check
    check (reminder_hour is null or reminder_hour between 0 and 23);

-- Case-insensitive uniqueness (usernames are also lower-cased on write).
create unique index if not exists profiles_username_lower_key
  on public.profiles (lower(username));

-- Normalisation + avatar_url guard on every write.
-- avatar_url must point to the user's own file in the avatars bucket, either
-- as a public URL (.../storage/v1/object/public/avatars/<id>/avatar.<ext>[?v=])
-- or as the bare storage path (<id>/avatar.<ext>). This prevents using the
-- leaderboard to show classmates an arbitrary external image.
create or replace function private.profiles_normalize()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_path text;
begin
  new.username   := nullif(lower(btrim(new.username)), '');
  new.first_name := nullif(btrim(new.first_name), '');
  new.avatar_url := nullif(btrim(new.avatar_url), '');
  if new.avatar_url is not null then
    v_path := new.id::text || '/avatar\.(jpg|jpeg|png|webp)(\?[A-Za-z0-9=&_.-]*)?$';
    if not (
         new.avatar_url ~ ('^https?://[^/?#]+/storage/v1/object/public/avatars/' || v_path)
      or new.avatar_url ~ ('^' || v_path)
    ) then
      raise exception 'avatar_url must reference the caller''s own avatars/<user_id>/avatar.<ext> file'
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_normalize on public.profiles;
create trigger profiles_normalize
  before insert or update on public.profiles
  for each row execute function private.profiles_normalize();

-- Client privileges: rows are created only by the sign-up trigger, and the
-- client may update only these columns (class_code and id are immutable).
drop policy if exists "profiles_insert_own" on public.profiles;
revoke insert, update on public.profiles from authenticated;
grant update (display_name, exam_date, first_name, username, avatar_url,
              daily_goal_min, subjects, reminder_hour, reminders_enabled)
  on public.profiles to authenticated;

-- ===========================================================================
-- 3. Sign-up trigger: reject unknown / inactive class codes
-- ===========================================================================
-- raw_user_meta_data keys read at sign-up: class_code (required),
-- first_name, username, daily_goal_min (optional).
-- Errors (exception message, for the client when GoTrue propagates it;
-- otherwise GoTrue answers "Database error saving new user"):
--   invalid_class_code  unknown or inactive class code
--   invalid_username    username not matching ^[a-z0-9_.-]{3,20}$
--   username_taken      username already used (case-insensitive)
-- The app should call public.username_available() before signing up.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_input    text := nullif(btrim(new.raw_user_meta_data ->> 'class_code'), '');
  v_code     text;
  v_first    text := left(nullif(btrim(new.raw_user_meta_data ->> 'first_name'), ''), 50);
  v_username text := nullif(lower(btrim(new.raw_user_meta_data ->> 'username')), '');
  v_goal     text := btrim(new.raw_user_meta_data ->> 'daily_goal_min');
begin
  select c.code into v_code
  from public.class_codes c
  where lower(c.code) = lower(v_input)
    and c.active;

  if v_code is null then
    raise exception 'invalid_class_code'
      using errcode = 'P0001',
            hint    = 'Sign-up requires an active class code (public.class_codes).';
  end if;

  if v_username is not null then
    if v_username !~ '^[a-z0-9_.-]{3,20}$' then
      raise exception 'invalid_username' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.profiles p where lower(p.username) = v_username) then
      raise exception 'username_taken' using errcode = 'P0001';
    end if;
  end if;

  insert into public.profiles (id, display_name, class_code, first_name, username, daily_goal_min)
  values (
    new.id,
    coalesce(v_first, v_username, nullif(split_part(coalesce(new.email, ''), '@', 1), '')),
    v_code,
    v_first,
    v_username,
    case when v_goal in ('5', '10', '15', '20', '30') then v_goal::int else 15 end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function private.handle_new_user() from public;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ===========================================================================
-- 4. Storage: avatars bucket (public read, 2 MB, jpeg/png/webp)
-- ===========================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Public read goes through the public URL (no SELECT policy needed, and no
-- bucket-wide listing). Owners may read/list their own folder (needed by
-- upsert) and write only <user_id>/avatar.<ext>.
drop policy if exists "avatars_select_own" on storage.objects;
create policy "avatars_select_own" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "avatars_insert_own" on storage.objects;
create policy "avatars_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ ('^' || (select auth.uid())::text || '/avatar\.(jpg|jpeg|png|webp)$')
  );

drop policy if exists "avatars_update_own" on storage.objects;
create policy "avatars_update_own" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ ('^' || (select auth.uid())::text || '/avatar\.(jpg|jpeg|png|webp)$')
  );

drop policy if exists "avatars_delete_own" on storage.objects;
create policy "avatars_delete_own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- ===========================================================================
-- 5. Helpers
-- ===========================================================================
-- True when uid is the caller or a member of the caller's class.
create or replace function private.is_classmate(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select uid = (select auth.uid())
      or exists (
        select 1
        from public.profiles p
        where p.id = uid
          and p.class_code is not null
          and p.class_code = private.my_class_code()
      );
$$;

revoke all on function private.is_classmate(uuid) from public;
grant execute on function private.is_classmate(uuid) to authenticated;

-- ===========================================================================
-- 6. get_streak: fix "security definer function executable" advisor warning
-- The checked logic moves to the private schema (not exposed by the API);
-- public.get_streak becomes a SECURITY INVOKER wrapper with the same signature.
-- ===========================================================================
create or replace function private.get_streak_checked(uid uuid)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (select auth.uid()) is null then 0
    when not private.is_classmate(uid) then 0
    else private.compute_streak(uid)
  end;
$$;

revoke all on function private.get_streak_checked(uuid) from public;
grant execute on function private.get_streak_checked(uuid) to authenticated;

create or replace function public.get_streak(uid uuid)
returns int
language sql
stable
security invoker
set search_path = ''
as $$
  select private.get_streak_checked(uid);
$$;

revoke all on function public.get_streak(uuid) from public, anon;
grant execute on function public.get_streak(uuid) to authenticated;

-- ===========================================================================
-- 6b. username_available(name): sign-up / profile helper, callable by anon.
-- Same pattern as get_streak: the security definer lookup lives in the
-- private schema (not exposed), public wrapper is SECURITY INVOKER.
-- Returns only a boolean: false when the name is invalid or already taken.
-- ===========================================================================
create or replace function private.username_available(name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(lower(btrim(name)), '') ~ '^[a-z0-9_.-]{3,20}$'
     and not exists (
       select 1 from public.profiles p
       where lower(p.username) = lower(btrim(name))
         and p.id is distinct from (select auth.uid())
     );
$$;

revoke all on function private.username_available(text) from public;
grant usage on schema private to anon;
grant execute on function private.username_available(text) to anon, authenticated;

create or replace function public.username_available(name text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select private.username_available(name);
$$;

revoke all on function public.username_available(text) from public;
grant execute on function public.username_available(text) to anon, authenticated;

-- ===========================================================================
-- 7. Leaderboard (week = Monday 00:00 Europe/Paris -> now)
-- Same pattern as v1: security definer row source restricted to the caller's
-- class (or the caller alone without class), exposed through a
-- security_invoker view. No email is exposed.
--   xp             10 per correct, 2 per wrong attempt this week (exam blanks
--                  are never logged as attempts, so they are excluded)
--   accuracy       100 * correct / answered this week, percentage points
--                  0..100 rounded to 1 decimal (null if 0 answered); the UI
--                  ranks it only when answered >= 50
--   best_exam_pct  best mock exam score this week, 0..100, 1 decimal (null if none)
--   progress_delta accuracy this week - accuracy last week, percentage points
--                  (1 decimal), null unless both weeks have >= 30 answers
-- ===========================================================================
drop view if exists public.leaderboard_weekly;
drop function if exists private.leaderboard_weekly_rows();

create or replace function private.leaderboard_weekly_rows()
returns table (
  user_id        uuid,
  username       text,
  first_name     text,
  avatar_url     text,
  class_code     text,
  xp             int,
  streak_days    int,
  accuracy       numeric,
  answered       int,
  best_exam_pct  numeric,
  progress_delta numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  with bounds as (
    select
      date_trunc('week', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris' as ws,
      (date_trunc('week', now() at time zone 'Europe/Paris') - interval '7 days')
        at time zone 'Europe/Paris' as lws
  ),
  me as (
    select p.id, p.class_code
    from public.profiles p
    where p.id = (select auth.uid())
  ),
  members as (
    select p.id, p.username, p.first_name, p.avatar_url, p.class_code
    from public.profiles p, me
    where p.id = me.id
       or (me.class_code is not null and p.class_code = me.class_code)
  ),
  att as (
    select
      a.user_id,
      count(*) filter (where a.created_at >= b.ws)                 as n_week,
      count(*) filter (where a.created_at >= b.ws and a.correct)   as ok_week,
      count(*) filter (where a.created_at <  b.ws)                 as n_prev,
      count(*) filter (where a.created_at <  b.ws and a.correct)   as ok_prev
    from public.attempts a, bounds b
    where a.user_id in (select id from members)
      and a.created_at >= b.lws
    group by a.user_id
  ),
  ex as (
    select e.user_id, max(round(100.0 * e.correct / e.total, 1)) as best
    from public.exam_sessions e, bounds b
    where e.user_id in (select id from members)
      and e.created_at >= b.ws
      and e.total > 0
    group by e.user_id
  )
  select
    m.id,
    m.username,
    m.first_name,
    m.avatar_url,
    m.class_code,
    coalesce(10 * att.ok_week + 2 * (att.n_week - att.ok_week), 0)::int,
    private.compute_streak(m.id),
    case when att.n_week > 0
      then round(100.0 * att.ok_week / att.n_week, 1) end,
    coalesce(att.n_week, 0)::int,
    ex.best,
    case when att.n_week >= 30 and att.n_prev >= 30
      then round(100.0 * att.ok_week / att.n_week - 100.0 * att.ok_prev / att.n_prev, 1) end
  from members m
  left join att on att.user_id = m.id
  left join ex  on ex.user_id  = m.id;
$$;

revoke all on function private.leaderboard_weekly_rows() from public;
grant execute on function private.leaderboard_weekly_rows() to authenticated;

create view public.leaderboard_weekly
with (security_invoker = on)
as
  select user_id, username, first_name, avatar_url, class_code,
         xp, streak_days, accuracy, answered, best_exam_pct, progress_delta
  from private.leaderboard_weekly_rows();

revoke all on public.leaderboard_weekly from public, anon;
grant select on public.leaderboard_weekly to authenticated;

-- ===========================================================================
-- 8. Class challenge: correct answers of the class this week vs target
-- target = 300 x active members (members with >= 1 attempt this week or last
-- week; at least 1). One row for the caller's class, none without class.
-- ===========================================================================
drop view if exists public.class_challenge;

create or replace function private.class_challenge_rows()
returns table (
  class_code    text,
  week_start    date,
  correct_total int,
  target        int
)
language sql
stable
security definer
set search_path = ''
as $$
  with bounds as (
    select
      date_trunc('week', now() at time zone 'Europe/Paris') as ws_local,
      date_trunc('week', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris' as ws,
      (date_trunc('week', now() at time zone 'Europe/Paris') - interval '7 days')
        at time zone 'Europe/Paris' as lws
  ),
  cls as (
    select private.my_class_code() as code
  ),
  members as (
    select p.id
    from public.profiles p, cls
    where cls.code is not null and p.class_code = cls.code
  )
  select
    cls.code,
    b.ws_local::date,
    coalesce((
      select count(*)::int
      from public.attempts a
      where a.user_id in (select id from members)
        and a.created_at >= b.ws
        and a.correct
    ), 0),
    300 * greatest(1, (
      select count(distinct a.user_id)::int
      from public.attempts a
      where a.user_id in (select id from members)
        and a.created_at >= b.lws
    ))
  from cls, bounds b
  where cls.code is not null;
$$;

revoke all on function private.class_challenge_rows() from public;
grant execute on function private.class_challenge_rows() to authenticated;

create view public.class_challenge
with (security_invoker = on)
as
  select class_code, week_start, correct_total, target
  from private.class_challenge_rows();

revoke all on public.class_challenge from public, anon;
grant select on public.class_challenge to authenticated;

-- ===========================================================================
-- 9. Badges (written only by private.award_badges, readable by classmates)
-- Ids and rules mirror app/src/lib/badges.ts; times are Europe/Paris.
--   first_step      >= 1 answer
--   early_bird      an answer between 04:00 and 07:59
--   night_owl       an answer between 23:00 and 03:59
--   sniper          a swipe session (gaps <= 30 min) of >= 10 cards, all correct
--   streak_7/_30    best tolerant streak (one missed day does not break it)
--   revenge         a card answered correctly after >= 3 earlier failures
--   centurion       >= 100 correct answers     thousand   >= 1000 correct
--   turbo_day       >= 100 answers in one day
--   lightning       >= 25 correct answers in under 10 s each
--   zen             >= 50 correct answers with confidence 4 or 5
--   weekend_warrior answers on a Saturday and the following Sunday
--   first_mock      >= 1 mock exam             mock_pass  round(150*correct/total) >= 100
--   polyglot        NOT awarded server-side: it needs the content coverage
--                   (subject:section list) that only the app bundles; the app
--                   computes it locally.
-- ===========================================================================
create table if not exists public.badges (
  user_id   uuid not null references auth.users (id) on delete cascade,
  badge     text not null check (badge ~ '^[a-z0-9_]{2,40}$'),
  earned_at timestamptz not null default now(),
  primary key (user_id, badge)
);

alter table public.badges enable row level security;

drop policy if exists "badges_select_classmates" on public.badges;
create policy "badges_select_classmates" on public.badges
  for select to authenticated
  using (private.is_classmate(user_id));

revoke all on public.badges from public, anon, authenticated;
grant select on public.badges to authenticated;

-- Statement-level trigger function: evaluates every badge rule once per
-- user present in the inserted rows (transition table "new_rows").
create or replace function private.award_badges()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  with u as (
    select distinct n.user_id from new_rows n where n.user_id is not null
  ),
  a as (
    select
      x.user_id, x.card_id, x.correct, x.mode, x.ms, x.confidence, x.created_at,
      (x.created_at at time zone 'Europe/Paris')                 as local_ts,
      (x.created_at at time zone 'Europe/Paris')::date           as local_day,
      extract(hour from x.created_at at time zone 'Europe/Paris') as local_hour,
      coalesce(sum(case when not x.correct then 1 else 0 end) over (
        partition by x.user_id, x.card_id order by x.created_at, x.id
        rows between unbounded preceding and 1 preceding), 0)    as prior_fails
    from public.attempts x
    where x.user_id in (select user_id from u)
  ),
  -- swipe sessions: a new session starts after a gap > 30 min
  sw as (
    select user_id, correct,
      sum(case when gap is null or gap > interval '30 minutes' then 1 else 0 end)
        over (partition by user_id order by created_at, rn) as sid
    from (
      select user_id, correct, created_at,
        row_number() over (partition by user_id order by created_at) as rn,
        created_at - lag(created_at) over (partition by user_id order by created_at) as gap
      from a where mode = 'swipe'
    ) t
  ),
  sessions as (
    select user_id, count(*) as n, bool_and(correct) as all_ok
    from sw group by user_id, sid
  ),
  -- tolerant streak: consecutive study days with gaps of at most 2 days
  d as (
    select user_id, local_day,
      local_day - lag(local_day) over (partition by user_id order by local_day) as gap
    from (select distinct user_id, local_day from a) t
  ),
  runs as (
    select user_id,
      sum(case when gap is null or gap > 2 then 1 else 0 end)
        over (partition by user_id order by local_day) as run_id
    from d
  ),
  streaks as (
    select user_id, max(n) as best
    from (select user_id, run_id, count(*) as n from runs group by user_id, run_id) r
    group by user_id
  ),
  per_day as (
    select user_id, max(n) as best_day
    from (select user_id, local_day, count(*) as n from a group by user_id, local_day) t
    group by user_id
  ),
  s as (
    select
      u.user_id,
      (select count(*) from a where a.user_id = u.user_id)                          as total,
      (select count(*) from a where a.user_id = u.user_id and a.correct)            as n_ok,
      exists (select 1 from a where a.user_id = u.user_id
              and a.local_hour >= 4 and a.local_hour < 8)                           as early,
      exists (select 1 from a where a.user_id = u.user_id
              and (a.local_hour >= 23 or a.local_hour < 4))                         as night,
      exists (select 1 from sessions se where se.user_id = u.user_id
              and se.n >= 10 and se.all_ok)                                         as sniper,
      coalesce((select best from streaks st where st.user_id = u.user_id), 0)       as best_streak,
      exists (select 1 from a where a.user_id = u.user_id
              and a.correct and a.prior_fails >= 3)                                 as revenge,
      coalesce((select best_day from per_day pd where pd.user_id = u.user_id), 0)   as best_day,
      (select count(*) from a where a.user_id = u.user_id
        and a.correct and a.ms > 0 and a.ms < 10000)                                as n_fast,
      (select count(*) from a where a.user_id = u.user_id
        and a.correct and coalesce(a.confidence, 0) >= 4)                           as n_zen,
      exists (select 1 from d sat join d sun
                on sun.user_id = sat.user_id and sun.local_day = sat.local_day + 1
              where sat.user_id = u.user_id
                and extract(isodow from sat.local_day) = 6)                         as weekend,
      (select count(*) from public.exam_sessions e where e.user_id = u.user_id)     as n_exams,
      (select coalesce(max(round(150.0 * e.correct / e.total)), 0)
         from public.exam_sessions e
        where e.user_id = u.user_id and e.total > 0)                                as best_scaled
    from u
  ),
  earned (user_id, badge) as (
              select user_id, 'first_step'      from s where total >= 1
    union all select user_id, 'early_bird'      from s where early
    union all select user_id, 'night_owl'       from s where night
    union all select user_id, 'sniper'          from s where sniper
    union all select user_id, 'streak_7'        from s where best_streak >= 7
    union all select user_id, 'streak_30'       from s where best_streak >= 30
    union all select user_id, 'revenge'         from s where revenge
    union all select user_id, 'centurion'       from s where n_ok >= 100
    union all select user_id, 'thousand'        from s where n_ok >= 1000
    union all select user_id, 'turbo_day'       from s where best_day >= 100
    union all select user_id, 'lightning'       from s where n_fast >= 25
    union all select user_id, 'zen'             from s where n_zen >= 50
    union all select user_id, 'weekend_warrior' from s where weekend
    union all select user_id, 'first_mock'      from s where n_exams >= 1
    union all select user_id, 'mock_pass'       from s where best_scaled >= 100
  )
  insert into public.badges (user_id, badge)
  select e.user_id, e.badge from earned e
  where exists (select 1 from auth.users au where au.id = e.user_id)
  on conflict (user_id, badge) do nothing;
  return null;
end;
$$;

revoke all on function private.award_badges() from public;

drop trigger if exists attempts_award_badges on public.attempts;
create trigger attempts_award_badges
  after insert on public.attempts
  referencing new table as new_rows
  for each statement execute function private.award_badges();

drop trigger if exists exam_sessions_award_badges on public.exam_sessions;
create trigger exam_sessions_award_badges
  after insert on public.exam_sessions
  referencing new table as new_rows
  for each statement execute function private.award_badges();

-- ===========================================================================
-- 10. Push subscriptions (owner only)
-- ===========================================================================
create table if not exists public.push_subscriptions (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint   text primary key check (endpoint ~ '^https://'),
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);

create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists "push_subscriptions_select_own" on public.push_subscriptions;
create policy "push_subscriptions_select_own" on public.push_subscriptions
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "push_subscriptions_insert_own" on public.push_subscriptions;
create policy "push_subscriptions_insert_own" on public.push_subscriptions
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "push_subscriptions_update_own" on public.push_subscriptions;
create policy "push_subscriptions_update_own" on public.push_subscriptions
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists "push_subscriptions_delete_own" on public.push_subscriptions;
create policy "push_subscriptions_delete_own" on public.push_subscriptions
  for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.push_subscriptions from public, anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;

-- ===========================================================================
-- 11. Reminder targets (called by the send-reminders Edge Function with the
-- service role only): users with reminders on, whose reminder hour is the
-- current Paris hour, who have not answered anything today (Paris), with one
-- row per push subscription.
-- ===========================================================================
create or replace function public.reminder_targets(p_hour int default null)
returns table (
  user_id        uuid,
  endpoint       text,
  p256dh         text,
  auth           text,
  first_name     text,
  daily_goal_min int,
  streak_days    int,
  due_count      int
)
language sql
stable
security invoker
set search_path = ''
as $$
  with now_paris as (
    select
      coalesce(p_hour, extract(hour from now() at time zone 'Europe/Paris')::int) as h,
      date_trunc('day', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris' as day_start
  )
  select
    p.id,
    s.endpoint,
    s.p256dh,
    s.auth,
    p.first_name,
    p.daily_goal_min,
    private.compute_streak(p.id),
    (select count(*)::int from public.card_states c
      where c.user_id = p.id and c.due <= now() and not c.mastered)
  from public.profiles p
  join public.push_subscriptions s on s.user_id = p.id
  cross join now_paris n
  where p.reminders_enabled
    and p.reminder_hour = n.h
    and not exists (
      select 1 from public.attempts a
      where a.user_id = p.id and a.created_at >= n.day_start
    );
$$;

revoke all on function public.reminder_targets(int) from public, anon, authenticated;
grant usage on schema private to service_role;
grant execute on function private.compute_streak(uuid) to service_role;
grant execute on function public.reminder_targets(int) to service_role;
grant select on public.profiles, public.attempts, public.card_states,
                public.push_subscriptions to service_role;
grant delete on public.push_subscriptions to service_role;

-- ===========================================================================
-- 12. Hourly job: pg_cron + pg_net call the Edge Function.
-- URL and shared secret come from Vault (names below), never from this file:
--   select vault.create_secret('<https://<ref>.supabase.co/functions/v1/send-reminders>', 'send_reminders_url');
--   select vault.create_secret('<random secret, same as CRON_SECRET>', 'send_reminders_secret');
-- Extensions are created only where available (always the case on Supabase).
-- ===========================================================================
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
  end if;
end;
$$;

create or replace function private.invoke_send_reminders()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url    text;
  v_secret text;
begin
  select s.decrypted_secret into v_url
  from vault.decrypted_secrets s where s.name = 'send_reminders_url';
  select s.decrypted_secret into v_secret
  from vault.decrypted_secrets s where s.name = 'send_reminders_secret';

  if v_url is null or v_secret is null then
    raise warning 'send-reminders: vault secrets send_reminders_url / send_reminders_secret are missing';
    return null;
  end if;

  return net.http_post(
    url                  := v_url,
    headers              := jsonb_build_object(
                              'Content-Type', 'application/json',
                              'x-cron-secret', v_secret),
    body                 := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
end;
$$;

revoke all on function private.invoke_send_reminders() from public;

do $$
begin
  if to_regprocedure('cron.schedule(text,text,text)') is not null then
    -- cron.schedule upserts by job name: re-running keeps a single job.
    perform cron.schedule(
      'send-reminders-hourly',
      '0 * * * *',
      'select private.invoke_send_reminders()'
    );
  else
    raise notice 'pg_cron not available: hourly send-reminders job not scheduled';
  end if;
end;
$$;
