-- The voice the user chose for Relay, a name from supabase/functions/_shared/voices.ts. Null means the usual voice.
-- Only the choose-voice function writes it: users can read their own profile (RLS) but can't update it.
alter table public.profiles add column voice text check (length(voice) between 1 and 40);
