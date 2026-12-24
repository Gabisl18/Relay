# 026: Call screening, first words and a clearer Twilio error

**Status:** built. Screening, holding and the message worked on a real call on December 23, 2026. There the person had to agree to notes twice and waited about 10 seconds. The fix for that hasn't been tried on a real call yet.

## Goal

Many phones ask unknown callers who they are before they ring. In a real test, an iPhone did this while Relay was still saying its opening. Relay probably heard only the end of the question, took it as an answer about written notes, and hung up. It should wait for the person instead.

The same test showed "The phone service couldn't start the call" when the real reason was a number that isn't verified in Twilio's free trial.

## What the user sees

- When a phone asks who is calling, Relay says again that it's an AI, for whom it calls and why. Then it waits.
- When a phone or a person says "please hold", Relay says "Thank you, I'll hold." and waits.
- When someone comes to the phone, they hear the whole opening, with the question about notes.
- If nobody comes, Relay hangs up, says why, and uses no minutes.
- When a number isn't verified in Twilio, the message says so, and that trying again won't help. It appears once, not twice.

- Someone who talks during the opening isn't heard, because nothing may cut off the sentence that says it's an AI. Relay now asks again after 3 seconds instead of 7: "Hello? Can you hear me?" and the question about notes.
- The question about notes is the exception. A yes counts as soon as Relay starts asking it.
- A plain "Hello?" gets a hello back, why Relay calls and the question about notes. It doesn't use up a try.
- After an unclear answer, Relay reacts in one short sentence. It asks up to three times instead of two before it says goodbye.

## How it works

- `greeting.ts` recognizes the end of the screening question too, and words that ask Relay to wait.
- The transcript keeps "(asked Relay to wait)" and "(came to the phone)" instead of the words. Neither counts as an answer or as a yes to notes. So there is no database change.
- A yes that Relay hears while it waits doesn't count, because that person may not have heard that Relay is an AI.
- While it waits, Relay listens for 25 seconds at a time instead of 7. It speaks up to 2 times on Twilio's free trial, which allows few steps, and up to 8 times after upgrading.

- "(said hello)" is a third note like that.
- Twilio's setting "auto" let it decide when someone was done, which took several seconds on a real call. Now 1 second of silence ends an answer, with [Twilio's model for conversations](https://www.twilio.com/docs/voice/twiml/gather), which needs a fixed time.
- Relay answered Twilio in Virginia while the database is in Oregon. With `DATABASE_REGION`, Twilio reaches a [function next to the database](https://supabase.com/docs/guides/functions/regional-invocation). In a test on December 23, 2026, a request that needs Supabase once took about 160 ms there and 650 ms before.
- With a copied voice, the opening is one recording, so its question can't be answered early.
- `call-turn` logs how many words Twilio heard and how sure it was, but never the words. That shows whether a missed answer is Twilio's hearing or Relay's reaction.

## What can't be promised

- The person decides whether to pick up. Relay never hides that it's an AI to get through.
- Phones use different words. New ones may have to be added.
- Saving the number as a contact is still the surest way for people you know.

## How to check it

- Unit tests run whole calls: screening, waiting, picking up, a yes too early, a refusal, voicemail and nobody coming.
- A browser test: the reason a call couldn't start appears once.
- Unit tests for first words that got lost, hellos, long answers and three unclear answers.
- Still to do: a real call where the person says hello first, with and without call screening.
