# BugReplay

See what the user did before the bug, and play it back like a video.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/replay-dark.png">
  <img src="docs/images/replay.png" alt="A recording in BugReplay. The replay shows a checkout whose total is undefined. Beside it is a list with every click, a console warning and the error, with the name of the broken file.">
</picture>

A user writes: "The pay button does not work." On your computer it works. With BugReplay you open their visit and see
the coupon they used, the total that became "undefined", and the error in `coupons.js`.

**Status:** complete and tested in its production setup. The live version is not online yet.

## What it does

- **Records** page changes, clicks, console messages, requests and errors, with a script of 28 KB
- **Hides** everything visitors type, before it leaves their browser. Request bodies and headers are never read
- **Replays** the visit with a timeline that marks the error, and lists what happened beside it
- **Groups** the same error into one entry, and sends one email and not a hundred
- **Shares** one recording by a link that ends and can be stopped
- **Deletes** recordings after 14 days

## Try it

You need [Docker](https://www.docker.com/) and [Node.js 26](https://nodejs.org/).

```sh
npm install
npm run live:local
```

Open http://bugreplay.localhost:8080 and choose **Break the demo shop**. Agree to the recording, find a bug, and watch
your own replay. No account is needed. `npm run live:local:down` stops it.

## How it works

```mermaid
flowchart LR
  SDK[Website + SDK] -->|compressed batches| API[API: Express]
  API --> S3[(S3: events)]
  API --> PG[(PostgreSQL: visits, errors)]
  API --> Q[(Redis: queue, limits)]
  Q --> W[Worker: BullMQ]
  W -->|groups errors| PG
  W --> M[Email]
  WEB[Dashboard: React] --> API
  S3 -.->|signed links| WEB
```

1. The SDK copies the page once and then records only changes, based on [rrweb](https://github.com/rrweb-io/rrweb).
   It sends a batch every five seconds, and keeps trying if the server is down.
2. The API checks the project's key, website and limits, and unpacks each batch with a limit on its size. Events go to
   S3, and what must be searched goes to PostgreSQL.
3. The worker groups errors by a fingerprint and sends alerts. A job may run twice without a second email.
4. The dashboard loads the events directly from S3 through links that end after five minutes, and plays them in a frame
   where no script can run.

Everything is TypeScript. The reasons behind the choices are in [DECISIONS.md](docs/DECISIONS.md).

## Measured

| What                     | Result                                                           |
| ------------------------ | ---------------------------------------------------------------- |
| Batches saved per second | 200, with 95% answered within 83 ms                              |
| Lost batches             | None. All 9,001 of this test were in the database                |
| The limit                | About 300 per second. Then one processor core of the API is full |
| Compression              | 77% less data, for a visit to the demo shop                      |
| Size of the SDK          | 28 KB compressed                                                 |
| Automatic tests          | 485, from single parts to a real browser with real services      |

The load ran for 45 seconds on a laptop (Intel i5-13450HX) with the production containers and real recorded batches. The
load generator ran on the same laptop. A visitor sends one batch every five seconds, so 200 per second are about 1,000
people at the same time. A small server will reach less. [How it was measured](docs/TESTING.md#load-test)

## Limits

- One server and one API process. While it restarts, recordings wait in the visitors' browsers.
- Canvas, video and frames from other websites are not recorded.
- Visible text is recorded. A website must mark private text with `data-private`.
- The replay loads pictures and fonts from the recorded website, which may have changed since.
- Errors show the built file. There is no support for source maps.

## Work on it

```sh
cp .env.example .env
npm run dev
```

Open http://localhost:5173 and create an account. Emails do not leave your computer, and can be read at
http://localhost:8025. The demo shop at http://localhost:5180 needs its project once:

```sh
npm run demo:setup -- you@example.com
```

The tests:

```sh
npm run services:up
npx playwright install chromium --only-shell
npm run test:unit
npm run test:integration
npm run test:e2e
npm run test:full
```

## Documents

- The product: [what it does](docs/PRD.md), [privacy](docs/PRIVACY.md), [SDK](docs/SDK.md),
  [progress](docs/PROGRESS.md)
- The code: [architecture](docs/ARCHITECTURE.md), [decisions](docs/DECISIONS.md), [API](docs/API.md),
  [database](docs/DATABASE.md), [ingest](docs/INGEST.md)
- Running it: [deployment](docs/DEPLOYMENT.md), [security](docs/SECURITY.md), [testing](docs/TESTING.md)

[MIT license](LICENSE)
