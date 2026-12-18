-- Heart rate by exercise. One row per saved workout:
--   set_times: [{ name, times: [ms, ...] }]  when each set was ticked (saved by
--              whoever logged the workout, client or coach)
--   hr:        { line, avg, peak, hrMax, exercises: [...] } worked out from the
--              watch's heart rate once it is known (on Save, or later from the
--              client's phone); null until then.
-- Same read/write rule as workout_logs. Applied to production 2026-12-18.
create table if not exists public.workout_heart (
  user_id uuid not null references public.users(id) on delete cascade,
  started_at timestamptz not null,
  ended_at timestamptz,
  log_date date not null,
  set_times jsonb not null default '[]'::jsonb,
  hr jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, started_at)
);

alter table public.workout_heart enable row level security;

create policy workout_heart_select on public.workout_heart for select
  using ((user_id = current_app_user_id()) or is_my_client(user_id) or is_super_admin());
create policy workout_heart_insert on public.workout_heart for insert
  with check ((user_id = current_app_user_id()) or is_my_client(user_id) or is_super_admin());
create policy workout_heart_update on public.workout_heart for update
  using ((user_id = current_app_user_id()) or is_my_client(user_id) or is_super_admin())
  with check ((user_id = current_app_user_id()) or is_my_client(user_id) or is_super_admin());
create policy workout_heart_delete on public.workout_heart for delete
  using ((user_id = current_app_user_id()) or is_my_client(user_id) or is_super_admin());
