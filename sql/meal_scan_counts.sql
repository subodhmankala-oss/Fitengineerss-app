-- Applied to prod 2026-12-10 (migration meal_scan_daily_counts).
-- Meal scans per person per India day: the AI's free limit is shared by
-- everyone, so each person gets 10 scans a day (api/_mealCheck.js).
-- Server-only (RLS on, no policies).
create table if not exists public.meal_scan_counts (
  user_id uuid not null,
  day date not null,
  n integer not null default 0,
  primary key (user_id, day)
);
alter table public.meal_scan_counts enable row level security;
revoke all on public.meal_scan_counts from anon, authenticated;

-- +1 for today; drops rows older than 2 days on the way.
create or replace function public.meal_scan_bump(p_user uuid, p_day date)
returns void language sql security definer set search_path = public as $$
  delete from public.meal_scan_counts where day < p_day - 2;
  insert into public.meal_scan_counts (user_id, day, n) values (p_user, p_day, 1)
  on conflict (user_id, day) do update set n = public.meal_scan_counts.n + 1;
$$;
revoke all on function public.meal_scan_bump(uuid, date) from public, anon, authenticated;
