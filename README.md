# BugReplay

See what the user did before the bug, and play it back like a video.

A developer adds a small script to their website. When something breaks, they open a dashboard,
replay the session and see the clicks, console errors and failed requests.

**Status:** in development. Websites can be recorded, and the recordings can be watched with their console messages and requests. The same error is grouped into one entry, and an email tells you about a new one. A link shows one recording to someone without an account. Recordings are deleted after 14 days. In the demo shop, visitors break something and watch their own replay. The live version is not online yet.
See [progress](docs/PROGRESS.md).

## Run it locally

You need Node.js 26 and Docker, with Docker running.

```sh
npm install
cp .env.example .env
npm run dev
```

Open http://localhost:5173 and create an account. http://localhost:5173/status shows whether
PostgreSQL, Redis and S3 storage are running.

The demo shop runs at http://localhost:5180. It needs its project once, with the email of your account:

```sh
npm run demo:setup -- you@example.com
```

Emails are not sent to real people in development. Read them at http://localhost:8025.

Press Ctrl+C to stop the apps. `npm run services:down` stops the services and keeps their data.

## Test it

```sh
npm run test:unit
npm run services:up
npm run test:integration
npx playwright install chromium --only-shell
npm run test:e2e
npm run test:full
```

## Learn more

- [What it does and does not do](docs/PRD.md)
- [Architecture](docs/ARCHITECTURE.md)
- [API](docs/API.md)
- [Database](docs/DATABASE.md)
- [SDK](docs/SDK.md)
- [Ingest](docs/INGEST.md)
- [Privacy](docs/PRIVACY.md)
- [Security](docs/SECURITY.md)
- [Testing](docs/TESTING.md)
- [Decisions](docs/DECISIONS.md)
