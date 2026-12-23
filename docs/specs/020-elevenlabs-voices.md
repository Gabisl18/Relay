# 020: ElevenLabs voices

**Status:** proposed. Nothing is built.

## Goal

People on real calls still say Relay sounds like an AI. ElevenLabs makes some of the most human voices there are, so Relay should speak with one on calls, without getting slower.

## Test first, then pay for more

1. Make one short sample of the same three sentences with Relay's voice now and with three ElevenLabs voices.
2. Play them through a real phone call, because a phone line makes every voice sound worse.
3. Go on only if people hear a clear difference and the first sound comes in under half a second.

## What the user sees

- **Relay's voice** gets a new group on top, **Most human**, with about six voices. The 12 voices we have stay, and stay free.
- Relay still says it's an AI at the start of every call, in every voice.
- If ElevenLabs is slow, fails or reaches its limit, today's voice takes over in the same call.

## How each kind of call gets the voice

- **Website and phone app:** a server function sends one line of the user's own call to ElevenLabs (`eleven_v4_turbo`) and passes the sound on while it is being made. Like `speak`, it takes a line number, not free text.
- **Calls through Twilio:** Twilio's `<Say>` can use ElevenLabs voices by itself, but only with ElevenLabs' older Flash models. We try that first, because it is a small change. The newer models need Twilio's ConversationRelay, at $0.07 a minute, and are a later step.

## Changes

- Database: a new migration, so `profiles.voice` accepts the new names, plus a monthly limit on characters for each user. Both with tests.
- Code: `voices.ts` (the list), `voice.ts` (the sound), `phone-call`, and the players on the website and in the phone app.
- Services and keys: an ElevenLabs account and `ELEVENLABS_API_KEY`, which Gabriel saves in Supabase. The key should only be allowed to make speech, with a credit limit.

## Cost, December 2026

- The Starter plan is $6 a month, with the first month at $1. ElevenLabs' free plan doesn't allow business use, and can't use library voices from an app.
- Speech costs about $0.04 for 1,000 characters. A two-minute call has about 1,500 characters from Relay, so about 6 cents.
- Through Twilio, the best group of voices costs $0.13 for 1,000 characters. Twilio's price page doesn't name ElevenLabs.
- While Relay is being tested, only accounts in `REAL_CALLER_EMAILS` get these voices.

## Limits

- ElevenLabs' default voices stop working on December 31, 2026. We use only library voices whose owners promise a long notice, and keep a second choice for each.
- ElevenLabs gets the words that Relay says, so `/privacy`, the consent screen and the stores' forms must name it.
- No copy of a real person's voice without their written consent.

## How to check it

- The sample test above.
- The time until the first sound, measured on ten lines.
- A wrong key, a used-up limit and a slow answer each fall back to today's voice in the same call.
- Another user can't use someone's line, and text that isn't from the call is refused.
