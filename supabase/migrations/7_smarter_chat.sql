-- What Relay has understood so far in a chat: the kind of call, who, the goal, the backup and the limits.
alter table public.chats add column brief jsonb;

-- The state the user says the person is in. It can only make the calling rules stricter.
alter table public.calls add column stated_state text check (stated_state ~ '^[A-Z]{2}$');
-- The user confirmed that a person agreed to get a call from an AI. Needed before a real personal call.
alter table public.calls add column person_agreed boolean not null default false;
