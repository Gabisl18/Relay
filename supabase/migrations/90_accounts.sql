-- What an account needs before Relay is open to everyone: agreeing to how the AI is used, reporting a problem,
-- and deleting the account.

-- When the user agreed that their words go to Google's AI. Nothing goes there before that.
alter table public.profiles add column agreed_at timestamptz;

create table public.reports (
  report_id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  call_id uuid references public.calls (call_id) on delete set null,
  chat_id uuid references public.chats (chat_id) on delete set null,
  words text not null check (char_length(words) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index reports_user on public.reports (user_id, created_at);
alter table public.reports enable row level security;
revoke all on public.reports from anon, authenticated;
grant all on public.reports to service_role;

-- The call limits must also count calls from accounts that are gone, or a new account would start from zero.
alter table public.phone_call_log alter column user_id drop not null;
alter table public.phone_call_log drop constraint phone_call_log_user_id_fkey;
alter table public.phone_call_log add constraint phone_call_log_user_id_fkey
  foreign key (user_id) references public.profiles (user_id) on delete set null;

-- Credits left by deleted accounts. If the same person comes back they get these, not 3 new free calls.
-- It holds a fingerprint of the email address, not the address.
create table public.former_users (
  email_hash text primary key,
  credits integer not null check (credits >= 0),
  deleted_at timestamptz not null default now()
);
alter table public.former_users enable row level security;
revoke all on public.former_users from anon, authenticated;
grant all on public.former_users to service_role;

create function public.email_hash(p_email text) returns text
language sql immutable set search_path = ''
as $$ select encode(sha256(convert_to('relay:' || lower(trim(p_email)), 'UTF8')), 'hex') $$;

-- Deletes the account and everything that belongs to it. The PDF reports are files, so the server removes them first.
create function public.delete_account(p_user uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare v_email text; v_credits integer;
begin
  select credits into v_credits from public.profiles where user_id = p_user for update;
  if not found then return 'gone'; end if;
  -- No call lasts longer than 10 minutes, so an older one was never closed properly.
  if exists (select 1 from public.calls where user_id = p_user and status = 'calling' and started_at > now() - interval '15 minutes') then
    return 'calling';
  end if;
  select email into v_email from auth.users where id = p_user;
  if v_email is not null then
    insert into public.former_users (email_hash, credits) values (public.email_hash(v_email), v_credits)
    on conflict (email_hash) do update set credits = excluded.credits, deleted_at = now();
  end if;
  delete from auth.users where id = p_user;
  return 'ok';
end;
$$;
revoke execute on function public.delete_account(uuid), public.email_hash(text) from public, anon, authenticated;
grant execute on function public.delete_account(uuid) to service_role;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (user_id, full_name, credits)
  values (new.id, coalesce(
    nullif(left(trim(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', '')), 80), ''),
    'Relay user'),
    coalesce((select credits from public.former_users where email_hash = public.email_hash(new.email)), 3));
  return new;
end;
$$;
