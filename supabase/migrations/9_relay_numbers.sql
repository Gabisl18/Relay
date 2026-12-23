-- A US number that a user pays for every month. Only their Relay calls use it. One for each user.
create table public.relay_numbers (
  subscription_id text primary key, -- From Stripe.
  -- Kept if the user is deleted, so the number can still be given back to Twilio.
  user_id uuid references public.profiles (user_id) on delete set null,
  -- waiting: paid, but Twilio hasn't given the number yet.
  status text not null default 'waiting' check (status in ('waiting', 'active', 'ended')),
  phone_number text check (phone_number ~ '^\+1[2-9][0-9]{9}$'),
  number_id text, -- From Twilio, to give the number back.
  ends_at timestamptz, -- Set when the user asks to stop at the end of the month.
  refunded boolean not null default false,
  claimed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check (status <> 'active' or (phone_number is not null and number_id is not null))
);
create unique index relay_numbers_user on public.relay_numbers (user_id) where status <> 'ended';

alter table public.relay_numbers enable row level security;
create policy "read own relay number" on public.relay_numbers for select to authenticated
  using ((select auth.uid()) = user_id);
revoke all on public.relay_numbers from anon, authenticated;
grant select (user_id, status, phone_number, ends_at, refunded, created_at) on public.relay_numbers to authenticated;
grant all on public.relay_numbers to service_role;

-- Decides whether a paid subscription gets a number: 'ok' means get it now, 'done' means it was handled before,
-- 'busy' means another request is getting it, 'extra' means the user has one, and 'full' means the site has no more.
create function public.claim_relay_number(p_subscription text, p_user uuid, p_limit integer) returns text
language plpgsql set search_path = ''
as $$
declare v_row public.relay_numbers;
begin
  -- One request at a time, so two payments can't pass the limit together.
  perform pg_advisory_xact_lock(hashtext('relay_claim_relay_number'));
  select * into v_row from public.relay_numbers where subscription_id = p_subscription;
  if found then
    if v_row.status <> 'waiting' then return 'done'; end if;
    if v_row.claimed_at > now() - interval '2 minutes' then return 'busy'; end if;
    update public.relay_numbers set claimed_at = now() where subscription_id = p_subscription;
    return 'ok';
  end if;
  if exists (select 1 from public.relay_numbers where user_id = p_user and status <> 'ended') then return 'extra'; end if;
  if (select count(*) from public.relay_numbers where status <> 'ended') >= p_limit then return 'full'; end if;
  insert into public.relay_numbers (subscription_id, user_id) values (p_subscription, p_user);
  return 'ok';
end;
$$;
revoke execute on function public.claim_relay_number(text, uuid, integer) from public, anon, authenticated;
grant execute on function public.claim_relay_number(text, uuid, integer) to service_role;
