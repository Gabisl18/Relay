-- Every call Relay's own phone account pays for. Users can delete their calls, but not this
-- log, so deleting a call doesn't give anyone more calls.
create table public.phone_call_log (
  log_id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  phone_number text not null,
  created_at timestamptz not null default now()
);
create index phone_call_log_time on public.phone_call_log (created_at);

alter table public.phone_call_log enable row level security;
revoke all on public.phone_call_log from anon, authenticated;
grant all on public.phone_call_log to service_role;

-- Counts one call, or says which limit for the last 24 hours it would break.
create function public.claim_phone_call(p_user uuid, p_number text, p_user_limit integer, p_number_limit integer, p_site_limit integer)
returns text
language plpgsql set search_path = ''
as $$
declare v_since timestamptz := now() - interval '1 day';
begin
  -- One request at a time, so calls started together can't pass the limit.
  perform pg_advisory_xact_lock(hashtext('relay_claim_phone_call'));
  if (select count(*) from public.phone_call_log where created_at > v_since) >= p_site_limit then return 'site'; end if;
  if (select count(*) from public.phone_call_log where created_at > v_since and user_id = p_user) >= p_user_limit then return 'user'; end if;
  if (select count(*) from public.phone_call_log where created_at > v_since and phone_number = p_number) >= p_number_limit then return 'number'; end if;
  insert into public.phone_call_log (user_id, phone_number) values (p_user, p_number);
  return 'ok';
end;
$$;
revoke execute on function public.claim_phone_call(uuid, text, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.claim_phone_call(uuid, text, integer, integer, integer) to service_role;
