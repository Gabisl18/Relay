# 026: Call screening, first words and a clearer Twilio error

**Status:** built. The first part was tried on a real call, where Relay missed the person's first words. The part about first words comes from that call and hasn't been tried on a real one yet.

## Goal

Many phones ask unknown callers who they are before they ring. In a real test, an iPhone did this while Relay was still saying its opening. Relay probably heard only the end of the question, took it as an answer about written notes, and hung up. It should wait for the person instead.

The same test showed "The phone service couldn't start the call" when the real reason was a number that isn't verified in Twilio's free trial.

## What the user sees

- When a phone asks who is calling, Relay says again that it's an AI, for whom it calls and why. Then it waits.
- When a phone or a person says "please hold", Relay says "Thank you, I'll hold." and waits.
- When someone comes to the phone, they hear the whole opening, with the question about notes.
- If nobody comes, Relay hangs up, says why, and uses no minutes.
- When a number isn't verified in Twilio, the message says so, and that trying again won't help. It appears once, not twice.

- Someone who talks during the opening isn't heard, because nothing may cut off the sentence that says it's an AI. Relay now asks again after 4 seconds instead of 7: "Hello? Can you hear me?" and the question about notes.
- A plain "Hello?" gets a hello back, why Relay calls and the question about notes. It doesn't use up a try.
- After an unclear answer, Relay reacts in one short sentence. It asks up to three times instead of two before it says goodbye.

## How it works

- `greeting.ts` recognizes the end of the screening question too, and words that ask Relay to wait.
- The transcript keeps "(asked Relay to wait)" and "(came to the phone)" instead of the words. Neither counts as an answer or as a yes to notes. So there is no database change.
- A yes that Relay hears while it waits doesn't count, because that person may not have heard that Relay is an AI.
- While it waits, Relay listens for 25 seconds at a time instead of 7. It speaks up to 2 times on Twilio's free trial, which allows few steps, and up to 8 times after upgrading.

- "(said hello)" is a third note like that.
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
