# Relay

**The calls you don't want to make.** Relay makes them for you. You tell it what you need in a
chat, it plans the call, you approve it, and Relay calls and writes down what happened.

- **Live app:** https://relay-chi-roan.vercel.app
- **Team:** Gabriel Slepoy and Lior Bongart
- **Built with:** Next.js on Vercel, Supabase (database, sign-in, storage, Edge Functions), Stripe in test mode, Google Gemini (OpenAI also supported), and Twilio for real calls

![A call plan in Relay](docs/images/chat-plan.png)

## Documentation

Everything is in [docs/](docs/index.md). To read it as a book, install [Quarto](https://quarto.org/docs/get-started/) and run `quarto preview docs`.

- [Product requirements](docs/prd.md)
- [User guide](docs/user-guide.md)
- [Installation guide](docs/installation-guide.md)
- [Developer guide](docs/developer-guide.md)
- [Releases](docs/releases.md)

Working on Relay with us? Start with [CONTRIBUTING.md](CONTRIBUTING.md).

## Quick commands

```bash
npm install
npm run dev              # the app, at http://localhost:3000
npm test                 # tests: no keys, no network, no cost
npm run test:browser     # opens every page in Edge or Chrome and checks accessibility
npm run test:ai          # tries to trick the AI: needs a Gemini key
npm run check:functions  # type-check the Edge Functions
npm run build            # what Vercel runs
```
