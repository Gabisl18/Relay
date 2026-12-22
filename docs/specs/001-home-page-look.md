# Home page look

**Status:** done, not in a tagged release yet

**After merging with the green design (2026-12-22):** the top bar and the opening of the home page are dark green, the headline is "Relay makes the calls you don't want to make", the examples are six cards that show the whole task, and "You stay in control" has a fifth fact about calling rules. The rest is as described here.

## Goal

The home page looks plain and stops after one screen. A first-time visitor should understand what Relay does, see that they stay in control, and know the price before signing in. It should look finished and calm, not flashy, expensive or like a scam.

## What the user sees

1. **Top bar.** The Relay logo and name. Visitors who aren't signed in also get links to "How it works" and "Price", and a sign-in button. Signed-in people keep the menu they have now.
2. **Opening.** The same headline and a shorter introduction on a soft green background. The example call becomes a card that ends with the written result.
3. **How it works.** Three steps, each with a small example: say what you need, check the plan, read what happened.
4. **You stay in control.** Four plain facts about how Relay behaves.
5. **Price.** The first 3 calls are free, then $5 for 10, with no subscription. It says that payments are in test mode and that real calls only go to approved numbers for now.
6. **Footer.** The Relay name and one line saying that it is an AI assistant.

**The signed-in page (`/dashboard`)** also feels too short and stops explaining Relay. The message box stays at the top, and below it come:

1. **Examples.** The same four examples, as small cards that also name the business.
2. **Past chats.** Hidden until there are some, as now. They come before the explanations, so regular users don't have to scroll past them.
3. **How it works.** The same three steps as the home page.
4. **Three ways to run a call.** What a practice call, talking to Relay yourself and a real call each do.
5. **Good to know.** The message limit, returned credits, checking the AI's work and deleting data.

To keep the page trustworthy, it has no invented reviews, customer numbers, partner logos, countdowns or guarantees. Every claim must match what the app does today.

The colors and the font stay the same. The page works on a phone and with a keyboard.

## Changes

- Database: none
- Code, home page: `app/page.tsx`, `components/Header.tsx`, `app/layout.tsx`, and new `components/Main.tsx` (page width) and `components/HowItWorks.tsx` (the three steps). Sign-in moves to `components/AccountProvider.tsx`, so every button shares it
- Code, signed-in page: `app/dashboard/page.tsx`, new `components/CallGuide.tsx` (the explanations) and the examples in `components/ChatBox.tsx`
- Services and keys: none

Open chats and the calls and credits pages keep their layout. They can follow in a separate change.

## How to check it

- Google sign-in works from both buttons, and an error still shows on the page.
- A signed-in person still goes straight to the dashboard and sees the same menu.
- Nothing is cut off or scrolls sideways at 375 pixels wide.
- Choosing an example still fills in the message box.
- Open chats and the calls and credits pages look the same as before, apart from the top bar and footer.
- `npm test`, `npm run check:functions` and `npm run build` pass.
- Another user can't see or do anything new, because this changes only how pages look.
