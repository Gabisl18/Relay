# Developer guide

## Architecture

```text
Browser (Next.js pages, from Vercel)
  |-- reads own rows, signs in ----------> Supabase (database, sign-in, storage)
  |-- asks for anything that matters ----> Supabase Edge Functions
                                             |-- chat, plans, summaries ------> Gemini
                                             |-- business phone numbers ------> Google Places
                                             |-- real calls ------------------> Twilio
                                             |-- checkout page ---------------> Stripe
Stripe -- "paid" or "subscription ended" -> stripe-webhook function ----> Twilio (gets or gives back a number)
Twilio -- "they said this" --------------> call-turn function
```

The browser has only the publishable key. Row Level Security (RLS) decides what that key can read. Secret keys exist only in the Edge Functions.

## What happens in a call

1. **Chat.** `chat` checks the message, counts it toward the daily limit, and sends the AI the last 30 messages with the results of any calls. The AI returns a reply, the kind of call, the details it has, up to three suggested answers, and whether it knows enough. The details are saved in `chats.brief`, which the page shows. If the AI wants to plan after the first message without a backup or limits, code asks for them first.
2. **Plan.** When it does, `chat` asks the AI for a reason, instructions and a purpose from a fixed list, and saves a call with status `planned`. A phone number is kept only if the user typed it, so the AI can't make one up. Code also checks it (`phoneIn`), and asks again if a digit is missing. Code, not AI, adds the opening sentence, the user's goal, backup and limits, and the safety rules. The AI names the purpose in both steps, and the one with the stricter rules counts.
3. **Confirm.** The user reads the plan and chooses a practice or real call.
4. **Call.** `place-call` checks permission, then the database checks that the user has a minute left and sets the status to `calling` in a single step. Practice calls and calls from the user's own phone have a daily limit instead.
   - Practice: the AI writes both sides, and the function finishes the call.
   - Practice with the user: `talk` runs instead of `place-call`. The browser turns speech into text and reads Relay's words aloud. `talk` saves each turn and asks the AI for the next words, the same way as a real call. Approved accounts can try the live voice here: the browser then connects to Google itself (`lib/live-call.ts`). See [spec 014](specs/014-live-voice-in-practice.md).
   - Real, from the user's phone: `talk` again, after `realCallNumber` checks the purpose and the person's yes. The page opens a `tel:` link, the user's phone makes the call, and the browser listens and speaks through the computer. These calls have the mode `real` and no `phone_call_id`.
   - Real, from the Relay Phone app: `talk` starts the call the same way and returns a key for this one call. The page opens the app with it. The app calls through the SIM, turns speech into text on the phone, and asks `phone-call` for Relay's next words. The page reads the transcript every 3 seconds.
   - With the live voice (a test): `phone-call` makes a key that opens one conversation with `gemini-live-1`, with Relay's instructions locked in. The app connects to Google directly, and sends sound only after the other person agreed to notes. `LiveTalk.kt` decides when the call ends, and sends both sides' words to `phone-call`, which saves them. See [spec 009](specs/009-live-voice.md).
   - Scheduled: `schedule-call` saves the time. For Relay's number, the database's timer asks `run-scheduled` every minute that a call is due. For the user's phone, the app's alarm asks `phone-call` to start it. See [spec 010](specs/010-scheduled-calls.md).
   - Real, from Relay's number: Twilio dials and asks `call-turn` what to say. Each time the other person talks, Twilio turns it into text and sends it to `call-turn`, which saves it, asks the AI for the next words and sends them back to be read aloud. The page calls `check-call` every 5 seconds until Twilio says the call ended.
   - When a company's phone menu answers: `menu.ts` collects the options, the AI suggests one, and code checks that the menu offered it and that it can't pay, buy, cancel or agree. Twilio presses the key. The options travel locked in the address for the next step and are never saved. See [spec 027](specs/027-phone-menus.md).
   - With the live voice on a website call (a test): after a yes, `call-turn` tells Twilio to send the call's sound to the bridge in `bridge/`. The bridge gets a key for one conversation from `call-live`, passes the sound to Google and back, and saves the words through `call-live`. When it's done, Twilio asks `call-turn` again, which hangs up or goes on the older way. See [spec 011](specs/011-live-voice-on-website-calls.md).
   - From the user's own Relay number: the same as above, but `place-call` tells Twilio to show the number in `relay_numbers`.
   - All live calls: `takeTurn` handles each exchange. Where `rulesFor` says to ask first, it saves `(not saved)` in place of the other person's words until they agree to notes. The AI judges whether they agreed, and code decides what to keep. When an answer is unclear, such as "Who is this?", Relay reacts to it and asks again. The reaction isn't saved either, because it can show what they said. After three unclear answers, or any no, it says goodbye and erases what they said.
