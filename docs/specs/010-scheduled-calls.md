# 010: Scheduled calls

**Status:** built, waiting to go online

## Goal

Plan a call now, and let Relay make it later. For example, plan it at night and call the dentist at 9 in the morning.

## What the user sees

- On the plan card: **Schedule it for later**, with a day and a time. The time is the user's own time.
- When it's very early or late where the other person probably is, the card says so.
- A scheduled call shows its time, with **Cancel this time** and **Call now** next to it.
- If a call couldn't start, the card says why. Nothing is taken for it.

## How it starts

The user's press on **Schedule** is the yes for that one call at that one time. The box about the other person's OK must be checked first, as for a call now.

- **From a Relay number:** a timer in the database looks every minute for calls whose time has come. It asks `run-scheduled` to start them, with the same checks and limits as a call now.
- **From the user's own phone:** the app sets an alarm. At that time it opens by itself when the phone is locked. When someone is using the phone, it shows a notification to tap. The phone must be on, online and with Shizuku running. If the user is on another call, the app waits.

A call that is more than 30 minutes late isn't made. Nobody expects it anymore.

## Changes

- Database: `12_scheduled_calls.sql` adds `scheduled_at` and `scheduled_way` to `calls`. `13_call_timer.sql` adds the timer (`pg_cron` and `pg_net`).
- Code: `schedule-call` sets or cancels a time. `run-scheduled` starts the calls that are due. `phone-call` lets the app start its scheduled call, but only at its time. `place-call` and `run-scheduled` share `twilio-call.ts`.
- `run-scheduled` needs no login. It takes no input and starts only calls that are due, each one once, so running it more often changes nothing.

## How to check it

- A call from a Relay number starts within about a minute of its time, once.
- A canceled call never starts, also when the app still has the alarm.
- Nobody can schedule, cancel or read another user's call.
- The app can't start a call before its time, or more than 30 minutes after it.
