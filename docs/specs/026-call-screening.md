# 026: Call screening and a clearer Twilio error

**Status:** built, but not tried on a real phone that screens calls yet.

## Goal

Many phones ask unknown callers who they are before they ring. In a real test, an iPhone did this while Relay was still saying its opening. Relay probably heard only the end of the question, took it as an answer about written notes, and hung up. It should wait for the person instead.

The same test showed "The phone service couldn't start the call" when the real reason was a number that isn't verified in Twilio's free trial.

## What the user sees

- When a phone asks who is calling, Relay says again that it's an AI, for whom it calls and why. Then it waits.
- When a phone or a person says "please hold", Relay says "Thank you, I'll hold." and waits.
- When someone comes to the phone, they hear the whole opening, with the question about notes.
- If nobody comes, Relay hangs up, says why, and uses no minutes.
- When a number isn't verified in Twilio, the message says so, and that trying again won't help. It appears once, not twice.

## How it works

- `greeting.ts` recognizes the end of the screening question too, and words that ask Relay to wait.
- The transcript keeps "(asked Relay to wait)" and "(came to the phone)" instead of the words. Neither counts as an answer or as a yes to notes. So there is no database change.
- A yes that Relay hears while it waits doesn't count, because that person may not have heard that Relay is an AI.
- While it waits, Relay listens for 25 seconds at a time instead of 7. It speaks up to 2 times on Twilio's free trial, which allows few steps, and up to 8 times after upgrading.

## What can't be promised

- The person decides whether to pick up. Relay never hides that it's an AI to get through.
- Phones use different words. New ones may have to be added.
- Saving the number as a contact is still the surest way for people you know.

## How to check it

- Unit tests run whole calls: screening, waiting, picking up, a yes too early, a refusal, voicemail and nobody coming.
- A browser test: the reason a call couldn't start appears once.
- Still to do: a real call to an iPhone that screens calls.
