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
