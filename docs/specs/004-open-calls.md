# 004: Calls to any US number, in one click

**Status:** built, not released

## Goal

Anyone can have Relay call any US number from any device, without the owner approving each number. Limits, not a list, keep the cost and the abuse down.

## What the user sees

- **Call … now** is the main button. Relay dials, talks, listens and hangs up.
- A clear message when a daily limit is reached.

## Changes

- Database: `8_call_limits.sql` adds `phone_call_log` and the function `claim_phone_call`.
- Code: `place-call` checks the limits, `isUsNumber` allows only normal US numbers, and no call runs longer than 10 minutes.
- Services and keys: the secret `REAL_CALLS_PER_DAY` opens calls to everyone and is the limit for the whole site. Set it to 0 to go back to the approved list at once. A paid Twilio account is needed, because a trial calls only verified numbers.

## Limits in 24 hours

| Who | Calls | To one phone |
|---|---|---|
| A user | 5 | 2, from all users together |
| The owner (`REAL_CALLER_EMAILS`) | 20 | 20 |
| The whole site | `REAL_CALLS_PER_DAY` | |

## How to check it

- A new account can call a US number that isn't on any list.
- Other countries, paid lines such as 900 numbers, sales calls, and personal calls without the person's yes are refused.
- Each limit stops the next call before anything is dialed, and the plan stays ready for later.

## Before advertising it

- Real payments, so credits cost real money.
- A list of people who asked not to be called again, a way to report abuse, and a way to block an account.
- A lawyer's check of the calling rules.
