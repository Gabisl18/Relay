# 003: Call from my own phone

**Status:** built on the `call-from-phone` branch, not released and not yet tried on a real call

## Goal

A user can make a real call from their own phone and number, without Twilio. Relay does the talking through the computer that the phone is connected to.

## What the user sees

- **Call from my phone** is the first choice on a plan with a phone number.
- The next screen opens the call in the app connected to their phone, such as Windows Phone Link. When someone answers, the user chooses **They answered** and Relay starts talking.
- Relay listens, answers, says goodbye and writes the summary. The user hangs up.

## Changes

- Database: none. A `real` call without a `phone_call_id` was made by the user's phone.
- Code: `talk` can start a real call, `realCallNumber` holds the checks both kinds of real call share, and `TalkCall` has the new screen.
- Services and keys: none.

## How to check it

- Every account can call every number. A personal call still needs the person's yes, and sales calls are still refused.
- Calls through Twilio still need an approved account and number.
- Relay says nothing until the user chooses **They answered**. Its first sentence says it's an AI.
- If nobody answered, the credit comes back.
- Another user can't join or read the call.

## Limits

- The phone has to stay near the computer, and it can't make other calls meanwhile.
- The website can't hear when someone answers, and it can't hang up. The user does both.
- The computer may filter out its own speakers, so the other person may not hear Relay. A virtual sound cable could fix that.
