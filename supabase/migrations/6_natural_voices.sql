-- Counts the lines read aloud in a natural voice, so one user can't use up the AI service.
alter table public.ai_usage add column voice_lines integer not null default 0;

create function public.claim_voice(p_user uuid, p_limit integer) returns boolean
language plpgsql set search_path = ''
as $$
begin
  insert into public.ai_usage as u (user_id, day, voice_lines) values (p_user, current_date, 1)
  on conflict (user_id, day) do update set voice_lines = u.voice_lines + 1 where u.voice_lines < p_limit;
  return found;
end;
$$;

revoke execute on function public.claim_voice(uuid, integer) from public, anon, authenticated;
grant execute on function public.claim_voice(uuid, integer) to service_role;
