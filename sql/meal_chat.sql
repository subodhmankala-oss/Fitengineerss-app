-- ==========================================
-- MEAL CHAT (run after sql/meal_checks.sql + sql/meal_check_reviews.sql).
-- Safe to re-run.
--
-- Meal check becomes a one-day chat between a client and their coach, or
-- the Fitengineers team for clients without a coach (coach_id IS NULL).
--   * meal_checks   — meals sent into the chat (numbers + food names only;
--                     the photo is never stored anywhere)
--   * meal_messages — typed messages and quick replies
-- EVERYTHING here is deleted at 12 AM India time: the job below runs every
-- 10 minutes and removes rows from before today's IST midnight, and the API
-- does the same on every call (api/_mealCheck.js purgeExpired). Keep in
-- step with mealDayStart() in src/utils/mealCheck.js.
--
-- The client's normal chat with the team (team_chat.sql) is NOT touched:
-- only the meal part clears.
--
-- RLS on with NO policies: every read/write goes through the API with the
-- service role, which sets client_id / coach_id / sender from the verified
-- session and the clients row.

-- Clients without a coach send meals to the team.
ALTER TABLE public.meal_checks ALTER COLUMN coach_id DROP NOT NULL;

CREATE TABLE IF NOT EXISTS public.meal_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  coach_id UUID REFERENCES public.users(id) ON DELETE CASCADE, -- NULL = Fitengineers team
  sender TEXT NOT NULL CHECK (sender IN ('client', 'coach', 'team')),
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS meal_messages_client_idx ON public.meal_messages (client_id, created_at);
CREATE INDEX IF NOT EXISTS meal_messages_coach_idx ON public.meal_messages (coach_id, created_at DESC);
CREATE INDEX IF NOT EXISTS meal_checks_client_idx ON public.meal_checks (client_id, created_at);

ALTER TABLE public.meal_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meal_messages FROM anon, authenticated;

-- 12 AM India time wipe (replaces the old 1 h / 24 h rules).
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'meal_checks_cleanup';
SELECT cron.schedule(
  'meal_checks_cleanup',
  '*/10 * * * *',
  $$DELETE FROM public.meal_checks
      WHERE created_at < (date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata');
    DELETE FROM public.meal_messages
      WHERE created_at < (date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata');$$
);
