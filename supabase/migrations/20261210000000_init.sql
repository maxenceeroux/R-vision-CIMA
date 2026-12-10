-- CIMA revision app: initial schema (contract: docs/DATA.md)
-- Supabase stores only users and progress; cards/fiches are bundled in the app.

-- ---------------------------------------------------------------------------
-- Private schema (not exposed by PostgREST) for internal helpers
-- ---------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  class_code   text,
  created_at   timestamptz not null default now()
);

create table public.card_states (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  card_id    text not null,
  subject    text,
  state      jsonb,                         -- ts-fsrs Card
  due        timestamptz,
  flagged    boolean not null default false, -- "revoir"
  mastered   boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, card_id)
);

create table public.attempts (
  id         bigserial primary key,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  card_id    text not null,
  subject    text,
  chapter    int,
  section    text,
  correct    boolean not null,
  mode       text check (mode in ('swipe', 'exam')),
  ms         int,
  created_at timestamptz not null default now()
);

create table public.exam_sessions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  subject    text,
  total      int,
  correct    int,
  by_section jsonb,
  duration_s int,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
create index card_states_user_due_idx    on public.card_states (user_id, due);
create index attempts_user_created_idx   on public.attempts (user_id, created_at);
create index exam_sessions_user_created_idx on public.exam_sessions (user_id, created_at);
create index profiles_class_code_idx     on public.profiles (class_code);

-- ---------------------------------------------------------------------------
-- updated_at maintenance on card_states
-- ---------------------------------------------------------------------------
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger card_states_set_updated_at
  before update on public.card_states
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Profile auto-creation on signup
-- ---------------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, class_code)
  values (
    new.id,
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    nullif(btrim(new.raw_user_meta_data ->> 'class_code'), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function private.handle_new_user() from public;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles      enable row level security;
alter table public.card_states   enable row level security;
alter table public.attempts      enable row level security;
alter table public.exam_sessions enable row level security;

-- profiles: each user reads / creates / updates only their own row.
-- (Classmates are visible only through leaderboard_weekly.)
create policy "profiles_select_own" on public.profiles
  for select to authenticated
  using ((select auth.uid()) = id);

create policy "profiles_insert_own" on public.profiles
  for insert to authenticated
  with check ((select auth.uid()) = id);

create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- card_states: full CRUD on own rows (app upserts).
create policy "card_states_select_own" on public.card_states
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "card_states_insert_own" on public.card_states
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "card_states_update_own" on public.card_states
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "card_states_delete_own" on public.card_states
  for delete to authenticated using ((select auth.uid()) = user_id);

-- attempts: own rows only.
create policy "attempts_select_own" on public.attempts
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "attempts_insert_own" on public.attempts
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "attempts_delete_own" on public.attempts
  for delete to authenticated using ((select auth.uid()) = user_id);

-- exam_sessions: own rows only.
create policy "exam_sessions_select_own" on public.exam_sessions
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "exam_sessions_insert_own" on public.exam_sessions
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "exam_sessions_delete_own" on public.exam_sessions
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Table privileges: no anonymous access to progress data.
revoke all on public.profiles, public.card_states, public.attempts, public.exam_sessions from anon;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.card_states to authenticated;
grant select, insert, delete on public.attempts to authenticated;
grant select, insert, delete on public.exam_sessions to authenticated;
grant usage, select on sequence public.attempts_id_seq to authenticated;

-- ---------------------------------------------------------------------------
-- Streak: consecutive days (Europe/Paris) with >= 1 attempt, ending today
-- or yesterday (a streak is not broken before the user has played today).
-- ---------------------------------------------------------------------------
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

-- Caller's class code (null if none).
create or replace function private.my_class_code()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.class_code from public.profiles p where p.id = (select auth.uid());
$$;

revoke all on function private.my_class_code() from public;
grant execute on function private.my_class_code() to authenticated;

-- Public RPC: get_streak(uid). Only for self or a classmate (same class_code);
-- returns 0 for anyone else, so it cannot be used to probe other users.
create or replace function public.get_streak(uid uuid)
returns int
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null then
    return 0;
  end if;
  if uid <> v_me and not exists (
    select 1
    from public.profiles p
    where p.id = uid
      and p.class_code is not null
      and p.class_code = private.my_class_code()
  ) then
    return 0;
  end if;
  return private.compute_streak(uid);
end;
$$;

revoke all on function public.get_streak(uuid) from public, anon;
grant execute on function public.get_streak(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Leaderboard
-- Security definer row source restricted to the caller's class_code
-- (or only the caller when they have no class). Exposes no email.
-- ---------------------------------------------------------------------------
create or replace function private.leaderboard_weekly_rows()
returns table (
  user_id      uuid,
  display_name text,
  class_code   text,
  xp           int,
  streak_days  int
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select p.id, p.class_code
    from public.profiles p
    where p.id = (select auth.uid())
  ),
  members as (
    select p.id, p.display_name, p.class_code
    from public.profiles p, me
    where p.id = me.id
       or (me.class_code is not null and p.class_code = me.class_code)
  )
  select
    m.id,
    m.display_name,
    m.class_code,
    coalesce((
      select sum(case when a.correct then 10 else 2 end)::int
      from public.attempts a
      where a.user_id = m.id
        and a.created_at >= now() - interval '7 days'
    ), 0) as xp,
    private.compute_streak(m.id) as streak_days
  from members m;
$$;

revoke all on function private.leaderboard_weekly_rows() from public;
grant execute on function private.leaderboard_weekly_rows() to authenticated;

create view public.leaderboard_weekly
with (security_invoker = on)
as
  select user_id, display_name, class_code, xp, streak_days
  from private.leaderboard_weekly_rows();

revoke all on public.leaderboard_weekly from public, anon;
grant select on public.leaderboard_weekly to authenticated;
