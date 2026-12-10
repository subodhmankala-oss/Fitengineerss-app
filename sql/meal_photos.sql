-- Applied to prod 2026-12-08 (migration meal_photos_for_today).
-- Meal photo kept for the day so the coach / team can see the plate.
-- Server-only (RLS on, no policies). Gone with its meal: ON DELETE CASCADE
-- from meal_checks, which the 10-minute pg_cron job clears at 12 AM IST.
create table if not exists public.meal_photos (
  meal_id uuid primary key references public.meal_checks(id) on delete cascade,
  data text not null,
  created_at timestamptz not null default now()
);
alter table public.meal_photos enable row level security;
revoke all on public.meal_photos from anon, authenticated;
