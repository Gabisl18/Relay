# 013: Put a booking in the calendar

**Status:** built on a branch, waiting for Gabriel's OK to go online

## Goal

When a call books something, one press puts it in the user's calendar.

## What the user sees

Under "What happened", a card shows what was booked and when, with **Add to my calendar**. It downloads a small calendar file that Google, Apple and Outlook calendars can open. Practice calls don't show it, because nothing was booked.

## How it works

- The summary after a call also asks the AI for the agreed day and time. The AI gets the date of the call, so it can work out "Friday".
- Code keeps it only if it's a real time in the coming year.
- The time has no time zone. It shows as it was said on the call, which is the other person's clock. The event lasts one hour.
- The file is made in the browser, so no calendar account is connected.

## Changes

- Database: `15_call_event.sql` adds `event` to `calls`.
- Code: `summarizeCall` in `_shared/ai.ts`, `lib/calendar.ts` and `CallView`.

## Not known yet

- How often the AI finds the right time in real calls. The user should compare it with the summary.
- How the file opens on an iPhone.

## How to check it

- A made-up date, a past date and a missing time give no card.
- The file has the right start and end, also over midnight and with long or non-English text.
