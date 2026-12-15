-- Applied to prod 2026-12-14 (migration meal_checks_edited_at).
-- The client can fix a meal after sending it (wrong count, wrong food).
-- Only the client edits (api/_mealCheck.js op=edit); the coach / team just
-- sees the new numbers with an "Edited" mark. Cleared with the meal at 12 AM.
alter table public.meal_checks add column if not exists edited_at timestamptz;
