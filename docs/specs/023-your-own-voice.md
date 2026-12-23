# 023: Your own voice

**Status:** the free test for approved accounts is built. Everyone sees the section, but recording stays off until `ELEVENLABS_API_KEY` is saved, and it hasn't run with the real ElevenLabs or on a real call yet. The monthly price isn't built.

## Goal

A user who pays monthly can let Relay call in a copy of their own voice.

## What the user sees

1. On **Relay's voice**: **Your own voice**, with what happens to the recording. Later also the price.
2. They confirm that they are 18 or older, don't live in Illinois and record only themselves. Later they also pay with Stripe.
3. They read a short text aloud for about a minute. It says that they allow this copy, and has five words that are new each time.
4. They hear a sample, then keep it, record again or delete it.
5. **Delete my voice** is always there. It also deletes the copy at ElevenLabs.

## Rules that protect people

- **Only their own voice.** It has to be recorded live in Relay. Files can't be uploaded. Relay checks that the five new words were said, because an old recording of someone else can't have them. This makes misuse hard, not impossible.
- **Every call still starts by saying it's an AI**, and with this voice it also says so about the voice: "Hi, I'm an AI assistant with a copied voice, calling on behalf of Dana." People who know the user could otherwise believe it's them. This can't be turned off.
- Relay never uses it to pass a voice check, for example at a bank.
- One voice for each account, and only that account can use it.
- Not in Illinois. ElevenLabs' privacy policy says people there may not use its voice modeling. Other states have laws about voice recordings too, so a lawyer should read this before real customers pay.

## How it works

- Relay's server sends the recording to ElevenLabs (`POST /v1/voices/add`) and keeps only the voice's ID. Relay doesn't keep the recording.
- **Practice calls on the website:** `speak` makes the sound of one saved line. The store apps don't offer it yet, and calls from the user's own phone use the usual voices.
- **Calls through Twilio:** Twilio's pages don't say that it can use a copied voice from our ElevenLabs account, so our server (`call-voice`) makes the sound and Twilio plays it. The words are locked into the address. This may make answers slower, and that isn't measured yet.
- Google's live voice never joins these calls, because the voice would change.
- If ElevenLabs fails during a call, Relay's usual voice says that sentence. The opening still mentions the copy then, which is harmless.
- The voice is deleted when the user presses **Delete my voice**, and with the account. Later also 30 days after they stop paying.

## Changes

- Database: `own_voices` for the voice's ID and `calls.own_voice`, with Row Level Security and tests. The ID never goes to the browser.
- Code: a function that makes and deletes the voice, the recording page, the opening sentence in code, and Stripe's subscription as in [006](006-relay-number.md).
- Words: `/privacy` and the box the user checks before recording. The stores' forms, before the apps offer it.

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

1. The recording page and the voice, for approved accounts. Built, because Gabriel asked for it before the test by hand.
2. Gabriel saves the ElevenLabs key, records himself, and tries a practice call and a real one. Go on only if it sounds like him and answers come fast enough.
3. Ask ElevenLabs if Relay may offer this to its users. Their rules don't allow every kind of reselling.
4. The monthly price, after payments are real.

## How to check it

- A recording without the new sentence is refused, and so is a file.
- Another account can't use the voice or see its ID.
- The opening sentence names the AI and the copied voice on every call.
- Deleting the voice, the subscription or the account removes it at ElevenLabs.
