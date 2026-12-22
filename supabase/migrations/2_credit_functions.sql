-- Each function does its check and its change in one step, so two requests at
-- the same moment can't spend the same credit twice.

-- Count one AI plan. Returns false when today's limit is reached.
create function public.claim_plan(p_user uuid, p_limit integer) returns boolean
language plpgsql set search_path = ''
as $$
begin
  insert into public.ai_usage as u (user_id, day, plans) values (p_user, current_date, 1)
  on conflict (user_id, day) do update set plans = u.plans + 1 where u.plans < p_limit;
  return found;
end;
$$;

-- Take one credit and move the call from planned to calling.
create function public.start_call(p_user uuid, p_call uuid, p_mode text) returns text
language plpgsql set search_path = ''
as $$
begin
  update public.calls set status = 'calling', mode = p_mode, started_at = now()
  where call_id = p_call and user_id = p_user and status = 'planned';
  if not found then return 'not_ready'; end if;

  update public.profiles set credits = credits - 1 where user_id = p_user and credits > 0;
  if not found then
    update public.calls set status = 'planned', mode = null, started_at = null where call_id = p_call;
    return 'no_credits';
  end if;
  return 'ok';
end;
$$;

-- Mark a call as failed and give the credit back (only once).
create function public.fail_call(p_call uuid, p_error text) returns void
language plpgsql set search_path = ''
as $$
declare v_user uuid;
begin
  update public.calls set status = 'failed', error = p_error, ended_at = now()
  where call_id = p_call and status = 'calling' returning user_id into v_user;
  if found then
    update public.profiles set credits = credits + 1 where user_id = v_user;
  end if;
end;
$$;

-- Record a payment and add its credits. A repeated Stripe event changes nothing.
create function public.add_paid_credits(p_session text, p_user uuid, p_credits integer, p_amount integer)
returns boolean
language plpgsql set search_path = ''
as $$
begin
  insert into public.payments (stripe_session_id, user_id, credits, amount_cents)
  values (p_session, p_user, p_credits, p_amount) on conflict do nothing;
  if not found then return false; end if;
  update public.profiles set credits = credits + p_credits where user_id = p_user;
  return true;
end;
$$;

-- Only the Edge Functions (service_role) may run these.
revoke execute on function public.claim_plan(uuid, integer), public.start_call(uuid, uuid, text),
  public.fail_call(uuid, text), public.add_paid_credits(text, uuid, integer, integer),
  public.handle_new_user() from public, anon, authenticated;
grant execute on function public.claim_plan(uuid, integer), public.start_call(uuid, uuid, text),
  public.fail_call(uuid, text), public.add_paid_credits(text, uuid, integer, integer) to service_role;
