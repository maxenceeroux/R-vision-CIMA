-- CIMA revision app v3: every piece of progress follows the account, not the
-- device (contract: docs/DATA.md, section "v3").
--
--   1. attempts.mode accepts 'lesson' (lesson quiz / check / case answers);
--      XP, streak and leaderboards count them (explicitly listed modes).
--   2. lesson_progress: one row per (user, lesson), best result kept server-side.
--   3. profiles.settings: per-account preferences (jsonb, last write wins).
--   4. exam_sessions.details: answers of a mock exam, to review it on any device.
--   5. mcs_drafts: MCS case-study drafts and self-marking (last write wins).
--
-- Idempotent: IF NOT EXISTS / OR REPLACE / DROP ... IF EXISTS everywhere.
-- RLS: owner only on every new table. No secret in this file.

-- ===========================================================================
-- 1. attempts.mode: 'swipe' | 'exam' | 'lesson'
-- ===========================================================================
alter table public.attempts drop constraint if exists attempts_mode_check;
alter table public.attempts
  add constraint attempts_mode_check check (mode in ('swipe', 'exam', 'lesson'));

-- Lesson answers use card_id = '<lesson_id>-<screen key>' (not a bundled card).
-- Streak (v1 contract, same signature): any answer of any listed mode counts.
create or replace function private.compute_streak(p_uid uuid)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  with days as (
    select distinct (a.created_at at time zone 'Europe/Paris')::date as d
    from public.attempts a
    where a.user_id = p_uid
      and coalesce(a.mode, 'swipe') in ('swipe', 'exam', 'lesson')
  ),
  grouped as (
    select d, d + (row_number() over (order by d desc))::int as grp
    from days
  ),
  latest as (
    select d, grp from grouped order by d desc limit 1
  )
  select coalesce((
    select count(*)::int
    from grouped g, latest l
    where g.grp = l.grp
      and l.d >= (now() at time zone 'Europe/Paris')::date - 1
  ), 0);
$$;
revoke all on function private.compute_streak(uuid) from public;
grant execute on function private.compute_streak(uuid) to service_role;

-- Leaderboard rows (v2 contract unchanged: same columns, same view).
-- xp / accuracy / answered / progress_delta now explicitly include lesson answers.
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
      and coalesce(a.mode, 'swipe') in ('swipe', 'exam', 'lesson')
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

-- The view is unchanged; recreated only if missing (fresh database).
do $$
begin
  if to_regclass('public.leaderboard_weekly') is null then
    execute $v$
      create view public.leaderboard_weekly
      with (security_invoker = on)
      as
        select user_id, username, first_name, avatar_url, class_code,
               xp, streak_days, accuracy, answered, best_exam_pct, progress_delta
        from private.leaderboard_weekly_rows()
    $v$;
  end if;
end;
$$;
revoke all on public.leaderboard_weekly from public, anon;
grant select on public.leaderboard_weekly to authenticated;

