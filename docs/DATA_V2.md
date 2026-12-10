# Data contract v2 (additions to DATA.md) — migration `supabase/migrations/20261211000000_v2_social.sql`

## Auth
- Email + password (no emails are ever sent: `enable_confirmations = false`). Magic link removed from UI.
- Sign-up requires a valid class code: table `class_codes(code text pk, label text, active bool)`. The trigger creating `profiles` rejects (raise exception) a sign-up whose `raw_user_meta_data.class_code` is not an active code. Seed one code via a documented SQL line (value chosen by the owner, not committed).
- Password reset: no email. Documented admin procedure in docs/deploy.md (dashboard → Users → reset).

## profiles (new columns)
`first_name text`, `username text unique (3-20 chars, [a-z0-9_.-], case-insensitive unique)`, `avatar_url text`, `daily_goal_min int check in (5,10,15,20,30) default 15`, `subjects text[] default '{P2,E2,F2,MCS}'`, `reminder_hour smallint null (0-23, Europe/Paris)`, `reminders_enabled bool default false`.
Users update only their own row; `class_code` immutable from the client.

## Storage
Bucket `avatars` (public read, 2 MB max, image/jpeg|png|webp). Path `<user_id>/avatar.<ext>`. Insert/update/delete only by owner (`(storage.foldername(name))[1] = auth.uid()::text`).

## Leaderboards (views/functions readable by same class only, no email)
- `leaderboard_weekly(user_id, username, first_name, avatar_url, class_code, xp, streak_days, accuracy, answered, best_exam_pct, progress_delta)` — week = Monday 00:00 Europe/Paris to now.
  - 🧠 Cerveau: `accuracy` = correct/answered this week, only ranked if `answered >= 50`.
  - 🔥 Marathonien: `streak_days`.
  - ⚡ Machine: `xp` this week (10 correct, 2 wrong; exam blanks excluded).
  - 🎯 Sniper: `best_exam_pct` best mock exam % this week (all time fallback in UI).
  - 🚀 Fusée: `progress_delta` = this week accuracy − last week accuracy (min 30 answers both weeks).
- `class_challenge(class_code, week_start, correct_total, target)` — target = 300 × active members.
- `badges(user_id, badge text, earned_at)` written by a security-definer function `award_badges()` called after attempts insert (trigger, statement level) — catalogue in app `lib/badges.ts`.

## Push notifications
`push_subscriptions(user_id, endpoint text pk, p256dh text, auth text, created_at)`; owner-only RLS.
Edge Function `send-reminders` (Deno, web-push with VAPID; VAPID private key only in Supabase secrets) run hourly by pg_cron + pg_net: for users with `reminders_enabled` and `reminder_hour = current Paris hour` who have not studied today, send a short FR message (streak at risk, cards due). Public VAPID key exposed to the app as `VITE_VAPID_PUBLIC_KEY`.

## Subjects
`subject` column values: `P2`, `E2`, `F2`, `MCS`. All tables already carry `subject`.
