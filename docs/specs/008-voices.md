# 008: Human voices that the user chooses

**Status:** planned

## Goal

Relay should sound like a person, not a robot, and each user should be able to choose the voice. The same voices work on the website and in the phone app.

## What the user sees

- The website and the app both have **Relay's voice**: about 12 American voices, each with a name and a button to hear it.
- One choice counts everywhere. It is saved in the account, so a voice chosen on the website is also the voice in the app.
- The first use downloads the voice once, about 65 MB, and shows the progress. Until it's ready, or on a device that can't use it, Relay speaks with today's voices.
- A call never waits for the voice. If it is too slow on a phone, the phone's own voice takes over.
- Relay still says it's an AI at the start of every call.

## The voice

[Phonon 31M](https://huggingface.co/gradium/phonon-31m-en) makes the sound on the user's own device, so there is no key, no daily limit and no cost for each call. The model and [its voices](https://huggingface.co/gradium/phonon-voices) are Apache-2.0, and [the program that runs it](https://github.com/gradium-ai/xn-ptts) is MIT or Apache-2.0, so a business may use them. Its makers measured 68 milliseconds until the first sound on a Raspberry Pi 5. Nobody has measured it on our Pixel yet, so that is the first step.

We don't copy the voice of a real person who hasn't agreed to it.

One-click calls through Twilio can't use Phonon. They keep Google's natural voice there, and the closest match is chosen.

## Changes

- Database: `profiles.voice`, a new migration. Only the server writes it, and only names from our list.
- Code: one list of voices for the website, the server and the app. The website uses the `phonon-tts` package. The app runs the same package in a hidden web view, so it needs no second program.
- Services and keys: none.

## How to check it

1. On the Pixel, measure the time until the first sound and whether it keeps up with talking. Stop here if the first sound takes longer than half a second.
2. Pretend calls on the phone still pass, and the pause before Relay talks doesn't get longer.
3. The choice on the website is the voice in the app.
4. Another user can't change or see someone's choice, and a voice outside the list is refused.