-- ===========================================================================
-- 2. lesson_progress (owner only). The best result always wins: an upsert
-- from a stale device can never lower stars / best_score / attempts_count.
-- ===========================================================================
create table if not exists public.lesson_progress (
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  lesson_id      text not null check (char_length(lesson_id) between 1 and 200),
  subject        text check (subject is null or subject in ('P2', 'E2', 'F2', 'MCS')),
  chapter        int,
  stars          smallint not null default 0 check (stars between 0 and 3),
  best_score     int not null default 0 check (best_score >= 0),
  quiz_total     int check (quiz_total is null or quiz_total >= 0),
  xp             int not null default 0 check (xp >= 0),
  attempts_count int not null default 0 check (attempts_count >= 0),
  completed_at   timestamptz,
  updated_at     timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

create index if not exists lesson_progress_user_subject_idx
  on public.lesson_progress (user_id, subject, chapter);
create index if not exists lesson_progress_user_updated_idx
  on public.lesson_progress (user_id, updated_at);

create or replace function private.lesson_progress_keep_best()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.user_id        := old.user_id;
  new.stars          := greatest(old.stars, new.stars);
  new.best_score     := greatest(old.best_score, new.best_score);
  new.xp             := greatest(old.xp, new.xp);
  new.attempts_count := greatest(old.attempts_count, new.attempts_count);
  new.completed_at   := greatest(old.completed_at, new.completed_at); -- nulls ignored
  new.updated_at     := greatest(old.updated_at, new.updated_at);
  new.subject        := coalesce(new.subject, old.subject);
  new.chapter        := coalesce(new.chapter, old.chapter);
  new.quiz_total     := coalesce(new.quiz_total, old.quiz_total);
  return new;
end;
$$;
revoke all on function private.lesson_progress_keep_best() from public;

drop trigger if exists lesson_progress_keep_best on public.lesson_progress;
create trigger lesson_progress_keep_best
  before update on public.lesson_progress
  for each row execute function private.lesson_progress_keep_best();

alter table public.lesson_progress enable row level security;
drop policy if exists "lesson_progress_select_own" on public.lesson_progress;
create policy "lesson_progress_select_own" on public.lesson_progress
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "lesson_progress_insert_own" on public.lesson_progress;
create policy "lesson_progress_insert_own" on public.lesson_progress
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "lesson_progress_update_own" on public.lesson_progress;
create policy "lesson_progress_update_own" on public.lesson_progress
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists "lesson_progress_delete_own" on public.lesson_progress;
create policy "lesson_progress_delete_own" on public.lesson_progress
  for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on public.lesson_progress from public, anon, authenticated;
grant select, insert, update, delete on public.lesson_progress to authenticated;

-- ===========================================================================
-- 3. profiles.settings: per-account preferences (question language,
-- confidence scale, session size, selected subject, learning-path subject,
-- onboarding seen...). The app writes the whole object with an ISO
-- `updated_at` key; an older object never replaces a newer one.
-- ===========================================================================
alter table public.profiles
  add column if not exists settings jsonb not null default '{}'::jsonb;

alter table public.profiles
  drop constraint if exists profiles_settings_check,
  add  constraint profiles_settings_check
    check (jsonb_typeof(settings) = 'object' and pg_column_size(settings) <= 8192);

create or replace function private.profiles_settings_lww()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.settings is distinct from old.settings
     and coalesce(new.settings ->> 'updated_at', '') < coalesce(old.settings ->> 'updated_at', '') then
    new.settings := old.settings;
  end if;
  return new;
end;
$$;
revoke all on function private.profiles_settings_lww() from public;

drop trigger if exists profiles_settings_lww on public.profiles;
create trigger profiles_settings_lww
  before update of settings on public.profiles
  for each row execute function private.profiles_settings_lww();

-- Column-level grant (v2 pattern: class_code and id stay immutable).
grant update (settings) on public.profiles to authenticated;

-- ===========================================================================
-- 4. exam_sessions.details: {card_ids: text[], responses: [], flags: bool[],
-- translated: bool[]} so a mock exam can be reviewed on another device.
-- The owner may fill it later (backfill of exams taken before v3); no other
-- column of exam_sessions becomes writable.
-- ===========================================================================
alter table public.exam_sessions
  add column if not exists details jsonb null;

alter table public.exam_sessions
  drop constraint if exists exam_sessions_details_check,
  add  constraint exam_sessions_details_check
    check (details is null or (jsonb_typeof(details) = 'object' and pg_column_size(details) <= 65536));

drop policy if exists "exam_sessions_update_own" on public.exam_sessions;
create policy "exam_sessions_update_own" on public.exam_sessions
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
grant update (details) on public.exam_sessions to authenticated;

-- ===========================================================================
-- 5. mcs_drafts: MCS answer draft + self-marking, one row per (user, task).
-- Last write wins on the client timestamp: an older write is ignored.
-- ===========================================================================
create table if not exists public.mcs_drafts (
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  task_id      text not null check (char_length(task_id) between 1 and 200),
  text         text not null default '' check (char_length(text) <= 100000),
  self_marks   jsonb not null default '[]'::jsonb check (jsonb_typeof(self_marks) = 'array'),
  elapsed_s    int not null default 0 check (elapsed_s >= 0),
  started_at   timestamptz,
  submitted_at timestamptz,
  updated_at   timestamptz not null default now(),
  primary key (user_id, task_id)
);

create index if not exists mcs_drafts_user_updated_idx
  on public.mcs_drafts (user_id, updated_at);

create or replace function private.mcs_drafts_lww()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.updated_at < old.updated_at then
    return null; -- stale write (other device already newer): keep the row
  end if;
  new.user_id := old.user_id;
  return new;
end;
$$;
revoke all on function private.mcs_drafts_lww() from public;

drop trigger if exists mcs_drafts_lww on public.mcs_drafts;
create trigger mcs_drafts_lww
  before update on public.mcs_drafts
  for each row execute function private.mcs_drafts_lww();

alter table public.mcs_drafts enable row level security;
drop policy if exists "mcs_drafts_select_own" on public.mcs_drafts;
create policy "mcs_drafts_select_own" on public.mcs_drafts
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "mcs_drafts_insert_own" on public.mcs_drafts;
create policy "mcs_drafts_insert_own" on public.mcs_drafts
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "mcs_drafts_update_own" on public.mcs_drafts;
create policy "mcs_drafts_update_own" on public.mcs_drafts
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists "mcs_drafts_delete_own" on public.mcs_drafts;
create policy "mcs_drafts_delete_own" on public.mcs_drafts
  for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on public.mcs_drafts from public, anon, authenticated;
grant select, insert, update, delete on public.mcs_drafts to authenticated;
