# 016: Settings, privacy and deleting an account

**Status:** built, waiting for its database change

## Goal

Relay needs these before strangers use it, and the App Store and Google Play refuse an app without them: a clear yes before anything goes to an AI company, a privacy page, a way to report what the AI said, and a way to delete the account.

## What the user sees

- The first time, a short page, **Before you start**: Google's AI reads their words, Twilio makes the calls, what to leave out, and that AI makes mistakes. They say they are 18 or older and agree. Accounts from before this change see it once.
- **Settings** at the top of every page: voice, colors, write to us, sign out, delete account.
- **Report a problem** on every chat and every call.
- **Privacy** and **Terms** at the bottom of every page.
- **Delete my account**, after typing the word delete. The page also opens without signing in, because Google Play asks for that.

## How it works

- `account` is one Edge Function with three actions: `agree`, `report` and `delete`.
- Deleting first stops the monthly number at Stripe, then removes the PDF files, then the account. If one step fails, the account stays and the user can try again.
- A deleted account's calls stay in `phone_call_log` without the user, so the daily limits can't be reset by making a new account.
- `former_users` keeps a fingerprint of the email address and the credits that were left. Someone who comes back gets those, not 3 new free calls.

## Changes

- Database: `90_accounts.sql` adds `profiles.agreed_at`, `reports`, `former_users` and `delete_account`. Its number is 90 because file names sort as text, and it changes a table that migration 8 makes.
- Code: `account` (new function), the pages `settings`, `privacy`, `terms` and `delete-account`, and the parts `Consent`, `ReportProblem` and `Article`.
- `NEXT_PUBLIC_SUPPORT_EMAIL` is optional. With it, the privacy page and the terms show an email address.

## Not done

- No lawyer has read the privacy page or the terms.
- Reports are read in Supabase, in the table `reports`. Nobody gets a message when one comes in.

## How to check it

- Database tests: deleting removes everything, refuses during a call, and coming back brings the old credits.
- Browser tests: nothing can be written before agreeing, a report is sent, and an account is deleted.
