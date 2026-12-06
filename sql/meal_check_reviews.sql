-- ==========================================
-- MEAL CHECK COACH REVIEW (run after sql/meal_checks.sql). Safe to re-run.
--
-- When the coach replies to a meal check, the reply is written onto the same
-- meal_checks row (review + reviewed_at) and the row is handed to the client:
--   * the coach no longer sees it (list skips reviewed rows), and closing
--     the coach's sheet no longer deletes it,
--   * the client sees it inside Meal check, and it is deleted when they tap
--     "Got it" (op=seen),
--   * else 24 hours after the review.
-- Rows nobody reviewed keep the old rules (1 h after the coach opened them,
-- 24 h after they were sent). Keep in step with purgeFilter() in
-- api/_mealCheck.js and REVIEW_TTL_MS in src/utils/mealCheck.js.
ALTER TABLE public.meal_checks
  ADD COLUMN IF NOT EXISTS review TEXT CHECK (review IS NULL OR char_length(review) <= 300),
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS meal_checks_client_review_idx
  ON public.meal_checks (client_id) WHERE review IS NOT NULL;

SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'meal_checks_cleanup';
SELECT cron.schedule(
  'meal_checks_cleanup',
  '*/10 * * * *',
  $$DELETE FROM public.meal_checks
    WHERE (review IS NULL AND created_at < now() - interval '24 hours')
       OR (review IS NULL AND opened_at < now() - interval '1 hour')
       OR reviewed_at < now() - interval '24 hours'$$
);
