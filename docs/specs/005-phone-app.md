# 005: An Android app that calls through your own SIM

**Status:** a test app, not released

## Goal

Relay calls any number from the user's own phone and number, with one button and no phone company in between.

## What the user sees

- The user opens Relay's website on the phone and plans a call in the chat. **Call … now** opens the app, which calls right away.
- The first call from each Relay account needs a yes in the app. After that, one press is enough.
- Relay waits for a hello, holds the conversation and hangs up.
- When the other person talks over Relay, it stops and listens. It always finishes its opening, which says it's an AI and asks about notes, and its goodbye.
- If voicemail answers, Relay hangs up without a message, and the website explains it.
- If the phone's call screening asks who is calling, Relay says it's an AI, for whom it calls and why. Then it waits up to about a minute for the person. When they pick up, they hear the whole opening.
- The website shows the conversation, then the summary.
- **Check this phone** tests everything except a real call.

## Changes

- Database: none.
- App: `android/` calls, notices when the other person is done talking, and uses the phone's own speech recognition and voice.
- Functions: `talk` returns a key when a real call starts. The new `phone-call` lets the app get the plan, send what it heard and end the call. The key works for that one call, only while it's going.
- Website: a browser opened by the app remembers it, and its call button uses the app.
- Services and keys: none. The phone needs [Shizuku](https://shizuku.rikka.app/), which gives the app permission to use the call's sound.

## What we know

- On a Pixel 11 with Android 17, the app places calls through the SIM and sends its voice into the line.
- On the same phone, a pretend conversation in phone quality works from the hello to the goodbye, with pauses of about 1 to 2 seconds before the AI's own thinking time.
- Silence is a poor sign that someone finished: two real calls failed when the line was never quiet. Now the turn also ends when no new words come, and only words can make an answer voicemail. When Relay isn't sure, it talks.
- Voices much quieter than the person on the phone are left out, so people nearby don't confuse Relay.
- Only real words stop Relay: not noise, "uh-huh" or an echo of its own words. In pretend calls it stopped about 1.5 seconds after the person started, and heard their whole sentence.
- The phone's speech recognition gets stuck when it's asked about noise too often. So the app learns how loud the line's noise is, and looks less often when it finds no words.
- After an interruption, the transcript still shows all of Relay's sentence, also the part that wasn't said.
- The phone's speech recognition stops early after a long pause, so the app makes the sound louder and the pauses shorter first.
- On December 22, 2026, it finished a first short conversation with a person, started from the website.
- Not proven yet: long calls, noisy places, talking over Relay and call screening on a real call.
- Google Play won't accept an app that works this way. A version for many people still needs a phone company.

## How to check it

- **Check this phone** says the phone is ready.
- A person who says hello can finish a short call with Relay, and the summary appears on the website.
- Say something while Relay is talking. It stops, and answers what you said.
- Voicemail gets no message, and the credit comes back.
- A long greeting from a business doesn't count as voicemail. The app decides by the words, on the phone, and saves none of them.
- 911, short numbers and numbers with a missing digit are refused.
- A link from another account doesn't call without a yes in the app.
