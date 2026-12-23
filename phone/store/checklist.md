# Putting Relay in the stores

Checked against both stores' rules on December 23, 2026. Read them again before you upload, because they change.

## What it costs and takes

| | Google Play | App Store |
|---|---|---|
| Account | $25, once | $99 a year |
| Computer | This one | A Mac with Xcode 27, borrowed or rented |
| Before it's public | A new personal account needs [12 testers for 14 days](https://support.google.com/googleplay/android-developer/answer/14151465) | TestFlight is optional |
| Review | A person or program checks every version | A person checks every version |

Start with Google Play. Most of it is ready, and the 14 days can run while you finish the rest.

## Before you send it

- [ ] Real calls work for everyone: Twilio is upgraded and `REAL_CALLS_PER_DAY` is set. A reviewer will try the app.
- [ ] The website with the pages `/privacy`, `/terms` and `/delete-account` is online. Both stores ask for these addresses.
- [ ] `NEXT_PUBLIC_SUPPORT_EMAIL` is set. The stores show a support address to everyone, so make one for Relay.
- [ ] A test Google account for the reviewers, with minutes. Put its name and password in the store's own form, never in this repository.
- [ ] Gemini has billing turned on. Then Google doesn't use people's words, and you can take that sentence off `/privacy` and out of `components/Consent.tsx`.
- [ ] A lawyer has read the privacy page and the terms.
- [ ] The name is free. "Relay" is a common word, so plan on "Relay: AI Phone Calls".

## Paying in the apps

The first version sells nothing. It shows no prices and doesn't say where to buy minutes.

- [Google](https://support.google.com/googleplay/android-developer/answer/9858738) and [Apple](https://developer.apple.com/app-store/review/guidelines/#payments) want things used in an app to be paid through them. They take a part of each payment.
- Apple's rule 3.1.3(b) lets people use minutes they bought on the website only if the app sells them too. Payments on the website are a test now, so nobody has bought any. **Before real payments start, add in-app purchases, or ask Apple first.**
- An app that made calls with prepaid credits [was refused](https://developer.apple.com/forums/thread/835487) for selling them another way, according to its maker.

## Where a review could go wrong

- **"Just a website" (Apple 4.2).** The app has its own bar, reminders, sharing and calendar. It may still not be enough. Reminders when a call ends, and choosing a person from the phone's contacts, would help.
- **Signing in (Apple 4.8).** With Google's sign-in, Apple wants one like its own as well. The button is ready and off until your Apple account exists.
- **AI (Google).** People must be able to [report what the AI says](https://support.google.com/googleplay/android-developer/answer/14094294) without leaving the app. Every chat and call has **Report a problem**. Read the reports in Supabase.
- **Sharing with an AI company (Apple 5.1.2).** The app asks before anything goes to Google.
- **Unwanted calls.** Say in the notes for the reviewer: every call says it's an AI, sales calls are refused, people can ask never to be called again, and each user has a daily limit.

## Contacts

- **Google** checks every app for Android 17 that can read contacts, with [a form](https://support.google.com/googleplay/android-developer/answer/16935362). It must be sent before January 27, 2027, or with the first upload after that. Choose **Personal assistants**. Why the phone's own list isn't enough: people say "Call Mom" out loud, and the app has to find Mom without their hands or eyes on a list.
- If Google says no, take `READ_CONTACTS` out of `AndroidManifest.xml` and the name lookup out of `components/ChatBox.tsx`. The button that opens the phone's own list still works, because it needs no permission.
- **Apple** wants the app to work when only some contacts are shared, or none. It does. Say in the notes for the reviewer that Relay calls one person at a time, only after the user presses a button.

## Answers for the forms

**What the app collects (Google "Data safety", Apple "App privacy").** All of it belongs to the account, is sent encrypted, can be deleted, and is used only to make the app work. None is used for ads or to follow people.

| Data | Why |
|---|---|
| Name, email address, user ID | The account |
| Phone numbers that the user types or picks from the contacts | To make the calls |
| Contacts | The app reads them on the phone only, one name at a time. The name and number of the person the user asks for are sent |
| Messages, call plans, transcripts, summaries | To plan calls and show what happened |
| Voice | When the user talks to Relay, the phone's own system turns it into text, and Relay gets the text. In a practice call with the live voice, the sound goes to Google. Relay stores no sound |
| Purchases | Only if you add in-app purchases |
| Problem reports | Support |

Google counts Gemini, Twilio and Supabase as companies that work for you. Say that data is shared with Google while the free Gemini version is used, because Google may use it for itself.

**Age:** 18 and older. **Kind of app:** Productivity. **Ads:** none. **Encryption (Apple):** only the usual kind, already answered in `Info.plist`.
