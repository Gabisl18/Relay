-- Real calls now go through Twilio, so the column no longer names one company.
alter table public.calls rename column vapi_call_id to phone_call_id;