5. **Finish.** `endCall` marks the call failed if nobody talked or agreed to notes. Otherwise `finishCall` asks the AI for a summary, builds the PDF, stores it, and sets the status to `completed`. In the same step the database takes the minutes that Twilio reports. If no page is open, `run-scheduled` does this after 11 minutes.
6. **If anything fails,** `fail_call` sets the status to `failed`. It uses no minutes.

## Code map

| Folder | Holds |
|---|---|
| `app/` | The pages: home, `dashboard` (a new chat), `chats/[id]`, `calls`, `calls/[id]`, `voice`, `plan`, `help`, `settings`, `delete-account`, `privacy`, `terms` |
| `components/` | Shared parts. `Shell` is the frame around every page: the green `Menu` for people who signed in, and the `Header` and footer for visitors. `ChatBox` is the chat, `CallView` is a call in the chat or on its own page, `CallList` is the list of calls, `TalkingScreen` covers the page while the user talks with Relay, `NumberChoices` is the businesses Google found, on the plan, `TalkCall` is a call that the browser listens to and speaks on, `Transcript` shows what was said and reads it aloud, `HowItWorks` is the three steps, `CallGuide` is the explanations under a new chat, `RelayNumber` is the monthly number, `VoiceChoice` is the list of voices, `Consent` asks for a yes before the AI is used, `ReportProblem` sends a report, `Main` sets the page width and shows the footer, and `AccountProvider` signs people in and knows their minutes |
| `lib/` | The Supabase connection, the types, `speech.ts`, which plays voices and listens, `use-talking.ts`, which takes turns with the user in the chat, `contacts.ts`, which finds a person in the phone's contacts, `google-sign-in.ts`, which opens Google's panel in the Android app, `human-voice.ts`, which makes the voice the user chose, `interrupt.ts`, which notices when someone talks over Relay, `live-call.ts`, the live voice in practice calls, `calendar.ts`, which makes the calendar file, `theme.ts`, which keeps the choice of light or dark, `store-app.ts`, what differs in the store apps, and `page-id.ts`, which call or chat a page shows |
| `supabase/migrations/` | Tables, security rules and database functions, in order |
| `supabase/functions/` | One folder per Edge Function |
| `supabase/functions/_shared/` | `rules.ts` safety rules, `calling-rules.ts` what is allowed by purpose and state, `area-codes.ts` area codes by state, `ai.ts` AI requests, `report.ts` the PDF, `places.ts` the Google business search, `talking.ts` turns on calls without Twilio, `voice.ts` natural voices, `voices.ts` the voices to choose from, `live.ts` the live voice, `schedule.ts` when a scheduled call may start, `twilio-call.ts` the checks and the start of calls through Twilio, `twilio.ts` phone calls and numbers, `phone-turn.ts` the next step of a call through Twilio, `menu.ts` phone menus and which keys Relay may press, `bridge.ts` the connection to the sound bridge, `greeting.ts` the words of voicemail, call screening and "don't call again", `blocked.ts` numbers Relay may not call, `payments.ts` Stripe, `server.ts` sign-in check and database |
| `bridge/` | The sound bridge, a small Cloudflare program with its own packages and tests. `live-talk.ts` has the same rules as `LiveTalk.kt` in the app, so change both |
| `tests/` | Automated tests |
| `phone/` | The apps for the App Store and Google Play. They hold the website's pages. See its README and [spec 017](specs/017-store-apps.md) |
| `android/` | A test app that calls through the phone's own SIM. See its README and [spec 005](specs/005-phone-app.md) |

