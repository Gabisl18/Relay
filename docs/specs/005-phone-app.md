# 005: An Android app that calls through your own SIM

**Status:** a test app, not released

## Goal

Relay calls any number from the user's own phone and number, with one button and no phone company in between.

## What the user sees

- The user opens Relay's website on the phone and plans a call in the chat. **Call … now** opens the app, which calls right away.
- The first call from each Relay account needs a yes in the app. After that, one press is enough.
- Relay waits for a hello, holds the conversation and hangs up.
- When the other person talks over Relay, it stops and listens, also during the opening. "Hello?" gets a hello, "Who is this?" gets the answer, and then Relay goes on.
- Relay always finishes three things: the sentence that says it's an AI, the question about notes, and its goodbye. Nobody can agree to notes they didn't hear about.
- What people say over the opening isn't sent or saved. If they ask Relay to stop, it apologizes and hangs up.
- If voicemail answers, Relay hangs up without a message, and the website explains it.
- If the phone's call screening asks who is calling, Relay says it's an AI, for whom it calls and why. Then it waits up to about a minute for the person. When they pick up, they hear the whole opening.
- The website shows the conversation, then the summary.
- **Choose Relay's voice** plays the American voices on the phone, and Relay uses the chosen one. If an online voice is slow or fails, the phone's usual voice finishes the call.
- **Check this phone** tests everything except a real call.
- If people can't hear Relay, the user turns on the sound check for one call. Relay says up to four numbers, each sent into the call in another way, and each time says it's an AI. Then the app asks which number the other person heard, and uses that way from then on.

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
- Some real calls were silent for the other person, though Android sent Relay's voice to the phone line at a normal volume. The cause isn't known yet. The sound check tries both ways into the line, with the phone's microphone on and off.
- On December 22, 2026, it finished a first short conversation with a person, started from the website.
- On December 23, 2026, a person heard Relay on a real call with the usual way into the line, 14 minutes after a silent call that used the same way. So the silence comes and goes.
- On a real call, Relay once needed 4.7 seconds to answer, and most of that was the AI online. So Relay asks the AI again after 1.3 seconds, says "One moment, please" after 2, and starts to talk when its first sentence is ready.
- Relay turns their words into text during a pause, and answers after 0.8 seconds of quiet. After an unfinished sentence, such as one that ends with "and", it waits 1.2 seconds.
- Not proven yet: long calls, noisy places, talking over Relay and call screening on a real call.
- Google Play won't accept an app that works this way. A version for many people still needs a phone company.

## How to check it

- **Check this phone** says the phone is ready.
- A person who says hello can finish a short call with Relay, and the summary appears on the website.
- Say something while Relay is talking. It stops, and answers what you said.
- Voicemail gets no message, and the credit comes back.
- A long greeting from a business doesn't count as voicemail. The app decides by the words, on the phone, and saves none of them.
- After a sound check, the app asks which number they heard and keeps the answer for the next call.
- 911, short numbers and numbers with a missing digit are refused.
- A link from another account doesn't call without a yes in the app.
