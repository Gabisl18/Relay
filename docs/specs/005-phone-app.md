# 005: An Android app that calls through your own SIM

**Status:** a test app, not released

## Goal

Relay calls any number from the user's own phone and number, with one button and no phone company in between.

## What the user sees

- The test app has a name, a phone number, a box to confirm the person said yes, and **Call now**.
- Relay waits for a hello. If voicemail answers, it hangs up without a message. Otherwise it says it's an AI, listens, and repeats what it heard.

## Changes

- Database: none.
- Code: a separate Android app in `android/`. The website doesn't use it yet.
- Services and keys: none. The phone needs [Shizuku](https://shizuku.rikka.app/), which gives the app permission to use the call's sound.

## What we know

- On a Pixel 11 with Android 17, the app places calls through the SIM and sends its voice into the line.
- Not proven yet: a conversation with a person. The first four calls were probably answered by voicemail.
- Google Play won't accept an app that works this way. A version for many people still needs a phone company.

## Steps

1. A person answers, hears Relay, and hears their own words back.
2. The app listens and answers with Relay's AI, under the same rules as other calls.
3. A call planned in the chat starts on the phone with one button.

## How to check it

- A person who says hello hears the whole test.
- Voicemail gets no message.
- 911, short numbers and numbers with a missing digit are refused.