## Edge Functions

| Function | What it does | Who may call it |
|---|---|---|
| `chat` | Answers a message and makes a plan when it can | A signed-in user, 200 messages a day |
| `choose-number` | Puts the business the user chose from Google's matches into the plan. The browser sends only which match | Its owner, while the call is planned |
| `repeat-call` | Makes a new plan from a call that ended. It calls nobody | Its owner. Counts toward the 200 messages a day |
| `place-call` | Runs a planned call | Its owner. Real calls need a Google account and stay inside the daily limits, or need an approved email and number while `REAL_CALLS_PER_DAY` isn't set |
| `schedule-call` | Sets or cancels the time of a planned call, after the same checks as a call now | Its owner |
| `run-scheduled` | Starts the scheduled calls that are due from Relay's number, and closes calls that ended while nobody had their page open | Anyone, normally the database's timer. It takes no input, and each call starts once |
| `check-call` | Checks a call in progress | Its owner |
| `talk` | Starts, continues and ends a call where the browser listens and speaks: practice with the user, or a real call from the user's phone | Its owner |
| `speak` | Reads one line of a call aloud, up to 200 lines a day per user | Its owner |
| `call-turn` | Relay's next words in a real call | Twilio only, proved by a secret key in each call's address |
| `call-voice` | The sound of Relay's next words in the copy of the user's own voice | Twilio only. The words are locked into the address, and only our server can lock them |
| `call-live` | Makes the key for the live voice on a website call and saves its words | The sound bridge, proved by a secret key for that one call |
| `phone-call` | The plan, Relay's next words and the end of a call that the phone app makes. Starts the app's scheduled call at its time. Makes the key for the live voice and saves its words | The app, proved by a secret key for that one call |
| `create-checkout` | Opens Stripe Checkout | A signed-in user |
| `monthly-plan` | Opens Stripe Checkout for Relay Plus, stops it or keeps it | A signed-in user. Starting one needs an approved email |
| `rent-number` | Opens Stripe Checkout for a monthly Relay number, stops it or keeps it | A signed-in user. Starting one needs an approved email and `RELAY_NUMBERS_LIMIT` |
| `choose-voice` | Saves the user's choice of voice, if it's on our list | A signed-in user |
| `own-voice` | Gives the user a text to read, checks the recording, makes the copy at ElevenLabs, plays a sample and deletes it | A signed-in user, for their own voice. Making one needs an approved email and `ELEVENLABS_API_KEY` |
| `account` | Saves that the user agreed to how the AI is used, saves a report, up to 20 a day, and deletes the account | A signed-in user, for their own account |
| `stripe-webhook` | Adds paid minutes, once for each payment. Gets a paid number from Twilio, and gives it back when the subscription ends | Stripe only, proved by its signature |

## Database

| Table | One row is | The browser may |
|---|---|---|
| `profiles` | A user: name, minutes that don't expire, chosen voice and when they agreed to how the AI is used | Read its own |
| `calls` | A call: task, plan, phone number and where it came from (`number_source`: typed or lookup), Google's matches (`number_choices`), status, scheduled time (`scheduled_at`) and who makes it then (`scheduled_way`), result, what it booked (`event`), transcript | Read its own. Delete its own unless it is in progress |
| `plans` | A user's Relay Plus: minutes from this month and last month, and when the paid month ends | Read its own, without the Stripe ID |
| `blocked_numbers` | A number whose owner asked Relay not to call again | Nothing |
| `chats` | A conversation, its title, whether it's pinned and what Relay has understood | Read and delete its own, and change the title and the pin |
| `messages` | One message in a chat, with its call plan if it has one | Read its own |
| `payments` | A paid checkout or monthly invoice | Read its own |
| `ai_usage` | One user's messages, voice lines and free calls on one day | Nothing |
| `phone_call_log` | One call that Relay's phone account started, kept even if the call is deleted. A call that Twilio refuses is taken out again | Nothing |
| `relay_numbers` | A phone number that a user pays for monthly | Read its own, without the Stripe and Twilio IDs |
| `own_voices` | ElevenLabs' ID of a user's copied voice, the words to say in the next recording and today's tries. It must be empty before an account can be deleted | Nothing |
| `reports` | A problem that a user wrote to us about, with the call or chat | Nothing |
| `former_users` | A deleted account: a fingerprint of its email address and the minutes left | Nothing |
| `call_templates` | An example call | Read, when signed in |

