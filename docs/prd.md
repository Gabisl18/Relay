# Product requirements

**Relay makes the calls you don't want to make.**

## The problem

Many everyday jobs still need a phone call: booking a doctor, asking about a bill, cancelling a membership. People put these calls off because they mean waiting on hold, calling during work hours, or an awkward conversation. For someone who also looks after a parent or children, the calls pile up.

## Who it is for

- **First users:** adults who manage appointments and bills for their family as well as themselves.
- **Also:** anyone with a call they don't want to make, whatever it's about: telling a friend you can't come, a complaint, a landlord. Salespeople can practice a pitch.

## Competitors

Relay isn't the first product that uses AI to make calls. The closest ones we found:

| Product | What it focuses on | How Relay differs |
|---|---|---|
| [Pine AI](https://www.19pine.ai/) | Lowering bills, refunds, complaints and cancellations. Its site claims 300,000+ users and lists a free plan and paid plans from $99.90 a month, billed annually (read on 2026-12-22) | Relay focuses on everyday calls, has a practice call and a lower monthly price, and sells extra minutes without a plan. We didn't see a practice call on Pine's home or pricing page |
| [Google Gemini "Call for Me"](https://techcrunch.com/2026/09/24/google-tests-letting-gemini-make-phone-calls-initially-for-us-pixel-owners/) | Bookings and waiting on hold. In a preview for some Pixel phones in the US | Relay is a website, so it works on any phone or computer |
| [August AI](https://inc42.com/buzz/august-ai-raises-12-mn-to-expand-ai-healthcare-assistant-in-the-us/) | Health questions and doctor appointments | Relay isn't only for health care |

These companies are ahead of Relay in experience and money. Pine in particular is stronger at negotiating. Relay doesn't try to win there.

## What makes Relay different

Relay is for people who want to check a call before it happens, including calls they handle for family:

- A short chat collects the details. You can say who the call is for.
- You read the plan, including the exact opening sentence, before anything is dialed.
- You can run a practice call first and see how it might go.
- Relay always says it is an AI, and it is told never to pay or accept new terms.
- Every finished call leaves a written report that you can keep or send to family.

## What the app does

| # | Requirement |
|---|---|
| R1 | A visitor can sign in with their Google account. |
| R2 | A new user gets 10 free minutes for real calls. |
| R3 | A signed-in user can tell Relay about a call in a chat, or start from an example. Relay works out the kind of call and asks for what it needs to finish without the user: the goal, a backup, limits and the person's state. It can be any kind of call, except one that harasses or deceives someone, or an emergency. |
| R4 | When Relay knows enough, a call plan appears in the chat. The user sees all of it before the call and can ask for changes. |
| R5 | Every call opens with a sentence saying it is an AI calling on behalf of the user. |
| R6 | A user can run a practice call. AI plays both sides, nobody is called, and the result is clearly labeled as practice. The user can also play the person who answers, talk with Relay out loud and interrupt it. |
| R7 | A user can start a real call to any number from their own phone, after confirming it. A user can also have Relay call a US number from Relay's own number, within daily limits. |
| R8 | After a call, the user sees the outcome, a summary, key details, next steps and the transcript. |
| R9 | Relay creates a PDF report of each finished call, stored privately, that the user can download. |
| R10 | A call from Relay's number uses whole minutes, counted from when someone picks up. A call that fails uses none. Practice calls are free, up to 10 a day. |
| R11 | A user can buy 30 minutes for $5, or pay $9.99 a month for 100 minutes and cancel at any time, with Stripe (test mode). |
| R17 | A user can pay $5 a month (test mode) for their own US number, which only their Relay calls use, and stop at the end of any month. |
| R12 | A user sees only their own chats, calls, reports and payments, and can delete a call and its report. |
| R13 | Relay refuses messages that contain a card number or Social Security number. |
| R14 | Each user can make at most 200 chat messages a day. |
| R15 | A user can return to a past chat, ask about its calls, and delete it. |
| R16 | Relay works out each call's purpose and likely US state, shows what is allowed on that call, and follows it. Where the law is strict or the state is unknown, it saves nothing the other person says until they agree to written notes. If anyone objects, it ends the call and erases what they said. A real call to a person the user knows also needs the user to confirm that the person agreed to a call from an AI. |
| R17 | If the user doesn't know a business's number, Relay looks it up on Google and shows every match, up to 5, with its address. The user chooses one. A typed number that differs from Google's listing gets a warning. |

## Out of scope

- Real sales calls and cold calls. They can only be practiced. In the US, an AI-voice sales call generally needs the person's written consent first. Real calls for surveys, politics, fundraising and debt collection are out too.
- Hiding that the caller is an AI.
- Audio recording.
- Paying for anything, or accepting contracts, on a call.
- Calls from Relay's own number to other countries or to paid lines.
- Medical, legal or financial advice.

## How Relay makes money

Relay sells minutes: 10 free, then Relay Plus with 100 a month for $9.99, or 30 extra ones for $5. See [spec 024](specs/024-minutes-and-monthly-plan.md). A user who doesn't want to call from their own phone can add their own Relay number for $5 a month. Twilio charges us $1.15 a month for it, and we keep about $3.40 after that and Stripe's fee.

Each real call has costs: phone minutes and AI use. Those haven't been measured yet, so the price is a starting point. Relay Plus brings in about 9 cents a minute after Stripe's fee. From public prices we estimate:

| | Cost of one minute | A member who uses all 100 minutes |
|---|---|---|
| Relay's voice today | 10 to 17 cents | Costs us $0.70 to $7.70 more than they pay |
| The live voice, built but switched off | 5 to 8 cents | Leaves us about $1.30 to $4.30 |

So two things come before charging real money: switching on the live voice, and measuring what 20 real calls cost.

## Plans for future versions

1. **Switch on the live voice.** It hears how people talk, and should answer faster and cost less. It needs a paid Twilio account.
2. **Connect your own phone number,** so people see it when Relay calls. Getting a new one inside Relay is built, and opens to everyone with real payments.
3. **A more natural voice,** chosen by comparing voices with real listeners.
4. **Family profiles.** Save each family member's doctors and preferences, so "book Mom's cardiologist, mornings" is enough. Relay would show which details it will share before each call.
5. **Supervised pilot.** Make 100 test calls to businesses that agreed to take part, and open up only when at least 90% finish the task without help.
6. **Listen live.** Let the user hear a call as it happens and stop it.
7. **Apps in the App Store and Google Play.** They are built. They wait for the store accounts, paid Twilio and a way to buy minutes in the app.
