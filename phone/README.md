# Relay for the App Store and Google Play

The apps hold the website's own pages, plus the parts of a phone that a website can't use well: reminders, the share sheet, contacts, and Google's own panel for signing in. [Capacitor](https://capacitorjs.com) (open source) connects the two. All calls are made by Relay's server through Twilio, never by the phone.

This is not the test app in `android/`, which calls through the phone's own SIM. That one can't go in a store.

| Folder | Holds |
|---|---|
| `android/` | The Android project |
| `ios/` | The iPhone project. Only a Mac can build it |
| `store/` | Icons, pictures and the words for the store pages |

What differs from the website is in `lib/store-app.ts`, `lib/contacts.ts`, `lib/google-sign-in.ts`, `components/Welcome.tsx` and wherever `IN_APP` is used.

## Build and test

From the main folder, with `.env.local` filled in:

```bash
npm run test:phone     # the app's pages, in a phone-sized browser
npm run build:phone    # makes the pages and copies them into the projects
```

Then open `phone/android` in Android Studio and press Run. On a Mac, open `phone/ios/App/App.xcodeproj` in Xcode 27 or newer.

After a change to the website, run `npm run build:phone` again. The apps don't update by themselves: people get a change when you send a new version to the stores. Raise `versionCode` and `versionName` in `android/app/build.gradle`, or the version and build in Xcode, each time.

`PICTURES=1 npm run test:phone` makes the store pictures and icons again.

## Sign in inside the Android app

Google shows its panel only to an app it knows. Without these steps the app signs people in through the browser.

1. Find the fingerprint (SHA-1) of the key that signs the app. For an app from Android Studio, run this in `phone/android` and look for `SHA1` under `debug`:

   ```bash
   ./gradlew :app:signingReport
   ```

2. In Google Cloud, in the project that has the website's client ID, open **Google Auth Platform**, **Clients** and create a client of the type **Android**. The package name is `com.relaycalls.app`. Each computer that builds the app has its own fingerprint, so each needs its own client.
3. In Supabase, open **Authentication**, **Sign In / Providers**, **Google**. Under **Client IDs**, add the new ID after the website's, with a comma between them. The website's stays first, and **Skip nonce checks** stays off.
4. Put the **website's** client ID in `.env.local` as `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, and build the app again.

## Before the first upload

1. **Choose the final app ID.** It is `com.relaycalls.app` now and can never change after the first upload. It is in `capacitor.config.ts`, `lib/store-app.ts`, `phone/android/app/build.gradle`, `AndroidManifest.xml`, `MainActivity.java`, `RelayContacts.java` and its folder, `Info.plist` and the Xcode project.
2. **Let Supabase return to the app after signing in.** In Supabase, open **Authentication**, **URL Configuration**, and add the redirect URL `com.relaycalls.app://signed-in`. iPhones need it, and so do Android phones that can't show Google's panel.
   Google Play signs the app with a key of its own. After the first upload, make one more Android client with the SHA-1 that Google Play shows under **App signing**.
3. **Make the Android upload key.** Run this in `phone/android`. It asks for a password: choose one and keep it in a password manager.

   ```bash
   keytool -genkeypair -v -keystore upload-key.jks -alias upload -keyalg RSA -keysize 4096 -validity 10000
   ```

   Then make the file `phone/android/upload-key.properties` with four lines: `storeFile=upload-key.jks`, `storePassword=`, `keyAlias=upload` and `keyPassword=`. Git ignores both files. Keep a copy of them somewhere safe.
4. **Make the file for Google Play:** run `gradlew bundleRelease` in `phone/android`. It is in `app/build/outputs/bundle/release`.
5. **For Apple:** turn on Apple's sign-in in Supabase, and build the pages with `NEXT_PUBLIC_APPLE_SIGN_IN=1`. Apple asks for it because the app has Google's.

The steps in the stores themselves are in [store/checklist.md](store/checklist.md).
