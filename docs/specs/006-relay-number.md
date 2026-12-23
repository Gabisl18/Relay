# 006: A Relay number for a monthly price

**Status:** built, closed until payments are real

## Goal

Someone who doesn't want to call from their own phone pays monthly for a US number that only their Relay calls use.

## What the user sees

- On the credits page: **Your own Relay number**, $5 a month. They can choose an area code, then pay with Stripe.
- After paying, the number appears. The people Relay calls for them see it.
- **Stop at the end of the month** keeps the number until the paid month is over. **Keep my number** undoes that.
- Each call still uses 1 credit. The daily limits stay the same.
- Someone who calls the number back hears that it belongs to Relay, an AI assistant, and that nobody can answer.

## Changes

- Database: `9_relay_numbers.sql` adds `relay_numbers` and the function `claim_relay_number`.
- Code: `rent-number` starts, stops and keeps a number. `stripe-webhook` gets the number from Twilio after a payment, and gives it back when the subscription ends. `place-call` calls from it.
- Services and keys: the secret `RELAY_NUMBERS_LIMIT` is the most numbers the site may have at once. Without it, nobody can get one. Stripe's webhook also has to send `customer.subscription.deleted`.

## Money

- Twilio charges Relay's owner $1.15 a month for each number, and more for each call.
- Stripe is in test mode, so a test card pays nothing, but Twilio would still charge. That's why only the accounts in `REAL_CALLER_EMAILS` can get a number for now.
- If Twilio has no number to give, the subscription ends at once and the payment is returned.

## How to check it

- Without the secret, or with another account, no payment page opens.
- One payment gives one number, even if Stripe sends the message twice or the first try stopped halfway.
- A second subscription for the same user is ended and paid back.
- When the subscription ends, the number is given back to Twilio, and calls use Relay's shared number again.
