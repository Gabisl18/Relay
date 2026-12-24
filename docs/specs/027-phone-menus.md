# 027: Phone menus

**Status:** built. Not tried on a real call yet.

## Goal

Most companies answer with a recording: "For appointments, press 1." Relay can't press keys today. It takes the recording for a person who gave an unclear answer about written notes, asks up to three times, and hangs up. It should get through the menu to a person.

## What the user sees

- Relay listens to the menu, presses the key that fits the task, and waits for a person.
- The transcript shows each choice, for example "Relay pressed 1 for appointments".
- When a person answers, they hear the whole opening: that it's an AI, for whom it calls, why, and the question about notes.
- If Relay can't get through, it hangs up, says why, and uses no minutes. For example: "The menu asked for an account number."

## Rules

The AI only suggests a choice. Code decides whether Relay may press it.

1. Relay presses one key at a time: 0 to 9, star or pound. It must be a key that the menu just offered.
2. If nothing fits when the menu is over, it presses 0 or says "Representative".
3. It never dials 911 or any other number, even when a recording says "dial 911".
4. It never enters or says a card, account, member or Social Security number, a birth date or a PIN.
5. It never chooses an option that pays, buys, cancels or agrees to something. "To schedule, change or cancel an appointment" is allowed, because it doesn't cancel anything by itself.
6. It never says or presses that it's a human. If a menu asks for that, Relay hangs up and says why.
7. A recording can't agree to notes. Only a person who heard the opening can.

## How it works

- `greeting.ts` recognizes a menu by words such as "press 1", "to repeat these options" and "in a few words, tell me why you're calling". This check comes before the one for voicemail, because a menu may offer "to leave a voicemail, press 5".
- People pause between options, and so do menus. In a menu, 3 seconds of silence end the listening instead of 1. If no option fits yet, Relay listens on.
- `ai.ts` gets the task and the options, and returns a key, a short phrase to say, or "keep listening". Code checks the answer against the rules above.
- `twilio.ts` presses the key with Twilio's [`<Play digits>`](https://www.twilio.com/docs/voice/twiml/play) and listens again.
- The menu's words aren't saved. Between two steps they travel locked inside the address that Twilio asks for, as the words for a copied voice do. The transcript keeps only "(phone menu)" and what Relay pressed.
- When a recording talks first and then a person, the person hears the whole opening, because the recording heard the first one.
- After a key, Relay stays silent and waits. Recorded messages such as "your call is important to us", and long texts without a hello, such as ads, don't count as a person.
- No database change and no new secret.

## Limits

- **Up to 4 menus in a call.** Twilio's free trial allows only [10 steps in a call](https://www.twilio.com/docs/usage/trials/try-out-voice), so there it's 2, and Relay hangs up itself before Twilio would end the call.
- **Up to 5 minutes on hold.** Then Relay hangs up and says so. No call can last longer than 10 minutes.
- **Cost:** a rough guess is up to 20 cents for 5 minutes on hold. Relay's owner pays it, also when nobody comes to the phone.

## Not in this version

- Menus after a person has already talked to Relay, for example when they transfer the call.
- Extensions, and numbers that the user would have to give, such as an account number. Those need the private details card first.
- Calls from the user's own phone (`android/`), which is only a test app.
- Menus in other languages than English.

## What can't be promised

- Relay talks first, so it may miss the first options. Most menus repeat them.
- Some companies have no way to reach a person, or refuse automated calls.
- A recording that sounds like a person gets the opening. A person who sounds like a recording waits a few seconds longer.
- Speech recognition can mishear a menu. Relay then presses a wrong key or gives up.

## How to check it

- Unit tests run whole calls: one menu, two menus, "say why you're calling", no fitting option, "dial 911", a request for an account number, a menu that mentions voicemail, hold, and a person who then answers.
- A test for the AI's choices with made-up menus, in `npm run test:ai`.
- On the free trial, a real test needs a verified phone. A person picks up, reads a menu aloud, listens for the tone, and then answers as someone else.
- After the upgrade: 5 calls to real companies, each with the owner's OK.
