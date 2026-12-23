-- Every minute, if a call is due, ask run-scheduled to start it. The tests' small database has no timer, so it's skipped there.
do $timer$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then return; end if;
  create extension if not exists pg_cron;
  create extension if not exists pg_net;
  perform cron.schedule('relay-scheduled-calls', '* * * * *', $$
    select net.http_post(url := 'https://udzebhsqiopopidjughc.supabase.co/functions/v1/run-scheduled', body := '{}'::jsonb)
    where exists (select 1 from public.calls where status = 'planned' and ((scheduled_way = 'relay' and scheduled_at <= now()) or scheduled_at < now() - interval '30 minutes'))
  $$);
end;
$timer$;
