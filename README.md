# BugReplay

See what the user did before the bug, and play it back like a video.

A developer adds a small script to their website. When something breaks, they open a dashboard,
replay the session and see the clicks, console errors and failed requests.

**Status:** in development. Accounts and projects work; recording and replay are not built yet.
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

Press Ctrl+C to stop the apps. `npm run services:down` stops the services and keeps their data.

## Test it

```sh
npm run test:unit
npm run services:up
npm run test:integration
```

## Learn more

- [What it does and does not do](docs/PRD.md)
- [Architecture](docs/ARCHITECTURE.md)
- [API](docs/API.md)
- [Database](docs/DATABASE.md)
- [Security](docs/SECURITY.md)
- [Decisions](docs/DECISIONS.md)
