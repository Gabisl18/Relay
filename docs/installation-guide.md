# Installation guide

This guide installs Relay from nothing, on your own accounts. Run every command in the project folder.

## 1. What you need

**Tools:** [Git](https://git-scm.com) and [Node.js](https://nodejs.org) 22 or newer. The Supabase command line tool is installed with the project, so you run it as `npx supabase`. Docker isn't needed.

**Accounts:** GitHub, [Supabase](https://supabase.com), [Google Cloud](https://console.cloud.google.com), [Stripe](https://stripe.com), [Google AI Studio](https://aistudio.google.com) or [OpenAI](https://platform.openai.com), and [Vercel](https://vercel.com). [Twilio](https://www.twilio.com) is optional: without it, Relay makes practice calls only.

## 2. Get the code

```bash
git clone https://github.com/Gabisl18/Relay.git
cd Relay
npm install
```

## 3. The keys

Keep this table open. Later steps tell you when to use each one.

| Name | Where it comes from | Where it goes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase, project settings: the project's URL | `.env.local` and Vercel |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase, Project Settings, API Keys: publishable key | `.env.local` and Vercel |
| `GEMINI_API_KEY` | Google AI Studio, API keys. The live app uses this one | Supabase secrets |
| `OPENAI_API_KEY` | OpenAI, API keys. Optional: if it is set, Relay uses OpenAI instead of Gemini | Supabase secrets |
| `STRIPE_SECRET_KEY` | Stripe in test mode, Developers, API keys. Starts with `sk_test_` | Supabase secrets |
| `STRIPE_WEBHOOK_SECRET` | Stripe, the webhook you create in step 7. Starts with `whsec_` | Supabase secrets |
| `SITE_URL` | The app's address, with no slash at the end | Supabase secrets |
| `GOOGLE_PLACES_API_KEY` | Google Cloud, the key you make in step 11 (optional). Without it, users type numbers themselves | Supabase secrets |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER` | Twilio console (optional) | Supabase secrets |
| `TWILIO_VOICE` | You choose: another [Twilio voice](https://www.twilio.com/docs/voice/twiml/say/text-speech) for real calls, such as `Polly.Joanna-Generative` (optional) | Supabase secrets |
| `DATABASE_REGION` | Supabase: Project Settings, the region of your project, such as `us-west-2`. Relay then answers faster on calls (optional) | Supabase secrets |
| `REAL_CALLS_PER_DAY` | You choose: how many real calls the whole site may make in 24 hours. It opens real calls to every Google account and US number (optional) | Supabase secrets |
| `RELAY_NUMBERS_LIMIT` | You choose: the most monthly Relay numbers the site may have at once. Without it, nobody can get one (optional) | Supabase secrets |
| `ALLOWED_NUMBERS` | You choose: the only numbers Relay may dial while `REAL_CALLS_PER_DAY` isn't set, comma-separated (optional) | Supabase secrets |
| `ELEVENLABS_API_KEY` | ElevenLabs, API keys (optional). Turns on **Your own voice** for the accounts in `REAL_CALLER_EMAILS` | Supabase secrets |
| `REAL_CALLER_EMAILS` | You choose: the Google accounts that may start real calls (optional) | Supabase secrets |

## 4. Create the Supabase project and its database

1. In Supabase, create a project. Save the database password.
2. Find the project's reference: the letters before `.supabase.co` in its URL.
3. Sign in and connect the folder to your project:

```bash
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
```

4. Create the tables, security rules and storage bucket. Choose one:

```bash
# With sample data: adds the four example calls to the new chat page
npx supabase db push --remote --include-seed

# Without sample data
npx supabase db push --remote
```

`--remote` means your project on supabase.com. Without it, version 3 of the tool looks for a database on your own computer. Check that the project name it shows is the new one, then answer yes.

## 5. Set up Google sign-in

1. In Google Cloud, create a project and set up its OAuth consent screen (Google Auth Platform) for **External** users.
2. Create an OAuth client of type **Web application**.
3. Under **Authorized JavaScript origins**, add `http://localhost:3000`.
4. Under **Authorized redirect URIs**, add `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback`.
5. In Supabase, open **Authentication**, **Sign In / Providers**, **Google**. Turn it on and paste the client ID and client secret.
6. On the same page, turn **Email** off. Relay uses Google only.
7. Open **Authentication**, **URL Configuration**. Set the Site URL to `http://localhost:3000` and add the redirect URL `http://localhost:3000/**`.

While the Google app is in **Testing**, only the test users you list can sign in. To let anyone sign in, choose **Publish app**.

## 6. Deploy the Edge Functions

```bash
npx supabase functions deploy --use-api
```

Then set the first secrets, with your own values:

```bash
npx supabase secrets set GEMINI_API_KEY=your-key
npx supabase secrets set STRIPE_SECRET_KEY=your-test-key
npx supabase secrets set SITE_URL=http://localhost:3000
```

To use OpenAI instead, set `OPENAI_API_KEY`, keep a small prepaid balance there and turn auto recharge off.

## 7. Create the Stripe webhook

You don't need to create a product: the app sends the name and price to Stripe.

1. In Stripe's test mode, open **Developers**, **Webhooks** and add a destination.
2. Choose the events `checkout.session.completed`, `invoice.paid`, `customer.subscription.updated` and `customer.subscription.deleted`.
3. Use the address `https://YOUR_PROJECT_REF.supabase.co/functions/v1/stripe-webhook`.
4. Copy the signing secret:

```bash
npx supabase secrets set STRIPE_WEBHOOK_SECRET=your-signing-secret
```

## 8. Run it on your computer

Copy `.env.example` to a new file named `.env.local`, fill in its two values, and run:

```bash
npm run dev
```

Open `http://localhost:3000` and sign in.

## 9. Put it online

1. Push the code to your own GitHub repository.
2. In Vercel, import the repository. Add the two `NEXT_PUBLIC_` variables from step 3 before you deploy.
3. Copy the site's address, for example `https://relay-app.vercel.app`, and add it in three places:
   - Google Cloud, **Authorized JavaScript origins**
   - Supabase, **URL Configuration**: make it the Site URL, and add it with `/**` at the end as a redirect URL
   - Supabase secrets: `npx supabase secrets set SITE_URL=https://your-site.vercel.app`

`SITE_URL` decides where Stripe sends people after paying, so after this step a payment started on your computer returns to the live site.

## 10. Turn on real calls (optional)

A free [Twilio trial](https://www.twilio.com/docs/usage/trials) is enough. It has 75 minutes for 30 days, and it can call only numbers you verified.

1. Create a Twilio account. Your own phone number is verified when you sign up.
2. To call someone else, add their number as a verified number. Twilio sends them a code, so they have to agree. Verify it for voice calls, not only for texts.
3. In the Twilio console, copy the Account SID, the Auth Token and the trial phone number.
4. Set these secrets: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`, `ALLOWED_NUMBERS` and `REAL_CALLER_EMAILS`.
5. Set `DATABASE_REGION` to your Supabase project's region, for example `us-west-2`. Relay then answers faster on calls. If that region is ever down, delete the secret.
6. Call your own phone first.

To let every user call any US number:

1. Upgrade the Twilio account and buy a US phone number with voice.
2. Put that number in `TWILIO_PHONE_NUMBER`.
3. Set `REAL_CALLS_PER_DAY`, for example to 20. Set it to 0 to stop at any time.

Relay notices the upgrade by itself. Calls can then go on longer, and reach numbers that aren't verified.

To offer users their own number for $5 a month:

1. Use a paid Twilio account. Each number costs you $1.15 a month, even when the user pays with a test card.
2. Check that Stripe sends the events from step 7. Without `customer.subscription.deleted`, Relay never gives the numbers back to Twilio.
3. In Stripe's billing settings, choose to cancel a subscription when its payments keep failing.
4. Set `RELAY_NUMBERS_LIMIT`, for example to 2. While payments are in test mode, only the accounts in `REAL_CALLER_EMAILS` can get one.

### The live voice on website calls (a test)

This needs step 10 with an **upgraded** Twilio account, because the [free trial blocks the sound connection](https://www.twilio.com/docs/usage/trials/try-out-voice). It also needs a free [Cloudflare](https://dash.cloudflare.com/sign-up) account. Real calls with it need a Gemini key with billing, because Google may listen to calls made with a free key.

1. In `bridge/wrangler.jsonc`, put your own Supabase address in `RELAY_URL`.
2. Run `npx supabase db push`, then deploy all functions. The database comes first, because the functions use its new parts.
3. In the `bridge` folder, run `npm install`, `npx wrangler login` and `npm run deploy`. The last one prints the bridge's address.
4. Set the secret: `npx supabase secrets set LIVE_BRIDGE_URL=https://the-address`

It works only for the accounts in `REAL_CALLER_EMAILS`. To turn it off, run `npx supabase secrets unset LIVE_BRIDGE_URL`.

### Your own voice (a test)

1. Make an [ElevenLabs](https://elevenlabs.io/pricing) account and choose the Starter plan or a higher one. The free plan can't copy a voice.
2. Make an API key. Limit it to text to speech, speech to text and voices, and give it a credit limit.
3. In Supabase, open **Edge Functions**, then **Secrets**. Save the key as `ELEVENLABS_API_KEY`.

Only the accounts in `REAL_CALLER_EMAILS` can use it, under **Relay's voice**. Others see **Coming soon**. Before you remove the key, delete the voices, because Relay can't delete them without it.

## 11. Turn on phone number lookup (optional)

Relay can look up a business's number in Google's listings. It uses the Places API, which needs a billing account in Google Cloud. Google gives some free use each month; check [Google Maps Platform pricing](https://developers.google.com/maps/billing-and-pricing/pricing) for the current limits.

1. In the Google Cloud project from step 5, open **Billing** and link a billing account.
2. Open **APIs & Services**, **Library**, and turn on **Places API (New)**.
3. Open **APIs & Services**, **Credentials**, choose **Create credentials**, **API key**.
4. Edit the key. Under **API restrictions**, choose **Restrict key** and pick only **Places API (New)**.
5. Open **APIs & Services**, **Places API (New)**, **Quotas**, and lower the requests per day, for example to 100, so a mistake can't run up a bill. You can also add a budget alert under **Billing**, **Budgets & alerts**.
6. Set the secret: `npx supabase secrets set GOOGLE_PLACES_API_KEY=your-key`

## 12. Add sample calls to your account (optional)

Sign in to the app once. Then open the SQL Editor in Supabase, paste `supabase/sample-calls.sql`, replace the email with yours, and run it.

## 13. Check that it works

- [ ] Sign in with Google. You have 10 minutes.
- [ ] Choose **Reserve a table**, send it, answer any questions, and run a practice call. You still have 10 minutes.
- [ ] Download the PDF report.
- [ ] Buy extra minutes with card `4242 4242 4242 4242`. You have 40 minutes.
- [ ] Sign in with a second Google account in a private window. It sees none of the first account's calls.

## If something goes wrong

| What you see | What to check |
|---|---|
| "Supabase isn't set up" | `.env.local` has both values. Restart `npm run dev`. |
| `redirect_uri_mismatch` from Google | The redirect URI in step 5 matches your project exactly. |
| "The AI isn't set up yet" | Set `OPENAI_API_KEY` or `GEMINI_API_KEY`. |
| "Relay couldn't find a phone number" every time | `GOOGLE_PLACES_API_KEY` is set, Places API (New) is on, and the project has billing. Then the `chat` function's logs in Supabase. |
| "The AI service didn't answer" | Your Gemini usage limit or OpenAI balance, then the function's logs in Supabase. |
| "Someone at this number asked Relay not to call again" | They did, or it was a test. The owner can delete the number from the table `blocked_numbers` in Supabase. |
| Paid, but no Relay number | In Stripe, open the webhook's last delivery and send it again. The function's logs in Supabase show Twilio's answer. |
| Paid, but no minutes | In Stripe, open the webhook and read its last delivery. A 400 means the signing secret is wrong. |
