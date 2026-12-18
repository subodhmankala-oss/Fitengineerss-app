-- Steps (and later more) read from Apple Health on the client's own phone.
-- One row per client per day. The phone writes it; the coach reads it.
-- Applied to production 2026-12-18.

create table if not exists public.daily_health (
  user_id uuid not null references public.users(id) on delete cascade,
  day date not null,
  steps integer not null default 0,
  source text not null default 'apple_health',
  -- true when heart rate from a watch or band was in Health in the last 14 days
  -- (the coach list shows Watch / No watch from the newest row).
  watch boolean,
  synced_at timestamptz not null default now(),
  primary key (user_id, day)
);

alter table public.daily_health enable row level security;

-- Same rule as workout_logs: the client, their coach, or the super admin.
create policy daily_health_select on public.daily_health for select
  using ((user_id = current_app_user_id()) or is_my_client(user_id) or is_super_admin());
create policy daily_health_insert on public.daily_health for insert
  with check ((user_id = current_app_user_id()) or is_super_admin());
create policy daily_health_update on public.daily_health for update
  using ((user_id = current_app_user_id()) or is_super_admin())
  with check ((user_id = current_app_user_id()) or is_super_admin());
create policy daily_health_delete on public.daily_health for delete
  using ((user_id = current_app_user_id()) or is_super_admin());
