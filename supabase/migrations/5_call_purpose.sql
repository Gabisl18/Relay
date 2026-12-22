-- What a call is for. The rules for real calls depend on it.
alter table public.calls add column purpose text not null default 'other'
  check (purpose in ('personal', 'appointment', 'service', 'sales', 'survey', 'debt', 'other'));

-- Relay is for any call people don't want to make, so the examples aren't only for businesses.
insert into public.call_templates (template_id, title, business_name, task) values
  (5, 'Cancel on a friend', 'my friend Maya', 'Tell her I can''t make dinner on Saturday, that I''m sorry, and ask if next week works.'),
  (6, 'Practice a sales pitch', 'a local café', 'Offer a free tasting of my coffee beans and ask for a short meeting next week. This is only for practice.')
on conflict (template_id) do nothing;
