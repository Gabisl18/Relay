# 005: An Android app that calls through your own SIM

**Status:** a test app, not released

## Goal

Relay calls any number from the user's own phone and number, with one button and no phone company in between.

## What the user sees

- The user opens Relay's website on the phone and plans a call in the chat. **Call … now** opens the app, which calls right away.
- The first call from each Relay account needs a yes in the app. After that, one press is enough.
- Relay waits for a hello. If voicemail answers, it hangs up without a message. Otherwise it holds the conversation and hangs up.
- The website shows the conversation, then the summary.
- **Check this phone** tests everything except a real call.

## Changes

- Database: none.
- App: `android/` calls, finds where each person starts and stops talking, and uses the phone's own speech recognition and voice.
- Functions: `talk` returns a key when a real call starts. The new `phone-call` lets the app get the plan, send what it heard and end the call. The key works for that one call, only while it's going.
- Website: a browser opened by the app remembers it, and its call button uses the app.
- Services and keys: none. The phone needs [Shizuku](https://shizuku.rikka.app/), which gives the app permission to use the call's sound.

## What we know

- On a Pixel 11 with Android 17, the app places calls through the SIM and sends its voice into the line.
- On the same phone, a pretend conversation in phone quality works from the hello to the goodbye, with pauses of about 1 to 2 seconds before the AI's own thinking time.
- The phone's speech recognition stops early after a long pause, so the app makes the sound louder and the pauses shorter first.
- Not proven yet: hearing the other person well enough, and a whole conversation with a person.
- Google Play won't accept an app that works this way. A version for many people still needs a phone company.

## How to check it

- **Check this phone** says the phone is ready.
- A person who says hello can finish a short call with Relay, and the summary appears on the website.
- Voicemail gets no message, and the credit comes back.
- 911, short numbers and numbers with a missing digit are refused.
- A link from another account doesn't call without a yes in the app.
