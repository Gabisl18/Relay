# 028: Sign in without leaving the app

**Status:** built. On a real Pixel, signing in through the browser returns to the app and lasts after a restart. Google's own panel still needs the Android client ID.

## Goal

The app should feel like an app, not like a link to the website. Today both sign-in buttons open Google's page in a browser. If Supabase doesn't know the app's return address, the user ends up on the website, and the app stays signed out.

## What the user sees

- **A short first screen.** The logo, "Relay makes the calls you don't want to make", one button and links to the terms and the privacy page. The long page from the website is no longer in the app.
- **Google's own panel.** "Continue with Google" slides up the accounts that are on the phone. One tap signs in. No browser and no web address.
- **It stays signed in.** Opening the app again goes straight to the chat. While the app checks, it shows the logo, so the first screen doesn't flash by.
- Closing Google's panel leaves the user on the first screen, without an error.
- After signing out, the panel asks again which account to use.

The website doesn't change.

## How it works

- The [Google Sign-In plugin from Capawesome](https://capawesome.io/docs/plugins/google-sign-in/) (free, MIT) opens the panel through Android's Credential Manager.
- Google gives the app a signed note that says who the user is. The app passes it to Supabase with `signInWithIdToken`, and Supabase checks Google's signature. It's the same account as on the website, with the same chats and minutes.
- Each sign-in uses a new random number (a nonce). Google gets only its hash and Supabase gets the number itself, so an old note can't be used again. "Skip nonce check" in Supabase stays off.
- If a phone can't show the panel, for example because it has no Google services, the app uses the browser as it does today.
- `lib/google-sign-in.ts` opens the panel and `components/Welcome.tsx` is the first screen. No database change and no new secret: client IDs are public.

## What the owner sets up

1. In Google Cloud, a client ID of the type **Android**, with the package name `com.relaycalls.app` and the fingerprint (SHA-1) of the key that signs the app. Google shows the panel only to an app that matches.
2. In Supabase, under the Google provider, the new client ID after the one that is there, with a comma between them. The website's must stay first.
3. In Supabase, the redirect URL `com.relaycalls.app://signed-in`, for phones that still use the browser.
4. Before Google Play: a second Android client ID, with the fingerprint that Google Play shows for its own signing key.

## Limits

- **Android first.** The iPhone app keeps using the browser. Google's iPhone kit needs its own client ID, and nobody can try it before there is a paid Apple account.
- The app still has to be installed from the computer until it is in Google Play.

## How to check it

- Unit tests: Google gets the hash and Supabase the number, closing the panel isn't an error, and a phone without the panel gets the browser.
- `npm run test:phone`: the first screen is short, shows no prices, and is skipped when signed in, also after a restart.
- On a real phone: sign in, close the app fully, open it again, sign out, and choose another account.
