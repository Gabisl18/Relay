# 007: Find a business's phone number

**Status:** built, not released

## Goal

Users often don't know a business's number. Without one, a plan can only be practiced. After this change Relay looks the business up in Google's listings and the user chooses the right match. The AI never supplies a number, because an AI asked for a phone number may make up one that looks real, and Relay would call a stranger.

## What the user sees

1. **No number? Relay looks it up.** For a call to a business, Relay asks for the town or neighborhood if it doesn't know it. When the plan is ready, the plan card shows every match Google returns, up to 5, under "Which one should Relay call?". Each match shows the name, full address, phone number and a **See on Google Maps** link, so the user can tell branches and look-alike names apart.
2. **The user chooses.** **Use this number** on a match puts its number in the plan, and the call buttons appear. Relay never chooses, even when there is only one match. If none is right, the user adds a detail in the chat ("the one on Main Street"), which makes a new plan and a new search, or sends the number.
3. **Nothing found.** The card says so and asks the user to check the name and town, or send the number. Practice calls work as before.
4. **Typos in the name or town.** "Mikes Piza in New Havn" still finds Mike's Pizza in New Haven: the chat AI writes the search with the spelling fixed (never a number), and Google's search allows small mistakes. The matches show Google's spelling.
5. **Typos in a typed number.** A number with a digit missing or extra is already caught (`phoneIn`, spec 004). New: when the user typed a full number *and* named the business and its town, Relay also searches Google. If Google lists that business with a different number, the card warns: "The number you typed, …, isn't the one Google lists for …". The user chooses Google's number or **Keep** theirs. Relay never changes a typed number on its own.
6. **Calls to people the user knows** are never looked up.

## Changes

- **Database:** `10_number_lookup.sql` adds two columns to `calls`: `number_choices` (Google's matches: name, address, number, Maps link, at most 5) and `number_source` (`typed` or `lookup`). Users still can't update `calls`; choosing goes through an Edge Function.
- **Code:**
  - `_shared/places.ts` (new): `findBusinesses` searches Google Places Text Search and keeps up to 5 matches that list a phone number. `choicesFor` decides what the card offers, and keeps only normal US numbers (`isUsNumber`), since Relay calls only those.
  - `ai.ts`: the chat AI also returns `search` (business name and town, spelling fixed), is told never to write a number itself, and makes a new plan when the user adds a number or a branch.
  - `chat`: after the plan is made, saves the matches with it. Typed numbers are still read by `phoneFromChat`.
  - `choose-number` (new Edge Function): the plan's owner sends only which match they chose (0 to 4). It checks the plan is still `planned` and copies that match's number. "Keep" changes nothing on the server, so the browser just hides the warning.
  - `NumberChoices` (new component) on the plan card, in `CallView`.
- **Services and keys:** `GOOGLE_PLACES_API_KEY` in the Supabase secrets, from the Google Cloud project used for sign-in, with Places API (New) turned on and a billing account. Without the key, nothing is searched, Relay doesn't offer the lookup in the chat, and the app works as before. Searches happen only when a plan is made, which the 60-messages-a-day limit already caps.

## How to check it

- **Should work:** `tests/places.test.ts` (several, one, no matches, an error, no key, at most 5, only Google Maps links, only US numbers, and the typo warning), the chat test for `search`, and on the live site: plan a call to a chain without a number and see every branch; misspell the business and the town; type a number with one wrong digit and see the warning; choose a match and see the call buttons.
- **Another user should not be able to:** choose a number for someone else's plan, put in a number of their own (the function takes only a position), change a plan that already started, or read another user's matches. `tests/database.test.ts` checks that only the server writes the new columns and only the owner reads them.
- **Before merging:** this is the 11th migration. The Supabase CLI sorts migrations by file name as text, so `10_` comes before `1_`. On a project that already ran 0 to 9, run `npx supabase db push --remote --dry-run` first; it will probably ask for `--include-all` once. The migration only adds two columns, so its place in the order doesn't matter.
