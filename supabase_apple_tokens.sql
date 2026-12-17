-- Sign in with Apple refresh tokens, kept only to revoke them on account delete
-- (api/_appleRevoke.js). RLS on with no policies: the service role only.
create table if not exists public.apple_tokens (
  auth_id uuid primary key references auth.users(id) on delete cascade,
  refresh_token text not null,
  updated_at timestamptz not null default now()
);
alter table public.apple_tokens enable row level security;
revoke all on public.apple_tokens from anon, authenticated;
