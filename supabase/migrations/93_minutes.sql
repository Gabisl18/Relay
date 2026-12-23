-- Minutes instead of credits, and a monthly plan. A credit becomes 3 minutes.
-- The old credits columns stay for now, because phone apps that were installed earlier still read one.

alter table public.profiles add column minutes integer not null default 10 check (minutes >= 0);
update public.profiles set minutes = credits * 3;
comment on column public.profiles.minutes is 'Free and extra minutes. They don''t expire.';
comment on column public.profiles.credits is 'Not used anymore.';

alter table public.payments add column minutes integer check (minutes > 0);
update public.payments set minutes = credits * 3;
alter table public.payments alter column minutes set not null, alter column credits drop not null;

alter table public.former_users add column minutes integer check (minutes >= 0);
update public.former_users set minutes = credits * 3;
alter table public.former_users alter column minutes set not null, alter column credits drop not null;

-- billed: Relay's phone account makes this call, so it uses minutes. Practice calls and calls from the user's own phone are free.
alter table public.calls add column billed boolean not null default false, add column minutes integer check (minutes > 0);
update public.calls set error = replace(replace(error, 'Your credit was returned.', 'No minutes were used.'), 'your credit was returned.', 'no minutes were used.')
  where error ilike '%your credit was returned.%';

alter table public.ai_usage add column free_calls integer not null default 0;

-- Relay Plus. One for each user, kept after it ends.
create table public.plans (
  user_id uuid primary key references public.profiles (user_id) on delete cascade,
  subscription_id text not null unique, -- From Stripe.
  minutes integer not null check (minutes >= 0), -- Left from this month.
  carried integer not null default 0 check (carried >= 0), -- Left from last month. They are used first, and end with this month.
  period_end timestamptz not null,
  cancels boolean not null default false, -- The user asked to stop when the paid month ends.
  ended boolean not null default false
);
alter table public.plans enable row level security;
create policy "read own plan" on public.plans for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.plans from anon, authenticated;
grant select (user_id, minutes, carried, period_end, cancels, ended) on public.plans to authenticated;
grant all on public.plans to service_role;

create function public.minutes_left(p_user uuid) returns integer
language sql stable set search_path = ''
as $$
  select p.minutes + coalesce((select m.minutes + m.carried from public.plans m
    where m.user_id = p_user and not m.ended and not (m.cancels and m.period_end < now())), 0)
  from public.profiles p where p.user_id = p_user;
$$;

-- Moves a call from planned to calling, if the user has a minute for it, or a free call left today.
drop function public.start_call(uuid, uuid, text);
create function public.start_call(p_user uuid, p_call uuid, p_mode text, p_billed boolean default false, p_free_limit integer default 10) returns text
language plpgsql set search_path = ''
as $$
begin
  -- One request at a time for each user, so two calls can't use the same last minute.
  perform 1 from public.profiles where user_id = p_user for update;
  if not exists (select 1 from public.calls where call_id = p_call and user_id = p_user and status = 'planned') then return 'not_ready'; end if;
  if p_billed then
    -- Each call that is going on needs a minute too.
    if public.minutes_left(p_user) <= (select count(*) from public.calls
      where user_id = p_user and status = 'calling' and billed and started_at > now() - interval '15 minutes') then return 'no_minutes'; end if;
  else
    insert into public.ai_usage as u (user_id, day, free_calls) values (p_user, current_date, 1)
    on conflict (user_id, day) do update set free_calls = u.free_calls + 1 where u.free_calls < p_free_limit;
    if not found then return 'too_many'; end if;
  end if;
  update public.calls set status = 'calling', mode = p_mode, billed = p_billed, started_at = now() where call_id = p_call and status = 'planned';
  if not found then return 'not_ready'; end if;
  return 'ok';
end;
$$;

-- A failed call uses no minutes, so there is nothing to give back.
create or replace function public.fail_call(p_call uuid, p_error text) returns void
language sql set search_path = ''
as $$
  update public.calls set status = 'failed', error = p_error, ended_at = now() where call_id = p_call and status = 'calling';
$$;

-- Takes the minutes in the same step that completes the call, so a call can't be charged twice or not at all.
-- A call may go on when the minutes run out, so this stops at zero.
create function public.charge_minutes() returns trigger
language plpgsql set search_path = ''
as $$
declare v_plan public.plans; v_rest integer := new.minutes; v_part integer;
begin
  perform 1 from public.profiles where user_id = new.user_id for update;
  select * into v_plan from public.plans where user_id = new.user_id and not ended and not (cancels and period_end < now()) for update;
  if found then
    v_part := least(v_rest, v_plan.carried);
    v_rest := v_rest - v_part;
    update public.plans set carried = carried - v_part, minutes = minutes - least(v_rest, minutes) where user_id = new.user_id;
    v_rest := v_rest - least(v_rest, v_plan.minutes);
  end if;
  update public.profiles set minutes = greatest(minutes - v_rest, 0) where user_id = new.user_id;
  return null;
