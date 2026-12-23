-- Relay can look up a business's phone number in Google's listings, and the user chooses the right one.
-- number_choices: the matches Google returned (name, address, number, maps_url), at most 5.
-- number_source: where phone_number came from. Only Edge Functions write either column:
-- users can read their own calls (RLS) but can't update them.
alter table public.calls
  add column number_choices jsonb check (number_choices is null or jsonb_typeof(number_choices) = 'array'),
  add column number_source text check (number_source in ('typed', 'lookup'));
