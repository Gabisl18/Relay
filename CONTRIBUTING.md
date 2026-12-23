# Working on Relay together

## Set up your computer (once)

1. Accept the GitHub invitation to this repository.
2. Install [Node.js](https://nodejs.org) and [Git](https://git-scm.com).
3. Clone the repository, open its folder in a terminal and run `npm install`.
4. Copy `.env.example` to `.env.local`. Ask Gabriel for the two values. They are the project's address and its publishable key, so they are safe to share.
5. Ask Gabriel to add your Gmail as a test user in Google Cloud. Otherwise Google may not let you sign in.
6. Run `npm run dev` and open http://localhost:3000.

To work on the phone app too, install [Android Studio](https://developer.android.com/studio) with its **Standard** setup and open the `android` folder in it. Read `android/README.md` first.

You don't need the Gemini, Stripe or Twilio keys. They stay in Supabase.

## Every time you work

```bash
git switch main
git pull
git switch -c a-short-name-for-your-change
```

Make one change, then run `npm test` and `npm run test:browser`. Then:

```bash
git add -A
git status
git commit -m "Say what you changed"
git push -u origin HEAD
```

Open a pull request on GitHub. The other person reads it and merges it.

If you use Claude Code, it reads the project's rules from `CLAUDE.md` by itself.

## Who changes what

Working on different files avoids most conflicts. Tell each other before you cross over.

| Person | Works on |
|---|---|
| Gabriel | `supabase/`, payments, phone calls, putting the site online |
| Teammate | Research, `docs/prd.md`, `docs/research/`, the home page (`app/page.tsx`) |

We share one online database. Only Gabriel changes it or deploys the functions in `supabase/`. A pull request that touches `supabase/` does nothing online until he does.

## Research jobs

Each job ends in a pull request. Add a link and the date for every fact, and write what you saw yourself separately from what a company claims.

- [ ] **1. Small first change.** Improve a sentence or an example on the home page. This also proves that both of us can change the live site, which the assignment asks for.
- [ ] **2. Test the chat.** Try 10 different requests, such as a haircut, a store's hours, a lost item or a vague request. Use made-up names. For each one, write what you typed, what went wrong and what Relay should have said. Save it in `docs/research/chat-tests.md`.
- [ ] **3. Check the competitors.** Look at Pine AI and find two or three products we missed. What do people praise or complain about in reviews? Update the table in `docs/prd.md`.
- [ ] **4. Ask people.** Ask 3 to 5 people which phone calls they avoid, and what would make them trust an AI to call. Don't write their names. Save it in `docs/research/interviews.md`.
- [ ] **5. Check the rules for AI calls.** What do the US rules say about consent and about recording or transcribing a call? Use official sources such as fcc.gov. Save it in `docs/research/call-rules.md`.
- [ ] **6. Pick one improvement.** Use what you found to suggest the one change that would help most. Agree on it together before anyone builds it.

If time is short, do 1, 2 and 3.

## Never do this

- Never commit a key, a password or a real person's phone number. This repository is public.
- Never edit a file in `supabase/migrations/` that is already there. Add a new one.
- Never call someone who hasn't agreed to it.