end;
$$;
create trigger charge_minutes after update on public.calls for each row
  when (old.status = 'calling' and new.status = 'completed' and new.billed and new.minutes is not null)
  execute function public.charge_minutes();

-- Records a payment and adds its minutes. A repeated Stripe event changes nothing.
drop function public.add_paid_credits(text, uuid, integer, integer);
create function public.add_paid_minutes(p_session text, p_user uuid, p_minutes integer, p_amount integer) returns boolean
language plpgsql set search_path = ''
as $$
begin
  insert into public.payments (stripe_session_id, user_id, minutes, amount_cents) values (p_session, p_user, p_minutes, p_amount) on conflict do nothing;
  if not found then return false; end if;
  update public.profiles set minutes = minutes + p_minutes where user_id = p_user;
  return true;
end;
$$;

-- Adds a paid month: 'ok', 'done' when this invoice was counted before, 'other' when the user already pays for another plan,
-- and 'gone' when the account was deleted. What is left from this month stays for one more.
create function public.renew_plan(p_invoice text, p_subscription text, p_user uuid, p_minutes integer, p_amount integer, p_end timestamptz) returns text
language plpgsql set search_path = ''
as $$
declare v_plan public.plans;
begin
  perform 1 from public.profiles where user_id = p_user for update;
  if not found then return 'gone'; end if;
  if exists (select 1 from public.payments where stripe_session_id = p_invoice) then return 'done'; end if;
  select * into v_plan from public.plans where user_id = p_user;
  if found and not v_plan.ended and v_plan.subscription_id <> p_subscription then return 'other'; end if;
  insert into public.payments (stripe_session_id, user_id, minutes, amount_cents) values (p_invoice, p_user, p_minutes, p_amount);
  insert into public.plans as m (user_id, subscription_id, minutes, period_end) values (p_user, p_subscription, p_minutes, p_end)
  on conflict (user_id) do update set
    carried = case when m.ended then 0 else m.minutes end,
    minutes = p_minutes, subscription_id = p_subscription, period_end = p_end, cancels = false, ended = false;
  return 'ok';
end;
$$;

revoke execute on function public.minutes_left(uuid), public.start_call(uuid, uuid, text, boolean, integer), public.fail_call(uuid, text), public.charge_minutes(),
  public.add_paid_minutes(text, uuid, integer, integer), public.renew_plan(text, text, uuid, integer, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.minutes_left(uuid), public.start_call(uuid, uuid, text, boolean, integer), public.fail_call(uuid, text),
  public.add_paid_minutes(text, uuid, integer, integer), public.renew_plan(text, text, uuid, integer, integer, timestamptz) to service_role;

-- Someone who deletes their account and comes back gets the minutes they had, not 10 new ones.
create or replace function public.delete_account(p_user uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare v_email text; v_minutes integer;
begin
  select minutes into v_minutes from public.profiles where user_id = p_user for update;
  if not found then return 'gone'; end if;
  -- No call lasts longer than 10 minutes, so an older one was never closed properly.
  if exists (select 1 from public.calls where user_id = p_user and status = 'calling' and started_at > now() - interval '15 minutes') then
    return 'calling';
  end if;
  select email into v_email from auth.users where id = p_user;
  if v_email is not null then
    insert into public.former_users (email_hash, minutes) values (public.email_hash(v_email), v_minutes)
    on conflict (email_hash) do update set minutes = excluded.minutes, deleted_at = now();
  end if;
  delete from auth.users where id = p_user;
  return 'ok';
end;
$$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (user_id, full_name, minutes)
  values (new.id, coalesce(
    nullif(left(trim(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', '')), 80), ''),
    'Relay user'),
    coalesce((select minutes from public.former_users where email_hash = public.email_hash(new.email)), 10));
  return new;
end;
$$;

-- The timer also asks when a call through Relay's number is over but nobody had its page open. The tests' small database has no timer.
do $timer$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then return; end if;
  perform cron.schedule('relay-scheduled-calls', '* * * * *', $$
    select net.http_post(url := 'https://udzebhsqiopopidjughc.supabase.co/functions/v1/run-scheduled', body := '{}'::jsonb)
    where exists (select 1 from public.calls where (status = 'planned' and ((scheduled_way = 'relay' and scheduled_at <= now()) or scheduled_at < now() - interval '30 minutes'))
      or (status = 'calling' and phone_call_id is not null and started_at between now() - interval '1 day' and now() - interval '11 minutes'))
  $$);
end;
$timer$;
