# 011: The live voice on website calls

**Status:** built and turned off. Tested only with a pretend Twilio and Google. It waits for a paid Twilio account and the bridge on Cloudflare

## Goal

The public Relay is the website. It calls through Twilio, so it works from an iPhone, an Android phone or a computer, with nothing to install. The Android app stays as a test version.

Website calls still use the older way of talking: Twilio turns speech into text, the AI answers, and Twilio reads the answer aloud. This gives them the live voice from [spec 009](009-live-voice.md), which hears the person and answers by itself.

## What the user sees

- The same button on the website. On the call, Relay sounds more natural and stops when someone talks over it.
- Relay still opens by saying it's an AI, in a sentence written by code.
- Nothing new to set up. If the live voice fails, the call goes on the way it does now.

## How it works

1. The start of the call stays as it is: Twilio says the opening and Relay asks about notes.
2. After a yes, `call-turn` tells Twilio to connect the call's sound to a small new program, the **sound bridge**.
   While Twilio still says the opening, `call-turn` already tells the bridge to connect to Google, so the first answer comes sooner. No sound is sent yet.
3. The bridge asks our server for a Google key for this one call. The server checks the call's secret first, the same way it checks Twilio now.
4. The bridge passes sound both ways between Twilio and Google. Google [accepts phone-quality sound](https://ai.google.dev/gemini-api/docs/live-api/best-practices), so the bridge changes only the format on the way in, and the format and quality on the way back.
5. When someone interrupts, the bridge tells Twilio to drop the sound that hasn't played yet.
6. The words are saved as in spec 009. An objection to notes erases what the person said and ends the call.
7. If a call is still going after about 9 minutes, Relay finishes politely, because Twilio ends every call at 10 minutes.
8. When the bridge closes, Twilio asks `call-turn` what to do next: hang up after a goodbye, or go on the older way after a problem.

## Where the bridge runs

It must stay connected for a whole call, up to 10 minutes. A Supabase function stops after 150 seconds on the free plan and 400 seconds on the paid one ([limits](https://supabase.com/docs/guides/functions/limits)), so it can't run there.

A Cloudflare Durable Object can stay connected, and there is a free plan ([prices](https://developers.cloudflare.com/durable-objects/platform/pricing/)). By our estimate that covers about 200 three-minute calls a day. After that it's from $5 a month. The bridge holds no passwords or lasting keys, only the key for the call it is on.

## Changes

- Database: none.
- Code: `bridge/` (new), `call-live` (new: the key and the words, only for the bridge), `_shared/phone-turn.ts` (new: the next step of a call), `_shared/bridge.ts` (new), `call-turn` and `_shared/talking.ts`, which shares code with the phone app.
- Website calls now also hang up on voicemail and return the credit, and say the opening again to a phone that asks who is calling. This works without the live voice too.
- Services and keys: a free Cloudflare account, which the owner makes. The secret `LIVE_BRIDGE_URL` turns the live voice on. Without it, calls work as they do now.
- It works only for `REAL_CALLER_EMAILS` while it's tested. Calls to people outside the tests need a paid Gemini key.

## What a three-minute call costs

| | Cost |
|---|---|
| Twilio line, $0.014 a minute | 4.2 cents |
| Twilio sound connection, $0.0044 a minute | 1.3 cents |
| Google live voice, at most | 7 cents |
| Total | about 12.5 cents |

From [Twilio's](https://www.twilio.com/en-us/voice/pricing/us) and [Google's](https://ai.google.dev/gemini-api/docs/pricing) prices on December 23, 2026. A number is $1.15 a month more.

## Others who did this

- [realtime-voice-agents](https://github.com/yakovsinwani/realtime-voice-agents) and [twilio-voice-agent](https://github.com/qingleiw/twilio-voice-agent) connect Twilio's sound to Gemini. Both are MIT, so we may reuse parts and must name them.
- [ai-call-agent](https://github.com/premkumar2306/ai-call-agent/pull/1) moved Twilio's sound to a Cloudflare Durable Object and tested it with a real call. Twilio drops what comes after `?` in the bridge's address, so the call's secret goes in a `<Parameter>`.

## It needs a paid Twilio account

Twilio's free trial [blocks `<Stream>`](https://www.twilio.com/docs/usage/trials/try-out-voice), the sound connection. The other person would hear "The Stream verb is not available on trial accounts", and then the call would go on the older way. So set `LIVE_BRIDGE_URL` only after upgrading Twilio. The trial also ends a call after 10 steps.

## Not known yet

- Whether voicemail is recognized often enough. Relay speaks first, so a machine may record the start of the opening. Twilio can also [detect machines](https://www.twilio.com/docs/voice/answering-machine-detection), but it takes about 4 seconds on average and costs extra for each call.
- How fast Relay answers this way, and how the voice sounds through Twilio.
- Whether Twilio's opening voice and Google's live voice sound like the same person.

## How to check it

- With a pretend Twilio and a pretend Google: sound goes both ways, an interruption stops Relay, a lost connection goes back to the older way, and the call ends after a goodbye or 10 minutes.
- No sound reaches Google before a needed yes.
- A wrong or used call secret gets no key.
- Then one real call to a number that is verified in Twilio, with a person who agreed.

## After this

1. Show the user's own number after they confirm it with a code. An older branch, `connect-number`, has a first version.
2. Real payments, limits against abuse, and a "don't call me again" list.
3. Upgrade Twilio, so Relay can call people who aren't verified there.
