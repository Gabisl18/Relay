-- Row Level Security: each user sees only their own rows.
alter table public.profiles enable row level security;
alter table public.calls enable row level security;
alter table public.payments enable row level security;
alter table public.ai_usage enable row level security;
alter table public.call_templates enable row level security;

create policy "read own profile" on public.profiles for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "read own calls" on public.calls for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "delete own calls that are not in progress" on public.calls for delete to authenticated
  using ((select auth.uid()) = user_id and status <> 'calling');
create policy "read own payments" on public.payments for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "signed-in users read the examples" on public.call_templates for select to authenticated
  using (true);
-- ai_usage has no policy on purpose: only the Edge Functions use it.

-- Table permissions: the browser gets the least it needs.
revoke all on public.profiles, public.calls, public.payments, public.ai_usage, public.call_templates
  from anon, authenticated;
grant select on public.profiles, public.calls, public.payments, public.call_templates to authenticated;
grant delete on public.calls to authenticated;
grant all on public.profiles, public.calls, public.payments, public.ai_usage, public.call_templates
  to service_role;

-- A private bucket for the PDF call reports. Files are stored as
-- <user id>/<call id>.pdf, so the first folder says whose file it is.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('call-reports', 'call-reports', false, 2000000, array['application/pdf'])
on conflict (id) do nothing;

create policy "read own reports" on storage.objects for select to authenticated
  using (bucket_id = 'call-reports' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "delete own reports" on storage.objects for delete to authenticated
  using (bucket_id = 'call-reports' and (storage.foldername(name))[1] = (select auth.uid())::text);
