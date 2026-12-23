# 012: Stop calling people who ask

**Status:** built on a branch, waiting for Gabriel's OK to go online

## Goal

When someone tells Relay not to call again, Relay never calls that number again, from any account. This has to work before strangers can use Relay. US rules also [expect callers to respect such a request](https://www.govinfo.gov/content/pkg/FR-2024-03-05/html/2024-04587.htm).

## What the user sees

If a number is on the list, a real call to it doesn't start: "Someone at this number asked Relay not to call again, so Relay can't call it." No credit is used. Practice calls still work.

## How it works

- Code looks for clear words, such as "stop calling me", "don't call me again" or "take me off your list". The AI doesn't decide this.
- "I'm not interested" and "don't call before nine" end or change the call, but don't put the number on the list.
- Only the phone number and the date are kept, not the words. So it also works before someone agrees to notes.
- Every real call is checked when it starts: from Relay's number, from the user's phone, and at a scheduled time.

## Changes

- Database: `14_blocked_numbers.sql` adds the table `blocked_numbers`. Only the server can read or change it.
- Code: `_shared/blocked.ts`, and the words in `_shared/greeting.ts`.

## What it doesn't do yet

- The phone app hangs up by itself when someone objects during the opening, before the server hears any words. Those requests aren't on the list yet.
- Nobody can ask in another language, on a web page or by calling back.
- The owner takes a number off the list in Supabase, for example after a test.

## How to check it

- Clear requests count, and similar harmless sentences don't.
- After a request, no account can start a real call to that number.
- The browser can't read or change the list.
