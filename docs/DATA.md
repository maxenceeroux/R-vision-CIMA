# Data contract (app ↔ Supabase)

Cards and fiches are bundled in the app from `content/` (offline-ready PWA). Supabase stores only users and progress.

Auth: Supabase email magic link. Redirect URL = app base URL.

Tables (schema `public`, RLS on all):
- `profiles` (id uuid pk = auth.users.id, display_name text, class_code text, exam_date date null /* P2 exam date, drives the J-xx countdown */, created_at timestamptz). Auto-created by trigger on signup. Read/update by owner only (RLS `profiles_*_own`); exam_date is not exposed to classmates.
- `card_states` (user_id uuid, card_id text, subject text, state jsonb /* ts-fsrs Card */, due timestamptz, flagged boolean default false /* "revoir" */, mastered boolean default false, updated_at timestamptz, pk(user_id, card_id)). Upsert by app.
- `attempts` (id bigserial, user_id, card_id text, subject text, chapter int, section text, correct boolean, mode text /* swipe|exam */, ms int, confidence smallint null check 1-5 /* self-rated before answering */, client_id text /* idempotency key `<card_id>|<created_at epoch ms>` */, created_at timestamptz default now(), unique(user_id, client_id)). App upserts with `onConflict: user_id,client_id, ignoreDuplicates` (ON CONFLICT DO NOTHING): a retried batch never duplicates. Legacy rows backfilled by migration `20261210010000`.
- `exam_sessions` (id uuid default gen_random_uuid(), user_id, subject text, total int, correct int, by_section jsonb, duration_s int, created_at timestamptz).
- View `leaderboard_weekly` (user_id, display_name, class_code, xp int /* 10 per correct, 2 per wrong attempt, last 7 days */, streak_days int). Readable by any authenticated user of the same class_code.
- RPC `get_streak(uid uuid) returns int` (consecutive days with ≥1 attempt).

Env for app: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. App must work in guest mode (localStorage) when env is missing.

## v3 — all progress follows the account (migration `supabase/migrations/20261212000000_v3_account_sync.sql`)

Apply this migration **before** deploying the v3 app (the app selects `exam_sessions.details`, `profiles.settings`, `lesson_progress`, `mcs_drafts`).

### Schema
- `attempts.mode` check: `swipe | exam | lesson`. Lesson quiz / check / case answers are attempts with `mode = 'lesson'`, `card_id = '<lesson_id>-<screen key>'`, `confidence = null`, same `client_id` idempotency. XP (10 / 2), `streak_days`, `accuracy`, `answered`, `progress_delta` and `get_streak` count them (functions recreated with an explicit mode list; `leaderboard_weekly` columns unchanged = v2 contract).
- `lesson_progress (user_id, lesson_id, subject, chapter, stars 0-3, best_score, quiz_total, xp, attempts_count, completed_at, updated_at, pk(user_id, lesson_id))`. Trigger `lesson_progress_keep_best`: on update, stars / best_score / xp / attempts_count = max, completed_at / updated_at = latest. App upserts `onConflict: user_id,lesson_id`.
- `profiles.settings jsonb not null default '{}'` (object, ≤ 8 KB): `{confidence, sessionSize, questionLang, subject, learnSubject, onboardingSeen, updated_at}`. Trigger `profiles_settings_lww`: an object whose `updated_at` (ISO string) is older than the stored one is ignored. Column grant `update (settings)`.
- `exam_sessions.details jsonb null` (object, ≤ 64 KB): `{card_ids, responses, flags, translated}`. Sent with the exam; exams taken before v3 are back-filled by the owner (policy `exam_sessions_update_own` + column grant `update (details)` only: scores stay immutable).
- `mcs_drafts (user_id, task_id, text, self_marks jsonb array /* checked marking points */, elapsed_s, started_at, submitted_at, updated_at, pk(user_id, task_id))`. Trigger `mcs_drafts_lww`: an older `updated_at` never overwrites a newer row.
- RLS owner only (`auth.uid() = user_id`) on the new tables, no anon access; indexes `(user_id, subject, chapter)`, `(user_id, updated_at)`. Idempotent; tested on Postgres 15 including cross-user isolation.

### App sync (`app/src/lib/sync.ts`, `app/src/state/store.ts`)
- Offline queue per account (`cima:v1:sync:<uid>:queue`), retry with exponential backoff, dedup per business key: `lp:<lesson>` (merged, best wins), `settings` (latest), `mcs:<task>` (latest, sent 1.5 s after the last keystroke), `exd:<exam>`.
- Full pull at every sign-in (also when the same account signs in again): card_states (latest wins), attempts + exams with details, lesson_progress (best score / max stars, latest dates), settings (latest `updated_at` wins; `{}` never wins), mcs_drafts (latest wins). Local data that is better / newer is pushed back.
- Guest progress on a device: on the first sign-in the app offers "Importer ma progression de cet appareil dans mon compte". Import = merge without duplicates, then the guest copy is removed (it cannot be imported into a second account). "Non" keeps it as guest data and is remembered per account.
- Sign-out (`SIGNED_OUT`): all local keys `cima:v1:<uid>:*` of that account and the class leaderboard caches are deleted; a non-empty send queue is kept and is sent at that account's next sign-in. Guest data and other accounts are untouched. A direct switch A → B also removes A's local data. Every account has its own settings key.
- Profile (first name, avatar, daily goal) is read everywhere from `useAuth().profile`; `refreshProfile()` after an edit updates all screens without reload.

### Deliberately device-local
Supabase session, guest-mode choice (`cima:v1:guest-mode`), device onboarding flag (`cima.onboarding.v1`, mirrored by `settings.onboardingSeen`), running mock exam (`cima:v1:<uid>:exam-running`), lesson resume points (`cima:v1:<uid>:lesson-resume`), daily-goal cache (`cima:v1:<uid>:daily-goal-min`), leaderboard cache / last winners / selected tab (`cima:v1:lb-*`), guest-import decision (`cima:v1:guest-import-declined:<uid>`), sync queues.
