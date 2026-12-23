# 009: A voice that listens and talks by itself

**Status:** waiting for approval

## Goal

Relay should sound like a person on the phone. People still notice an AI voice with spec 008's small voice. That is partly because Relay turns speech into text, asks the AI, and reads the answer aloud, so the voice never hears how someone talks.

A speech-to-speech model does it in one step. It hears the other person's voice and answers with its own, so the tone fits what was said.

## What the user sees

- The same button and the same app. On the call, Relay answers in a more natural voice and stops when someone talks over it.
- A choice of voices, with samples.
- Relay still says it's an AI at the start of every call.

## How it works

1. The app says the opening and asks about notes as it does now. Code writes those sentences, not the AI.
2. After that, the app connects to `gemini-live-1` with a key for this one call. The server makes the key and locks Relay's instructions into it. Our own Gemini key never reaches the phone.
3. Google returns the words of both sides. The server saves them and writes the summary as it does now, and hides long numbers.
4. If the connection fails, today's way takes over in the same call.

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

- Whether the opening can use exactly the same voice. If it can't, the change of voice will be heard.
- How fast it answers from the Pixel, and how it sounds through a phone line.

## How to check it

1. Listen to the model in Google AI Studio before any code is written.
2. Pretend calls on the Pixel: the first sound comes within a second after someone stops talking, and Relay stops when interrupted.
3. A roommate who agreed compares a call with each voice.
4. Nothing is sent to Google before a needed yes. The key can't be used twice.
