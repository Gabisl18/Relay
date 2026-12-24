# Releases

Newest first. Each release is a Git tag.

## v1.1-finalProjectSubmission (December 23, 2026)

This is the version we submit. It matches the live website and the demo video.

- Call any number from your own phone, through a computer connected to it. This is new and still being tested.
- One-click calls from Relay to any US number, with daily limits and a more natural voice. During Twilio's free trial, only numbers verified in Twilio can be called.
- Your own Relay number for $5 a month, in Stripe's test mode. It stays closed until real payments start.
- Relay notices a phone number with a missing digit and asks for the full one.
- Relay can look up a business's phone number on Google, and you choose the right one. It stays off until the Google key is set.
- Being tested: an Android app, in `android/`, that calls through your own SIM and talks with Relay's AI. The call button on the website starts it. People can talk over Relay, also during most of the opening, and it stops to listen. You can choose its voice, and a sound check helps when people can't hear it.
- Schedule a call for a day and time in the next 30 days. A Relay number or your own phone makes it.
- Being tested, and off by default: a live voice in the phone app that hears how people talk and answers by itself.
- Choose Relay's voice from 12 human-sounding ones, on the website and in the phone app. The voice is made on your own device.
- When a call books something, add it to your calendar with one press.
- Relay never again calls a number whose owner asked it to stop.
- Website calls recognize voicemail, hang up and return the credit.
- Being tested, for approved accounts: try the live voice in a practice call, on your computer.
- Built, but turned off until Twilio is upgraded: the live voice on website calls. It hears how people talk and stops when they interrupt.
- Talk to Relay instead of typing. It answers out loud, asks what it needs, and reads you the plan. A call still starts only with a press.
- In the apps, say "Call Mom" or "Tell Maya I can't come", and Relay finds the number in your phone's contacts. The app asks for them after you sign in. The list stays on the phone.
- In the Android app, sign in with Google's own panel, without a browser. The app starts with one short screen, and opens your chats right away when you're signed in.
- Prepared, not in a store yet: apps for the App Store and Google Play, with reminders and sharing. They call through Relay, like the website.
- Share a finished call's result from the website, where the browser can.
- Settings, a privacy page and terms. People agree before their words go to an AI, can report what Relay said, and can delete their account.
- When Google's AI is slow during a call, a second model answers instead.
- Call again with one press after a call that failed, a practice call or a real one.
- A notice on your computer when a call ends.
- Calls can go on for 40 turns instead of 9 once Twilio is upgraded, with no setting to change.
- Put Relay on your phone's home screen, and see a picture when someone shares its link.
- A new look, part 1: a green menu with your past chats and Relay's voice, a first page that fits on one screen, and a message box with the microphone and Send inside. Computers and phones each have their own layout.
- A new look, part 2: the call plan is shorter, with one main button, and on a wide screen it's next to the chat. The list of calls stays next to the call you open.
- A new look, part 3: a talking screen with a large wave and the words as they are heard, and a home page where visitors can type first and sign in after.
- A menu for every chat, with three dots or a right-click: rename, pin, download the chat or a summary, and delete.
- Being tested, for approved accounts: Relay calls in a copy of your own voice, and says so. It stays off until the ElevenLabs key is set.
- In the dark look, New chat and the logo in the menu are dark instead of white.
- Choose light or dark colors in Settings, or let Relay follow your device.
- Relay talks in shorter sentences on calls, one thought at a time.
- Relay reacts to what people say before it goes on, also while it waits for a yes to written notes.
- The website no longer forgets the phone app when the app doesn't open once. Before, the next calls went through Twilio.
- Relay answers faster on real calls. When the AI is slow, it asks a second time and uses the first answer.
- Minutes instead of credits. Real calls use whole minutes, and practice calls are free, up to 10 a day.
- Being tested, in Stripe's test mode: Relay Plus, 100 minutes a month for $9.99, with one button to cancel.
- A call is finished and summarized even when you close its page.
- In the light look, the message box has the menu's green.
- **Your own voice** is shown to everyone, and says what is missing before it opens.
- When a phone asks who is calling, or someone asks Relay to hold, Relay waits for the person instead of hanging up.
- At the start of a call, Relay asks again sooner when it missed someone's words, answers a hello, and keeps its first answers short.
- A yes to written notes counts as soon as Relay starts asking, Relay notices sooner that someone is done talking, and it answers from next to its database.
- Relay gets through a company's phone menu: it presses the key that fits, waits on hold for up to 5 minutes, and tells the person who answers that it's an AI.
- A call that Twilio refuses no longer counts toward the daily limits.
- A clear message when Twilio's free trial can't call a number, because it isn't verified.

## v1.0-finalProjectSubmission (December 22, 2026)

- Sign in with Google.
- Tell Relay about a call in a chat. It works out the kind of call and asks for what it needs to finish without you. Check the plan, then run a practice call or an approved real call.
- See what's allowed on each call, based on its purpose and likely state. Relay asks before taking notes where the law may need it.
- Summary, transcript and PDF report for each call.
- Listen to a finished call, read aloud in a natural voice.
- Answer a practice call yourself and talk with Relay out loud, in a natural voice. You can interrupt it.
- Buy call credits with Stripe, in test mode.
- A fuller home page and new chat page that explain how Relay works, what it costs and how you stay in control.
