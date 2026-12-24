# 017: Apps for the App Store and Google Play

**Status:** built and tried on a pretend Android phone. Not in a store.

## Goal

People can get Relay from the App Store and Google Play. Calls go through Relay's server and Twilio, as on the website, so the phone needs no special setup. This isn't the test app in `android/`, which calls through the phone's own SIM.

## What the user sees

- The same Relay, with a bar at the bottom: Chat, Calls, Credits, Settings. (Since [spec 021](021-chat-first-look.md) the menu slides in from the left instead.)
- Signing in opens the phone's browser and comes back to the app. (On Android it now happens inside the app: [spec 028](028-sign-in-inside-the-app.md).)
- After scheduling a call, the phone reminds them five minutes after its time to see how it went.
- A finished call can be shared with any app, and its appointment goes to the phone's calendar.
- No prices and nothing to buy. The stores ask for a part of anything sold in an app, and that needs its own work.

## How it works

- [Capacitor](https://capacitorjs.com) puts the website's pages inside a real app. There is one set of pages for the website and both apps, so a fix reaches all three.
- `npm run build:phone` builds the pages as files, with `NEXT_PUBLIC_STORE_APP=1`. `lib/store-app.ts` holds what differs.
- The app's pages exist before any call does. So a call's address is `/calls/open?id=...` there, not `/calls/...`.
- The phone gives every address the first page's file. After a reload, `START_SCRIPT` starts at the first page, which then opens the wanted one.
- Google refuses to sign people in inside an app's own pages. The app opens the browser, which returns to `com.relaycalls.app://signed-in` with a code. The code only works together with a secret that stayed in the app.
- Nothing is copied into a phone's backup. Signing in brings everything back.

## Choices

- **Capacitor, not two separate apps.** Two apps in two more languages would mean making every change three times.
- **The first version sells nothing.** See `phone/store/checklist.md` for the rules.
- **Sign in with Apple is ready but off.** It needs the paid Apple account.

## Not done

- The accounts, the upload key and the store forms. Only the owner can do those. The steps are in `phone/README.md`.
- Nobody has signed in for real in the app. Supabase must allow the return address first.
- It hasn't run on a real iPhone.
- A message when a call ends. That needs Google's and Apple's push services.
- Buying credits in the apps.

## How to check it

- `npm run test:phone` opens the app's pages in a phone-sized browser. It checks the lists, the way back, a reload, that nothing is for sale, and both color choices.
- GitHub builds both apps after a change (`.github/workflows/phone.yml`) and opens the iPhone one on a pretend phone.
- On a pretend Android phone: signing in opened the browser and came back, and the back button, the reminder, sharing and the calendar worked, with made-up data.
