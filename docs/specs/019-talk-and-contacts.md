# 019: Talk to Relay, and call people from your contacts

**Status:** built. Not tried on a real phone yet.

## Goal

People can say "Call Mom and tell her I'm running late" instead of typing, and Relay knows who Mom is.

## What the user sees

**Talking, on the website and in both apps**

- A microphone button next to **Send**. Press it once and talk. The words appear while you speak.
- After a short silence the message sends itself. Relay answers out loud, in the voice you chose.
- When Relay asks something, it listens again, so a whole plan can be made by talking. **Stop** ends it at any time.
- People who type hear nothing. It stays as it is now.

**Contacts, in the apps only**

- On the first new chat, a card explains why the app wants your contacts, and then the phone asks. After **Not now**, it asks again only when you name a person to call, or in **Settings**. (Changed on 2026-12-23: at first it waited for a name, and people didn't notice the feature.)
- "Tell Maya I can't come" also finds Maya, at the start of a chat. Because it could be a business too, the app is only sure when the whole name fits, and otherwise asks.
- "Call Mom" finds Mom on the phone and fills in the number. With two Moms or two numbers, you choose.
- If you say no, everything else works. You can pick one person from the phone's own list, or type the number.

**Starting the call**

- Relay reads the plan out loud and shows it. One press on **Call Mom now** starts the call.
- Saying "call" never dials by itself. A misheard name would ring the wrong person, and the first call to a cell phone needs your word that the person agreed to an AI call.

## Changes

- Database: none.
- Server: none. The number arrives in the message, like a number that someone types.
- Code: one place for listening (`lib/speech.ts`), with the browser's own on the website and the phone's own in the apps. A new file for contacts (`lib/contacts.ts`), used only in the apps. The chat gets the button and reads answers aloud.
- Services and keys: none, and no cost. Two free add-ons (MIT) for the apps: `@capacitor-community/speech-recognition` to listen and `@capacitor-community/text-to-speech` to speak, because Android's pages have no voice of their own.
- The contacts lookup is Relay's own (`RelayContacts` in `phone/`). The free add-on for it also asks to change contacts, and is made for an older Capacitor.

## Privacy

- The contact list never leaves the phone. Relay's server, Google's AI and Twilio get only the name and number of the person you ask for.
- Speech becomes text through the browser or the phone, which may send the sound to its maker. Relay doesn't keep the sound. `/privacy`, the consent screen and the stores' forms must say so.

## Store rules

- **Google:** an app for Android 17 may read contacts only if its own picker isn't enough, and must explain why in a form. "Personal assistants" is one of the kinds in that form. Google decides, so the picker stays as the other way.
- **Apple:** the app must say why it asks, and it must work with only some contacts allowed. Each call is started by the user, one person at a time.

## Limits

- Firefox can't turn speech into text by default, so the button is hidden there.
- The website can't read contacts. No computer browser or iPhone browser offers it.
- It isn't "Hey Siri": Relay listens only after the button is pressed, with the app open. A shortcut that opens Relay already listening could come later.

## How to check it

- Talking: words appear, a silence sends them, the answer is spoken, a question listens again, Stop works, and typing stays silent.
- Contacts: one match, several matches, several numbers, no match, only some contacts allowed, and permission refused.
- No request ever holds a contact that wasn't asked for.
- No call starts without a press.
- Both apps still build on GitHub. The microphone and contacts need a try on a real phone.
