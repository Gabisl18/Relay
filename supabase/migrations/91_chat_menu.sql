-- Users can rename and pin their own chats, and change nothing else about them.
alter table public.chats add column pinned boolean not null default false;

create policy "change own chats" on public.chats for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant update (title, pinned) on public.chats to authenticated;