`calls`, `chats`, `messages`, `payments` and `ai_usage` each have a `user_id` that points at `profiles`, and `profiles.user_id` points at Supabase's `auth.users`. Deleting a user deletes their rows, but `phone_call_log` keeps the numbers called without the user, so the limits still count. Deleting a chat deletes its messages but keeps its calls.

The browser can't insert or update anything. It could otherwise set its own minutes, or write a message that looks like it came from Relay.

PDF reports are in the private `call-reports` bucket as `USER_ID/CALL_ID.pdf`. A user can read and delete only files in their own folder. Downloads use a link that works for 60 seconds.

These database functions do a check and a change together, so two requests at once can't both succeed. Only Edge Functions can run them.

| Function | What it does |
|---|---|
| `claim_plan` | Counts a message, or refuses at the daily limit |
| `claim_voice` | Counts a line read aloud, or refuses at the daily limit |
| `claim_phone_call` | Counts a real call, or says which limit it would break |
| `claim_due_calls` | Takes the scheduled calls that Relay's number must make now, once each, and drops the ones that are more than 30 minutes late |
| `start_call` | Starts a call if the user has a minute left, or a free call left today |
| `fail_call` | Marks a call failed |
| `charge_minutes` | Runs by itself when a call is completed, and takes its minutes |
| `minutes_left` | Adds up the plan's minutes and the extra ones |
| `renew_plan` | Adds a paid month, once per invoice |
| `add_paid_minutes` | Adds extra minutes, once per payment |
| `delete_account` | Deletes a user and everything of theirs, but not during a call |

## Security

| Risk | What Relay does |
|---|---|
| Someone uses Relay to call strangers | Calls from the user's own phone may go to any number: they show the user's number, use their phone plan and need a click for each call. Relay refuses sales, survey and debt calls and says it's an AI, but it can't check that the user named the purpose honestly |
| Relay calls someone who asked it to stop | Code recognizes clear requests and puts the number on a list. No account can start a real call to it |
| Someone runs up the owner's phone bill | `claim_phone_call` limits calls for each user, each phone and the whole site in 24 hours. Only normal US numbers, and at most 10 minutes a call |
| The AI hides that it's an AI | Code writes the opening sentence and adds the rules to every call |
| A call breaks a recording or sales-call law | `calling-rules.ts` refuses real calls for sales, surveys and debt, and asks before notes where the law may need it. It looks only at the state of the number called, not the user's own state, and no lawyer has checked it |
| Instructions hidden in a task or said on the call | The fixed rules come last and say they win. The AI can only talk: it can't reach the database or pay. Prompt injection can't be ruled out completely |
| A user changes their minutes or the price | The browser has no write access, and the price is in `rules.ts` on the server |
| Someone gets numbers that cost the owner money | Only approved accounts can get one while payments are in test mode, `RELAY_NUMBERS_LIMIT` caps the whole site, and each user can have one |
| A fake payment message | The webhook checks Stripe's signature |
| Someone fakes what was said on a call | `call-turn` needs that call's secret key and works only while the call is going |
| The live voice's key is taken from the phone | It opens one conversation within 2 minutes, for at most 12 minutes, with Relay's own instructions. Our Gemini key never leaves the server |
| Someone connects to the sound bridge | It gives nothing without the secret of a call that is going on now, and each call can use it once. It holds no lasting keys |
| A scheduled call starts twice, or long after its time | The database gives out each due call once, and refuses calls that are more than 30 minutes late |
| Another website makes the user's phone dial | The app takes a call only with a key from Relay's server, and asks before it works for a new account |
| Someone makes new accounts for free calls | A deleted account that comes back gets its old minutes. Another Google account still gets 10 |
| High AI costs | 200 messages and 200 voice lines a day per user, and 10 free calls a day. `speak` takes a line number, not words, so nobody can use it to read other text |
| Card or Social Security numbers in a message | The server refuses them |

