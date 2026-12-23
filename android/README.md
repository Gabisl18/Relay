# Relay Phone (test)

A small Android app that answers one question: can Relay speak and listen on a call made through your own SIM?

It calls a number and waits for a hello. If voicemail answers, it hangs up without a message. Otherwise it says it's an AI, listens for 6 seconds and repeats what it heard. If the other person hears both, it works.

## What you need

- An Android phone with Android 14 or newer. The method was reported to work on a Pixel 11 Pro. On a Pixel 11, calling and speaking into the line worked. We haven't talked with a person yet.
- [Android Studio](https://developer.android.com/studio), to put the app on the phone.
- [Shizuku](https://shizuku.rikka.app/), which gives the app the extra permission for call sound. Start it again after each phone restart.

## Put it on your phone

1. In Android Studio, open this folder and wait until it finishes loading.
2. Turn on **Developer options** and **USB debugging** on the phone, and connect it with a cable or with **Pair Devices Using Wi-Fi**.
3. Press **Run**.
4. Install Shizuku on the phone, start it, and allow Relay Phone when it asks.

If the build says "Unable to establish loopback connection" on Windows, set `JAVA_TOOL_OPTIONS` to `-Djdk.net.unixdomain.tmpdir=` and a short folder path without spaces.

To run the tests: `./gradlew testDebugUnitTest`.

## How it works

- `MainActivity.kt`: the screen. It checks the number, makes Relay's voice, and places the call.
- `CallSound.kt`: the helper. Shizuku runs it with developer permissions. It waits for the answer, speaks, listens and hangs up.
- `Voice.kt`: small sound and phone number functions, with tests in `VoiceTest.kt`.

## Rules

- Every call opens by saying it's an AI.
- Only call people who said yes to a call from an AI.
- The app refuses 911 and other short numbers.
- Nothing the other person says is saved.
- A person presses Call. The app never calls by itself.

## Limits

It uses hidden Android functions, so an update can break it, and Google Play won't accept it.

## Thanks

We learned that this is possible from [Voice SIP Agent](https://github.com/sparkcyf/android-voice-sip-agent) (GPL-2.0). None of its code is copied here. The idea for `ShellContext` comes from [scrcpy](https://github.com/Genymobile/scrcpy) (Apache-2.0).
