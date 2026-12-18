-- The real start and end of a saved workout, so the client's phone can match the
-- watch's calories and heart rate to it later (coach-logged sessions, or a watch
-- that synced after Save). Older workouts have neither and are never matched.
-- Applied to production 2026-12-18.
alter table public.workout_logs
  add column if not exists started_at timestamptz,
  add column if not exists ended_at timestamptz;
