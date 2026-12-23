-- A planned call can wait for a time. The user's own phone starts it, or the server through Relay's number.
alter table public.calls
  add column scheduled_at timestamptz,
  add column scheduled_way text check (scheduled_way in ('phone', 'relay')),
  add constraint calls_scheduled_both check ((scheduled_at is null) = (scheduled_way is null));
create index calls_scheduled on public.calls (scheduled_at) where scheduled_at is not null and status = 'planned';

-- Takes the calls the server must start now. Each one is taken once, so nobody is called twice.
-- Calls that are more than 30 minutes late aren't made anymore.
create function public.claim_due_calls() returns table (call_id uuid, user_id uuid)
language sql set search_path = ''
as $$
  update public.calls set scheduled_at = null, scheduled_way = null,
    error = case when scheduled_way = 'phone'
      then 'Your phone didn''t start this call at its time. It has to be on, online, and with Shizuku running.'
      else 'This call didn''t start at its time.' end
  where status = 'planned' and scheduled_at < now() - interval '30 minutes';

  update public.calls c set scheduled_at = null, scheduled_way = null, error = 'This call didn''t start at its time.'
  where c.call_id in (
    select d.call_id from public.calls d where d.status = 'planned' and d.scheduled_way = 'relay' and d.scheduled_at <= now()
    order by d.scheduled_at limit 5 for update skip locked)
  returning c.call_id, c.user_id;
$$;
revoke execute on function public.claim_due_calls() from public, anon, authenticated;
grant execute on function public.claim_due_calls() to service_role;
