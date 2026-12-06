-- ==========================================
-- MEAL CHECKS (meal photo → calories / protein / carbs / fat)
-- Paste this script into the Supabase SQL Editor. Safe to re-run.
--
-- The PHOTO IS NEVER STORED anywhere: the phone sends it to
-- api/save-user-data.js (action=meal-check, op=analyse), Groq reads it, and
-- it is dropped. Only when the client taps "Send to coach" does a row land
-- here: numbers and food names, nothing else.
--
-- A row lives only until the coach has read it:
--   * deleted when the coach closes the meal check (op=clear),
--   * else 1 hour after the coach opened it (opened_at),
--   * else 24 hours after it was sent.
-- The pg_cron job below enforces the last two every 10 minutes; the API also
-- purges expired rows on every call (api/_mealCheck.js purgeExpired) and the
-- app never shows an expired one. Keep the windows in step with
-- src/utils/mealCheck.js (UNOPENED_TTL_MS / OPENED_TTL_MS).
--
-- RLS is on with NO policies: the browser can't read or write this table.
-- Every read and write goes through the API with the service role, which
-- sets client_id / coach_id from the verified session and clients row.
CREATE TABLE IF NOT EXISTS public.meal_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  coach_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  meal_label TEXT NOT NULL DEFAULT 'Meal',
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  kcal INTEGER NOT NULL CHECK (kcal BETWEEN 0 AND 6000),
  protein_g INTEGER NOT NULL CHECK (protein_g BETWEEN 0 AND 600),
  carbs_g INTEGER NOT NULL CHECK (carbs_g BETWEEN 0 AND 1000),
  fat_g INTEGER NOT NULL CHECK (fat_g BETWEEN 0 AND 600),
  oil TEXT NOT NULL DEFAULT 'normal' CHECK (oil IN ('little', 'normal', 'lots')),
  tip TEXT CHECK (tip IS NULL OR char_length(tip) <= 220),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  opened_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS meal_checks_coach_idx ON public.meal_checks (coach_id, created_at DESC);

ALTER TABLE public.meal_checks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meal_checks FROM anon, authenticated;

-- Cleanup job.
CREATE EXTENSION IF NOT EXISTS pg_cron;

SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'meal_checks_cleanup';
SELECT cron.schedule(
  'meal_checks_cleanup',
  '*/10 * * * *',
  $$DELETE FROM public.meal_checks
    WHERE created_at < now() - interval '24 hours'
       OR opened_at < now() - interval '1 hour'$$
);
