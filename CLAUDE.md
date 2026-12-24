# Relay: rules for Claude Code

Relay is an AI assistant that makes phone calls for people. Read docs/developer-guide.md first.

## Rules that never change

- Every call opens by saying it is an AI. `openingLine()` in `supabase/functions/_shared/rules.ts` writes that sentence. Never move it into an AI prompt.
- `calling-rules.ts` decides what a call may do. The AI only names the purpose. Never let an AI answer switch off a rule there.
- Real calls start only after the user confirms. Calls from the user's own phone may go to any number, from any account. The owner pays for calls through Twilio, so they stay inside the limits in `claim_phone_call`, or go only to `ALLOWED_NUMBERS` for `REAL_CALLER_EMAILS` while `REAL_CALLS_PER_DAY` isn't set. Never remove those limits. Every Relay number also costs the owner money each month, so `rent-number` needs `RELAY_NUMBERS_LIMIT` and, while Stripe is in test mode, an account in `REAL_CALLER_EMAILS`.
- A call from the user's own phone is a real call too. The rules in `calling-rules.ts` apply to it.
- `android/` is a test app that calls through the phone's own SIM. There too, every call opens by saying it is an AI. A call starts only when a person presses the call button on the website, and the first call from each account also needs a yes in the app. The app's key works for one call. Never make a key without that press. Scheduling a call for a time is that press too: `schedule-call` runs the same checks, and the call can start only from that time until 30 minutes later.
- `phone/` holds the store apps, made from the website's own pages. They sell nothing and show no prices until in-app purchases exist, and they offer only calls through Relay. Never change the app ID after the first upload.
- The live voice (`live.ts`, `LiveTalk.kt`, `bridge/`, `lib/live-call.ts`) starts only after the other person agreed to notes, and only for `REAL_CALLER_EMAILS` while it is tested. Google's free version may let people listen, so real calls with it need a paid Gemini key.
- A copied voice (`own-voice.ts`, `elevenlabs.ts`) is only the user's own, recorded live in Relay with today's words, never an uploaded file. `withCopiedVoice()` says it at the start of every call that uses it, and without that sentence the copy isn't used. Delete the copy at ElevenLabs before its row or the account goes.
- Never call a number in `blocked_numbers`. Every real call goes through `startCall`, which checks it.
- In a company's phone menu, `menu.ts` decides what Relay may press or say. The AI only suggests. It never enters personal numbers, never pays, buys, cancels or agrees, and never claims to be a person. A recording can't agree to notes.
- Never place a real call yourself. Test with practice calls and `npm test`.
- The chat can only prepare a call. Starting one always needs the user to press a button.
- Stripe stays in test mode.
- The contact list never leaves the phone. `lib/contacts.ts` looks up one name at a time and sends only the person the user asked for. Relay listens only after a press, and talking never starts a call.
- Never read, print or commit a key.
- The browser is not trusted. Prices, minutes and permissions are decided in Edge Functions or the database.

## Working on the code

- Run `npm test`, `npm run test:browser`, `npm run test:phone` and `npm run check:functions` before you push. The browser and phone tests build the pages too. After changing `bridge/`, also run `npm run check` and `npm test` in that folder.
- After changing an AI prompt, ask Gabriel to run `npm run test:ai`. It needs his key.
- A database change is a new file in `supabase/migrations/`. Never edit one that has already run.
- Every new table needs Row Level Security and a test in `tests/database.test.ts`.
- Keep each pull request to one feature or fix.

## Documentation

- All documentation is a Quarto book in docs/ (not published; preview with `quarto preview docs`). Follow the project-docs skill.
- Before you change the app, write a spec in docs/specs/ and wait for approval.
- After every change, and before every push, update the docs that the change touches and run `quarto render docs`.
- Never put keys, passwords or tokens in the docs or in any committed file.
