-- Relay becomes a chat. Each chat has messages, and a message can carry a call plan.
create table public.chats (
  chat_id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  created_at timestamptz not null default now()
);
create index chats_user_created on public.chats (user_id, created_at desc);

create table public.messages (
  message_id bigint generated always as identity primary key,
  chat_id uuid not null references public.chats (chat_id) on delete cascade,
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  sender text not null check (sender in ('user', 'relay')),
  body text not null check (char_length(body) between 1 and 2000),
  call_id uuid references public.calls (call_id) on delete set null,
  created_at timestamptz not null default now()
);
create index messages_chat on public.messages (chat_id, message_id);
create index messages_user on public.messages (user_id);
create index messages_call on public.messages (call_id);

alter table public.chats enable row level security;
alter table public.messages enable row level security;

create policy "read own chats" on public.chats for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "delete own chats" on public.chats for delete to authenticated
  using ((select auth.uid()) = user_id);
create policy "read own messages" on public.messages for select to authenticated
  using ((select auth.uid()) = user_id);

-- Only the "chat" Edge Function writes messages, so nobody can put words in Relay's mouth.
revoke all on public.chats, public.messages from anon, authenticated;
grant select, delete on public.chats to authenticated;
grant select on public.messages to authenticated;
grant all on public.chats, public.messages to service_role;
