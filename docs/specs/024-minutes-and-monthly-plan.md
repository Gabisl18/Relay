# 024: Minutes instead of credits, and a monthly plan

**Status:** built, in Stripe's test mode. Only approved accounts can join Relay Plus. No real payment, and no real call's cost, has been measured yet.

## Goal

People who use Relay often pay once a month and don't have to keep buying credits. Everyone sees how many **minutes** they have left.

## Why minutes, not calls

A 10-minute call costs Relay much more than a 1-minute call. With a number of calls, long calls lose money, so there would have to be a second limit. Minutes are fairer and give people one number to follow.

## What the user sees

| | Free | Relay Plus |
|---|---|---|
| Price | $0 | $9.99 a month |
| Minutes | 10 to start with | 100 a month, about 50 short calls |
| Unused minutes | Stay until used | Stay for one more month |
| Practice calls | Free, up to 10 a day | Free, up to 10 a day |
| Extra minutes | 30 for $5 | 30 for $5 |

- The menu says "42 minutes left" and opens the page with the plan and past payments.
- After a call: "This call used 3 minutes. You have 97 left."
- **Cancel my plan** is one button. The plan works until the paid month ends, and **Keep my plan** undoes it.

## Rules

- Twilio's own call time counts, from when someone picks up. It is rounded up to whole minutes, and the page says so before anyone pays.
- A call that doesn't go through uses none: nobody answered, voicemail answered, or the person didn't agree to notes.
- When minutes run out during a call, it can finish. No call lasts longer than 10 minutes. The count stops at zero.
- Last month's minutes are used first, then this month's, then extra ones. Extra minutes don't expire.
- Calls from the user's own phone use no minutes, because Relay doesn't pay for the line. They share the daily limit with practice calls.
- The daily safety limits for real calls stay.
- A payment that fails adds no minutes.
- A credit became 3 minutes, the same price as before for 10 short calls.

## Changes

- **Database (`93_minutes.sql`):** `plans`, `minutes_left`, `renew_plan`, `add_paid_minutes`, and the minutes of each call. The database takes the minutes in the same step that completes a call.
- **Code:** `monthly-plan` starts, stops and keeps a plan. `stripe-webhook` adds minutes once for each paid invoice. If Stripe's message is missing when a month is over, Relay asks Stripe itself.
- **Calls whose page was closed:** the timer now closes them after 11 minutes. Otherwise they would use no minutes and never get a summary.

## Money

Rough guesses for a member who uses all 100 minutes: $9.99, minus about $0.60 for the card and the cost of the calls. With the live voice, a minute costs about 5 to 8 cents, which leaves about $1.30 to $4.30. With the voice Relay uses today, it costs about 10 to 17 cents, so that member costs us $0.70 to $7.70 more than they pay. (Corrected on December 23, 2026. The first version said 4 to 7.5 cents, which assumed the live voice and left out some of its cost.) A number of their own would cost $1.15 more. Measure 20 real calls, including unanswered ones and voicemail, before setting the final price.

## Not built yet

- **A Relay number included in Plus.** Numbers need a paid Twilio account, so they are still separate and closed.
- Hanging up after 5 minutes on hold was built later, in [spec 027](027-phone-menus.md).
- **Selling in the phone apps.** They show the minutes left, but no prices.
- A higher plan with the user's own voice, after [023](023-your-own-voice.md) works on real calls.
- A lawyer's check of the rules for monthly payments.

## How to check it

- One paid invoice adds 100 minutes, even if Stripe sends it twice.
- 90 unused minutes stay for one month, and are gone after the next payment.
- A completed call takes its minutes once. A failed one takes none.
- Without minutes, a real call is refused before it dials, and a practice call works.
- Another user can't see the plan, and the browser can't add minutes.
