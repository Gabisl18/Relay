# 009: A voice that listens and talks by itself

**Status:** built and tested with a pretend Google. Not tried with the real one yet, and off unless someone turns it on in the app

## Goal

Relay should sound like a person on the phone. People still notice an AI voice with spec 008's small voice. That is partly because Relay turns speech into text, asks the AI, and reads the answer aloud, so the voice never hears how someone talks.

A speech-to-speech model does it in one step. It hears the other person's voice and answers with its own, so the tone fits what was said.

## What the user sees

- The same button and the same app. On the call, Relay answers in a more natural voice and stops when someone talks over it.
- A choice of voices, with samples.
- Relay still says it's an AI at the start of every call.

## How it works

1. The app says the opening and asks about notes as it does now. Code writes those sentences, not the AI.
2. While the opening is said, the app connects to `gemini-live-1` with a key for this one call. The server makes the key and locks Relay's instructions into it. Our own Gemini key never reaches the phone.
3. Only after a yes does the app send sound to Google. A short, clear yes such as "sure, go ahead" is recognized by code. The AI judges any other answer.
4. The opening is said in the same Google voice, made sentence by sentence before the phone rings, so the voice doesn't change.
5. Google returns the words of both sides. The server saves them and writes the summary as it does now, and hides long numbers.
6. If someone says they don't want notes later in the call, the server erases what they said and Relay hangs up.
7. If the connection fails, or Google doesn't answer for 6 seconds, today's way takes over in the same call.

## Rules that don't change

- Where a yes to notes is needed, the live model starts only after that yes. Before it, the person's voice stays on the phone.
- The app ends the call after a goodbye, when they ask Relay to stop, and after 10 minutes at the latest.
- Voicemail, call screening and the purposes that aren't allowed work as they do now.

## Costs and data

From [Google's prices](https://ai.google.dev/gemini-api/docs/pricing) on December 23, 2026:

| | Free | Paid |
|---|---|---|
| Price | $0, about 20 calls a day | $0.005 a minute to listen, $0.018 a minute to talk |
| Google may use the sound to improve its products, and people may review it | Yes | No |

So a three-minute call costs at most about 7 cents. The free kind is only for tests with people who know about it. Real calls need the paid kind.

## Not known yet

- Whether Google's two voices with the same name really sound the same, in the opening and in the conversation.
- How fast it answers from the Pixel, and how it sounds through a phone line.

## How to check it

1. `npm run test:live` asks the real Google for one short answer. It needs a Gemini key.
2. Pretend calls on the Pixel: the first sound comes within a second after someone stops talking, and Relay stops when interrupted.
3. A roommate who agreed compares a call with each voice.
4. Nothing is sent to Google before a needed yes. The key can't be used twice.
