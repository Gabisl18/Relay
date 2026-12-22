-- Sample data: example tasks for the "New call" form. All made up.
insert into public.call_templates (template_id, title, business_name, task) values
  (1, 'Book a doctor visit', 'Riverside Cardiology', 'Book a follow-up appointment for my mother, Ruth. Mornings are best, any day next week.'),
  (2, 'Reserve a table', 'Luna Trattoria', 'Book a table for 4 this Friday at 7pm. 6:30pm or 7:30pm is also fine.'),
  (3, 'Cancel a membership', 'Peak Fitness Gym', 'Ask how to cancel my monthly membership and what the last billing date would be. Do not agree to any new offer.'),
  (4, 'Question a bill', 'City Water Company', 'Ask why this month''s bill is higher than last month''s and whether a payment plan is available.')
on conflict (template_id) do nothing;
