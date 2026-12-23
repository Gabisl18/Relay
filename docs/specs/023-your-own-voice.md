# 023: Your own voice

**Status:** proposed. Nothing is built. It needs [020](020-elevenlabs-voices.md) first.

## Goal

A user who pays monthly can let Relay call in a copy of their own voice.

## What the user sees

1. On **Relay's voice**: **Your own voice**, with the price and what happens to the recording.
2. They choose their state, say they are 18 or older, and pay with Stripe.
3. They read a short text aloud for about a minute. It includes a sentence that is new each time and says they allow this copy.
4. They hear a sample, then keep it, record again or delete it.
5. **Delete my voice** is always there. It also deletes the copy at ElevenLabs.

## Rules that protect people

- **Only their own voice.** It has to be recorded live in Relay. Files can't be uploaded. Relay checks that the new sentence was said, because an old recording of someone else can't say it. This makes misuse hard, not impossible.
- **Every call still starts by saying it's an AI**, and with this voice it also says so about the voice: "Hi, I'm an AI assistant calling for Dana, in a copy of Dana's voice." People who know the user could otherwise believe it's them. This can't be turned off.
- Relay never uses it to pass a voice check, for example at a bank.
- One voice for each account, and only that account can use it.
- Not in Illinois. ElevenLabs' privacy policy says people there may not use its voice modeling. Other states have laws about voice recordings too, so a lawyer should read this before real customers pay.

## How it works

- Relay's server sends the recording to ElevenLabs (`POST /v1/voices/add`) and keeps only the voice's ID. Relay doesn't keep the recording.
- **Website and phone app:** the same way as the voices in 020.
- **Calls through Twilio:** Twilio's pages don't say that it can use a copied voice from our ElevenLabs account. If it can't, our server makes the sound and Twilio plays it. That may make answers slower, so it is measured before anything else is built.
- If the voice fails during a call, Relay's usual voice takes over. If it fails before the first words, the opening leaves out the part about the copy.
- The voice is deleted when the user stops paying, after 30 days, or at once when the account is deleted.

## Changes

- Database: a table for the voice's ID, its state and the subscription, with Row Level Security and tests. The ID never goes to the browser.
- Code: a function that makes and deletes the voice, the recording page, the opening sentence in code, and Stripe's subscription as in [006](006-relay-number.md).
- Words: `/privacy`, `/terms`, the consent screen and both stores' forms.

## Money, December 2026

| | Cost for Relay | Room for copied voices |
|---|---|---|
| ElevenLabs Starter | $6 a month | 10 |
| ElevenLabs Creator | $22 a month | 30 |
| ElevenLabs Pro | $99 a month | 160 |

- Speech costs about 6 cents for a two-minute call, on top of the phone call.
- Suggested price: **$5 a month**, and each call still uses 1 credit. Two users pay for the Starter plan. A limit on voices for the whole site keeps the cost known.
- Stripe is in test mode, so only the accounts in `REAL_CALLER_EMAILS` can use it at first.

## Build order

1. Test by hand, for the price of Starter: Gabriel makes a copy of his own voice at ElevenLabs, and we play it over a real phone call. Go on only if it sounds like him and starts in under half a second.
2. The ElevenLabs voices of 020.
3. The recording page and the voice, for approved accounts.
4. The monthly price, after payments are real.

## How to check it

- A recording without the new sentence is refused, and so is a file.
- Another account can't use the voice or see its ID.
- The opening sentence names the AI and the copied voice on every call.
- Deleting the voice, the subscription or the account removes it at ElevenLabs.
