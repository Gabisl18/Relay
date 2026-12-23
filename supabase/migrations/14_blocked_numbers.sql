-- Numbers whose owner asked Relay not to call again. It counts for every account, and only the server can see it.
-- It holds no words from the call, so it works before someone agrees to notes too.
create table public.blocked_numbers (
  phone_number text primary key check (phone_number ~ '^\+[1-9][0-9]{6,14}$'),
  created_at timestamptz not null default now()
);
alter table public.blocked_numbers enable row level security;
revoke all on public.blocked_numbers from anon, authenticated;
grant all on public.blocked_numbers to service_role;
