-- What a call arranged, for the user's calendar: {"title": "Dinner at Luna", "start": "2026-12-25T19:00"}.
-- The time is as it was said on the call, without a time zone.
alter table public.calls add column event jsonb check (event is null or jsonb_typeof(event) = 'object');
