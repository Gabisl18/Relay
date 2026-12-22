-- Relay's tables. The browser may only READ its own rows. Every change that
-- matters (credits, call results, payments) is made by the Edge Functions.

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default 'Relay user' check (char_length(full_name) between 1 and 80),
  credits integer not null default 3 check (credits >= 0),
  created_at timestamptz not null default now()
);

create table public.calls (
  call_id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  business_name text not null check (char_length(business_name) between 1 and 100),
  phone_number text check (phone_number ~ '^\+[1-9][0-9]{6,14}$'),
  task text not null check (char_length(task) between 5 and 1000),
  status text not null default 'planned' check (status in ('planned', 'calling', 'completed', 'failed')),
  mode text check (mode in ('practice', 'real')),
  opening_line text not null,
  instructions text not null,
  outcome text check (outcome in ('done', 'partly done', 'not done')),
  summary text,
  details jsonb not null default '[]',
  next_steps jsonb not null default '[]',
  transcript text,
  error text,
  report_path text,
  vapi_call_id text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  ended_at timestamptz
);
create index calls_user_created on public.calls (user_id, created_at desc);

-- One row per paid Stripe checkout. The primary key stops a payment from
-- being counted twice if Stripe sends the same event again.
create table public.payments (
  stripe_session_id text primary key,
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  credits integer not null check (credits > 0),
  amount_cents integer not null check (amount_cents >= 0),
  created_at timestamptz not null default now()
);
create index payments_user on public.payments (user_id);

-- How many AI plans each user made each day (limits the cost of abuse).
create table public.ai_usage (
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  day date not null default current_date,
  plans integer not null default 0,
  primary key (user_id, day)
);

-- Example tasks shown on the "New call" form. Filled by supabase/seed.sql.
create table public.call_templates (
  template_id integer primary key,
  title text not null,
  business_name text not null,
  task text not null
);

-- A new sign-in gets a profile with 3 free credits.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (user_id, full_name)
  values (new.id, coalesce(
    nullif(left(trim(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', '')), 80), ''),
    'Relay user'));
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