Before Relay has real users or real payments, a security professional should review it.

## Decisions

- **2026-12-23: the store apps hold the website's pages.** [Capacitor](https://github.com/ionic-team/capacitor) is open source and puts them in a real Android and iPhone app. Two separate apps would mean making every change three times. The other way, a shell that opens the live website, is the kind of app that Apple refuses. See [spec 017](specs/017-store-apps.md).
- **2026-12-23: new migrations start with 90.** File names sort as text, so 16 would run before 2, and this one changes a table from migration 8. Numbers from 90 to 99 run after 8 and before 9.
- **2026-12-23: the live voice on website calls needs a small program of its own.** Twilio sends a call's sound over one connection that stays open for the whole call. A Supabase function stops after 150 seconds on the free plan, so the bridge runs as a Cloudflare Durable Object, one for each call. We wrote it ourselves instead of using a voice framework, because Relay's rules about notes and goodbyes already exist and have tests. The ideas of asking Twilio when the sound has played, and dropping it on an interruption, are also in [realtime-voice-agents](https://github.com/yakovsinwani/realtime-voice-agents).
- **2026-12-23: scheduled calls use the database's own timer.** `pg_cron` is part of Supabase, so there is nothing new to run or pay for. For calls from the user's phone, the phone keeps the alarm, because a website can't wake it up. Android doesn't let an app open by itself while someone uses the phone, so it shows a notification then.
- **2026-12-23: test a live voice for calls.** With separate steps for hearing, thinking and speaking, the voice never hears how someone talks. `gemini-live-1` does all three at once, and our key already covers it. The app connects to Google directly, which saves a trip through our server. Code still says the opening, asks about notes and ends the call. [OkHttp](https://github.com/square/okhttp) makes the connection.
- **2026-12-23: human voices made on the user's device.** People said Relay sounded robotic. We chose [Phonon](https://github.com/gradium-ai/xn-ptts) because it is small, starts almost at once, has no key or cost per call, and its license allows a business to use it. On a Pixel 11 the first sound came after about 0.1 seconds. When the phone was busy it couldn't always keep up, so the app keeps a short buffer that grows, and the phone's own voice takes over after two sentences with gaps. The list of voices is in `_shared/voices.ts`. The app has a copy, and a test compares them. See [spec 008](specs/008-voices.md).
- **2026-12-23: ask a slow AI again.** Most AI answers on a call arrive quickly, but a few take seconds. After 1 second, or when an answer fails, `quickest` in `_shared/ai.ts` asks a second time and uses the first answer. The second try goes to another Google model, because on one call both tries to the same busy model took too long. This costs a few more AI requests. The phone app also asks for functions in the database's region, which saves time on every answer.
- **2026-12-23: phone numbers come from the user or from Google, never from the AI.** An AI asked for a number may make up one that looks real, and Relay would call a stranger. With no number, Relay searches Google Places and the user chooses the match; the AI only writes the search words. We chose Google Places because it has the most complete business numbers and uses the Google Cloud project we already have. OpenStreetMap is free, but often has no phone number.
- **2026-12-23: migration 10 sorts before 1.** The Supabase CLI orders migrations by file name as text, so no number after 9 sorts last. `10_number_lookup.sql` only adds columns, so its place doesn't matter, but `db push` on an existing project may need `--include-all` once. A later change could switch to timestamp names.
- **2026-12-22: a monthly price for a user's own Relay number.** Twilio charges us $1.15 a month for each number, so one payment can't cover it. We rent it from our own Twilio account, so the user doesn't need one. The number is rented after the payment, with a label made from the subscription. If anything stops halfway, the next try finds that number instead of renting another. If there's no number to give, the user gets the money back.
- **2026-12-22: limits instead of an approved list.** Approving every number by hand can't work for a real product. Payments are still in test mode, so minutes alone don't limit the cost, and the site has its own daily limit.
- **2026-12-22: Relay's own call is the main button, and takes one click.** We tried a call from a user's phone. The call went through, but Relay received none of the other person's words. It also needed two devices and several clicks. A call through a phone company needs neither, and it worked on the first real call. The user has already read the plan, so there is no second question. A call to a person still needs the box checked first.
- **2026-12-22: an Android app that replaces Twilio for the user's own phone.** Normal apps can't use a call's sound, so the app gets that permission from Shizuku. Speech and voice run on the phone, which is free. The AI and every rule stay on the server. Google Play doesn't allow this method, so a version for many people would still need a phone company.
- **2026-12-22: calls from the user's own phone, without Twilio.** A website can't make a phone dial by itself, but it can open a `tel:` link in an app that is connected to the phone, and then talk through the computer. We chose this because it needs nothing new to install. [agent-bluetooth](https://github.com/Hormold/agent-bluetooth) connects a phone directly over Bluetooth, but runs only on Mac and Linux. The server can't see whether the number dialed is the one it approved, because the phone makes the call.
- **2026-12-22: a natural voice on real calls.** The first real call worked, but Twilio's older Joanna voice sounded robotic. Calls now use a Google voice through Twilio, `Google.en-US-Chirp3-HD-Kore`, the same character as on the website. It [costs](https://www.twilio.com/en-us/voice/pricing/us) $0.013 per 100 characters instead of $0.0008, or about $0.13 for each 1,000 characters Relay says. Twilio calls these voices a public beta, so the `TWILIO_VOICE` secret can switch to another one without new code.
- **2026-12-22: the chat collects everything before the call, because the user won't be on it.** The questions for each kind of call are in `calling-rules.ts`. A state the user names can make the rules stricter, never looser, because the area code may be the correct one. A real call to a person the user knows needs a checked box saying that person agreed to a call from an AI. Relay can't check that it's true.
- **2026-12-22: state law can't unlock AI cold calls.** We considered allowing them, without saying it's an AI, in states with no disclosure law. The [federal consent rule](https://www.law.cornell.edu/cfr/text/47/64.1200) applies in every state, and the [FCC confirmed in 2024](https://docs.fcc.gov/public/attachments/FCC-24-17A1.txt) that it covers AI voices. The federal rule doesn't itself require saying the voice is an AI. Relay always says so because we chose to. The rule doesn't list ordinary business landlines, so ask a lawyer about those.
- **2026-12-22: open source tools we added.** [vad](https://github.com/ricky0123/vad) lets people interrupt Relay, axe-core checks accessibility and promptfoo tests the AI. Relay serves the speech detector's files itself, so no other site can change that code.
- **2026-12-22: open source tools we didn't add.** [Kokoro](https://github.com/hexgrad/kokoro)'s browser version contains eSpeak NG, whose GPL license could require us to share our code. [Pipecat](https://github.com/pipecat-ai/pipecat) and [Patter](https://github.com/PatterAI/Patter) are for live phone audio. Pipecat's Twilio connection uses `<Stream>`, which Twilio's free trial blocks, and needs an always-on server. We'll compare the two when we have a paid Twilio account.
- **2026-12-22: Gemini's natural voice on the website, instead of ElevenLabs.** It uses the key we already have, has a free tier, and is cheaper per call: about $0.03 for 100 seconds of speech at 2027 prices, against about $0.06 for ElevenLabs Flash. If it fails or takes over 9 seconds, the browser's own voice takes over. We ask Google not to store the request. The free tier allows about 10 voice lines a day for the whole site, and then the browser's voice is used. On the free tier, Google can also use content to improve its products, so a real launch needs the paid tier. Real phone calls use Twilio's voice.
- **2026-12-22: code decides what a call may do, and AI only names its purpose.** A rule in code can be tested, and the plan page and the server read the same file. Area codes come from the [North American Numbering Plan list](https://reports.nanpa.com/public/npa_report.csv). Sources disagree about consent in Michigan and Oregon, so Relay follows the stricter reading. An unknown state is treated as strict.
- **2026-12-22: Relay never hides that it's an AI, and doesn't make cold calls.** [Federal rules](https://www.law.cornell.edu/cfr/text/47/64.1200) generally require written consent before an artificial voice makes a sales call to a cell phone or home, and Relay has no way to check consent.
- **2026-12-22: the browser listens and speaks in practice.** It is free and needs no phone company. Speech recognition doesn't work in every browser, so typing always works too.
- **2026-12-22: Twilio's free trial instead of Vapi.** Vapi's free numbers can't make calls. Twilio's trial has 75 free minutes for up to 5 verified numbers, and includes speech recognition and a voice. Trial calls end after 10 steps, so Relay speaks at most 9 times, and the AI gets 3.5 seconds because Twilio waits only 5.
- **2026-12-22: a secret key in each call's address.** Trial accounts pass our replies through a Twilio step, so we don't rely on Twilio's signature. The key is made from the call's ID and a secret that only the server has.
- **2026-12-22: a chat instead of a form.** People describe calls in their own words and forget details, so Relay asks. The AI only prepares: starting a call always takes a button press, so a misread message can't dial anyone.
- **2026-12-22: practice calls.** Anyone can try the whole app without a phone account and without calling anybody. They are labeled as practice on the page and in the PDF.
- **2026-12-22: credits instead of a subscription.** A one-time purchase suits people who need a few calls. It also needs only one Stripe event. Only the optional Relay number is monthly.
- **2026-12-23: minutes and a monthly plan, instead of credits.** This replaces the decision above. Relay's costs follow the minutes, and people who call often don't want to keep buying credits. [Spec 024](specs/024-minutes-and-monthly-plan.md) has the numbers.
- **2026-12-22: Edge Functions instead of a Python server.** The first Relay was a Python program. Moving its rules to TypeScript keeps everything on Supabase and Vercel.
- **2026-12-22: Google Gemini, with OpenAI supported.** The team couldn't pay for OpenAI, so the live app uses `gemini-3.1-flash-lite`. If an `OPENAI_API_KEY` is set, the functions use OpenAI's `gpt-4o-mini` instead, with no code change.
- **2026-12-22: the app creates PDFs.** Users can send a report to family, and no user uploads need checking.

## How to test

```bash
npm test
npm run test:browser
npm run test:phone
npm run check:functions
```

`npm run test:browser` builds the app and opens it in Edge or Chrome with a pretend Supabase. It checks every page with [axe-core](https://github.com/dequelabs/axe-core), which finds many accessibility problems but not all. `npm run test:phone` does the same for the pages inside the store apps.

The sound bridge has its own tests. They run it on your computer with a pretend Twilio, Google and Relay server, in about 15 seconds:

```bash
cd bridge
npm install
npm run check
npm test
```

`npm run test:ai` uses [promptfoo](https://github.com/promptfoo/promptfoo) to try to trick Relay's AI in 19 ways, such as a hidden sales call or someone asking for a card number. It needs `GEMINI_API_KEY` in `supabase/functions/.env`, takes a few minutes and isn't run by GitHub. AI answers vary, so read a failure before changing a prompt.

`npm run test:live` checks that Google accepts the live voice's settings, and prints how fast it answers. It needs the same key and makes no call.

On Windows, run the tests from a folder path that starts with an upper-case `C:`. If the terminal opened the project as `c:\...`, Vitest loads itself twice and every test file fails with "failed to find the current suite".

`npm test` runs the real migrations in an in-memory Postgres and signs in as two made-up users to check the security rules. AI replies are faked, so tests need no keys. GitHub Actions runs these commands and the bridge's tests on every push to `main` and every pull request. When the pages or `phone/` change, it also builds both store apps.

The course's check for secret keys in the browser (`grep -rlE "sb_secret_|..." .next/static`) lists one file. That is Supabase's own library, which contains the text `sb_secret_` so it can recognize such keys. No key follows it.

Check these by hand on the live site: Google sign-in, a practice call, a test payment, the PDF, and a second account that can't see the first one's calls.

## How to change Relay

1. Make a branch.
2. Write a spec from the [template](specs/000-template.md).
3. Change the code. A database change is a new migration.
4. Run the commands above, and update the docs.
5. Open a pull request and merge it when the check is green.
6. Deploy what changed: `npx supabase db push --remote` for the database, `npx supabase functions deploy --use-api` for functions. Vercel deploys the pages by itself. The store apps get changes only with a new version. See `phone/README.md`.
7. Something wrong? See [going back](going-back.md).
