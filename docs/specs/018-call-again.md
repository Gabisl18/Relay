# 018: Call again, longer calls, and smaller improvements

**Status:** built

## Goal

- After a practice call, or when nobody picked up, the user can call without explaining everything again.
- Calls aren't cut short after 9 turns once Twilio is upgraded.
- Relay looks finished in the places people see first: a shared link, a phone's home screen, a wrong address.

## What the user sees

- **Try again** on a call that failed, **Plan the real call** after practice, and **Call again** after a real call. Each makes a fresh plan with the same details. Nobody is called until they press the call button there.
- **Tell me when it ends** while Relay is on the phone. The computer shows a notice if they're looking at something else. It doesn't say who was called, because others may see the screen.
- The ways of calling that are still tests are under **Other ways to call**, so the main choices are clear.
- A picture and a title when someone shares Relay's link.
- **Add to Home Screen** on a phone opens Relay like an app. This is a way onto iPhones before the App Store.
- A page with a way back for a wrong address, and one with **Try again** when something breaks.

## How it works

- `repeat-call` copies the plan of a call that ended into a new call. It counts like a chat message, so it can't be used to fill the database. The box about a person's yes to an AI call has to be checked again. The chat shows the new plan too.
- Twilio's free trial refuses a time limit, and Relay already notices that when it dials. Now it also tells `call-turn` that way whether the call may have 40 turns or 9. Nothing has to be set after upgrading. Every call still ends after 10 minutes.
- `next.config.mjs` tells browsers that no other site may show Relay inside its own page, and that only Relay may ask for the microphone.

## How to check it

- Browser tests: each button makes a plan and starts no call, the notice appears, a wrong address, and the new headers.
- Unit tests: 9 turns on a trial, 40 on an upgraded account.
- Not tested: a long call through a real upgraded account.
