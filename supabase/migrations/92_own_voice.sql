-- A copy of the user's own voice, made by ElevenLabs from a recording the user reads aloud in Relay.
create table public.own_voices (
  -- No cascade: the voice must be deleted at ElevenLabs before the account can go, or a copy would stay there.
  user_id uuid primary key references public.profiles (user_id),
  voice_id text, -- From ElevenLabs. Null until the recording is accepted. The browser never gets it.
  words text, -- What the user has to say in the recording now. Used once.
  words_at timestamptz,
  tries integer not null default 0,
  tries_day date not null default current_date,
  agreed_at timestamptz, -- When the user agreed to the copy, by pressing and by saying it.
  created_at timestamptz not null default now()
);
alter table public.own_voices enable row level security;
revoke all on public.own_voices from anon, authenticated;
grant all on public.own_voices to service_role;

-- Set when a call starts, so the first sentence and the voice always fit together.
alter table public.calls add column own_voice boolean not null default false;

-- Saves new words for a recording. Says no after too many tries in a day.
create function public.claim_own_voice(p_user uuid, p_words text, p_limit integer) returns boolean
language plpgsql set search_path = ''
as $$
begin
  insert into public.own_voices as o (user_id, words, words_at, tries, agreed_at) values (p_user, p_words, now(), 1, now())
  on conflict (user_id) do update set words = p_words, words_at = now(), agreed_at = now(), tries_day = current_date,
    tries = case when o.tries_day = current_date then o.tries + 1 else 1 end
    where o.tries_day <> current_date or o.tries < p_limit;
  return found;
end;
$$;
revoke execute on function public.claim_own_voice(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.claim_own_voice(uuid, text, integer) to service_role;
