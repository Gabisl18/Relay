-- Optional: adds two made-up finished calls to one account.
-- Sign in to the app once first. Then replace the email and run this in the SQL Editor.
insert into public.calls
  (user_id, business_name, task, status, mode, opening_line, instructions, outcome, summary, details, next_steps, transcript, started_at, ended_at)
select u.id, s.business_name, s.task, 'completed', 'practice', s.opening_line, 'Sample call.', s.outcome, s.summary,
  s.details::jsonb, s.next_steps::jsonb, s.transcript, now(), now()
from auth.users u
cross join (values
  ('Riverside Cardiology', 'Book a follow-up for my mother, Ruth. Mornings are best.',
   'Hi, I''m an AI assistant calling to book a follow-up appointment.', 'done',
   'The office booked a follow-up for Ruth on Tuesday at 9:15am.', '["Tuesday at 9:15am", "Bring the insurance card"]', '["Bring the insurance card"]',
   E'Relay: Hi, I''m an AI assistant calling to book a follow-up appointment.\nBusiness: We have Tuesday at 9:15.\nRelay: Tuesday at 9:15 works. Thank you. Goodbye.'),
  ('Peak Fitness Gym', 'Ask how to cancel my monthly membership.',
   'Hi, I''m an AI assistant calling with a question about cancelling a membership.', 'partly done',
   'The gym explained how to cancel, but the member has to send the request.', '["Cancel by email", "30 days'' notice"]', '["Email the gym to cancel"]',
   E'Relay: Hi, I''m an AI assistant calling with a question about cancelling a membership.\nBusiness: The member has to email us, with 30 days'' notice.\nRelay: Thank you. Goodbye.')
) as s (business_name, task, opening_line, outcome, summary, details, next_steps, transcript)
where u.email = 'you@example.com';
