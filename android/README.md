# Relay Phone (test)

An Android app that makes Relay's calls through your own SIM, without a phone company in between. You plan the call on Relay's website, and the app calls, listens and talks.

## What you need

- An Android phone with Android 14 or newer. The method was reported to work on a Pixel 11 Pro. On a Pixel 11, calling and speaking into the line worked. A first short conversation with a person worked too.
- [Android Studio](https://developer.android.com/studio), to put the app on the phone.
- [Shizuku](https://shizuku.rikka.app/), which gives the app the extra permission for call sound. Start it again after each phone restart.

## Put it on your phone

1. In Android Studio, open this folder and wait until it finishes loading.
2. Turn on **Developer options** and **USB debugging** on the phone, and connect it with a cable or with **Pair Devices Using Wi-Fi**.
3. Press **Run**.
4. Install Shizuku on the phone, and start it.
5. Open Relay Phone and press **Check this phone**. Allow what it asks for. It doesn't call anyone.
6. Press **Open Relay**, plan a call, and press its call button.

If the build says "Unable to establish loopback connection" on Windows, set `JAVA_TOOL_OPTIONS` to `-Djdk.net.unixdomain.tmpdir=` and a short folder path without spaces.

If people can't hear Relay, turn on the sound check in the app and call someone who can tell you what they hear. Relay says up to four numbers, and you choose the one they heard.

To run the tests: `./gradlew testDebugUnitTest`.

To hear how the phone copes with a whole conversation, without calling anyone, run `adb shell am start -n com.relay.phone/.PretendCall` and read the log with `adb logcat -s RelayPretend`. It plays a person, a business, a voicemail greeting, call screening, a noisy line, people talking nearby and someone who talks over Relay, all in the quality of a phone line. Add `--es stories noise,interrupt` to play only some. The `check` story plays a sound check.

To see how fast each voice on the phone is, run `adb shell am start -n com.relay.phone/.VoiceList` and read the same log.

## How it works

- `MainActivity.kt`: the screen. It takes a call from the website, checks the phone and starts the call.
- `CallService.kt`: runs one call from start to end.
- `Conversation.kt`: whose turn it is, and when to stop.
- `Opening.kt`: what Relay says first, and how it goes on after someone talks over it.
- `Greeting.kt`: tells voicemail, call screening and people apart by their words.
- `Way.kt`: the ways to send Relay's voice into a call. A sound check finds the one that works.
- `Turns.kt`: decides when the other person is done talking, by silence or by no new words.
- `TalkOver.kt`: notices when the other person talks over Relay, so it stops and listens.
- `PhoneLine.kt`: the real call's sound. `PhoneVoice.kt` turns speech into text and text into speech, on the phone, with the voice the user chose.
- `RelayServer.kt`: asks Relay online what to say next. The AI and the rules are there, not in the app.
- `CallSound.kt`: the helper. Shizuku runs it with developer permissions, and `Helper.kt` connects to it. It waits for the answer, passes sound both ways and hangs up.
- `Voice.kt`: small sound and phone number functions. It also finds the first sentence, so Relay can start talking before the rest is ready.

## Rules

- Every call opens by saying it's an AI. People can talk over the rest of the opening, but not over that sentence or the question about notes.
- Only call people who said yes to a call from an AI.
- The app refuses 911 and other short numbers.
- The app saves no sound and no words. Relay's website saves the transcript, if the person allowed notes.
- A call starts only after a press on the website. A new account also needs a yes in the app.

## Limits

It uses hidden Android functions, so an update can break it, and Google Play won't accept it.

## Thanks

We learned that this is possible from [Voice SIP Agent](https://github.com/sparkcyf/android-voice-sip-agent) (GPL-2.0). None of its code is copied here. The idea for `ShellContext` comes from [scrcpy](https://github.com/Genymobile/scrcpy) (Apache-2.0).
