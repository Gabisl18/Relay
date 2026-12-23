# 014: Hear the live voice in a practice call

**Status:** built on a branch, waiting for Gabriel's OK to go online

## Goal

Twilio's free trial blocks the live voice on website calls ([spec 011](011-live-voice-on-website-calls.md)). This lets the owner hear and judge that voice now, on a computer, without calling anyone or paying Twilio.

## What the user sees

- In **Talk to Relay yourself**, a box: "Try the live voice after I say yes". Only approved accounts see it.
- After the yes to notes, the user just talks. Relay answers by itself and stops when interrupted.
- If it stops working, the page says so and the usual voice goes on.

## How it works

- The browser connects to Google directly, with a key for one conversation from `talk`. Relay's instructions are locked into the key.
- It uses the same rules as the sound bridge (`bridge/src/live-talk.ts`), so a practice call shows how a website call will behave.
- Nothing from the microphone is sent before the yes.
- The words are saved as in every call, and an objection to notes erases them.

## Changes

- Database: none.
- Code: `lib/live-call.ts` (new), `TalkCall`, and the actions `live` and `lines` in `talk`.
- It needs `GEMINI_API_KEY`, which the site already has. With a free key, people at Google may listen, so the box says not to say anything private. The free key also allows only a few conversations a day.

## Not known yet

- How it sounds and how fast it answers with the real Google. Tests use a pretend one.
- Whether it works in Safari and Firefox.
- Through a phone line it will sound less clear than here, because phones carry less sound.

## How to check it

- With a pretend Google: the voice talks after a yes, the call ends after a goodbye, and a broken connection goes back to the usual voice.
- Other accounts don't see the box, and the server refuses them.
