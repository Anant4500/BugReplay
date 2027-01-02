# Testing

| Command                         | What it checks                                              | Needs                                                |
| ------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------- |
| `npm run test:unit`             | Single parts and the dashboard's pages                      | Nothing                                              |
| `npm run test:integration`      | The API with PostgreSQL, Redis and S3                       | `npm run services:up`                                |
| `npm run test:e2e`              | The SDK in a real browser                                   | `npx playwright install chromium --only-shell`, once |
| `npm run test:full`             | The whole product in a real browser, from website to replay | `npm run services:up`, and the browser above         |
| `npm run size -w bugreplay-sdk` | The SDK's size, with a limit of 32 KB                       | Nothing                                              |

`npm run live:check` tests a running installation from outside. It needs `npm run live:local`, or the address of a server in
`SITE_URL`.

## Handbook cases

| ID  | Scenario                            | Status                                                      |
| --- | ----------------------------------- | ----------------------------------------------------------- |
| T01 | Type a password and card number     | Done, `sdk.e2e.ts`                                          |
| T02 | Element with `data-private`         | Done, `sdk.e2e.ts` and `replay.e2e.ts`                      |
| T03 | Same chunk sent twice               | Done, `sessions.integration.test.ts`                        |
| T04 | Wrong key or origin                 | Done, `ingest.integration.test.ts`                          |
| T05 | Too many requests                   | Done, `ingest.integration.test.ts`                          |
| T06 | Gzip bomb or huge body              | Done, `read-batch.test.ts` and `ingest.integration.test.ts` |
| T07 | Invalid JSON or shape               | Done, `read-batch.test.ts`                                  |
| T08 | 100 identical errors at once        | Done, with one real email: `alerts.integration.test.ts`     |
| T09 | Worker job runs twice               | Done for grouping and for emails                            |
| T10 | User B opens user A's data          | Done for projects, recordings and errors                    |
| T11 | Reused refresh token                | Done, `auth.integration.test.ts`                            |
| T12 | Expired or revoked share link       | Done, `share.integration.test.ts` and in a real browser     |
| T13 | S3 or API is down                   | Done, `sdk.e2e.ts` and `sessions.integration.test.ts`       |
| T14 | Retention job                       | Done, `cleanup.integration.test.ts` and in a real browser   |
| T15 | Script tag inside a console message | Done, `replay.e2e.ts`                                       |
| T16 | Chunks arrive out of order          | Done, `recording.test.ts` and `replay.e2e.ts`               |

## A test must be able to fail

Tests for security and privacy were also run with the protection switched off, to see them fail. This
found one test that proved nothing (the project limit in M2).

## Measured numbers

| What     | Result                             | How                                            |
| -------- | ---------------------------------- | ---------------------------------------------- |
| SDK size | 28.3 KB compressed, 87.8 KB before | `npm run size -w bugreplay-sdk`, December 2026 |

## Design

`design.e2e.ts` opens every page in light and dark mode, on a desktop and a phone. It checks contrast, names and headings with axe (WCAG 2.2 AA),
and that nothing is wider than the screen.

## Demo shop

`demo.e2e.ts` plays a stranger: it finds each bug and watches the replay. It also checks that nothing is recorded without permission, and that the shop
works while BugReplay is down.

## Other ports

The tests read the addresses of the services from `.env`, or from the environment if they are set there: `DATABASE_URL`, `REDIS_URL`,
`S3_ENDPOINT`, `SMTP_URL` and `MAIL_API_URL`. Use this if another project has the usual ports.

## Load test

```sh
npm run live:local
npm run load -- 200 45
```

This sends 200 batches per second for 45 seconds to the API of the production containers, and then counts how many are in the
database. The batches are real ones from a visit to the demo shop (`tests/load/capture.ts`). Every visit has its own id and
address, and is spread over 100 projects, so the normal limits stay switched on.

| Asked per second | Reached | Median   | 95%      | 99%      | Refused | Saved          |
| ---------------- | ------- | -------- | -------- | -------- | ------- | -------------- |
| 100              | 100     | 11 ms    | 17 ms    | 24 ms    | 0       | 2,500 of 2,500 |
| 200              | 200     | 21 ms    | 83 ms    | 119 ms   | 0       | 9,001 of 9,001 |
| 400              | 260     | 2,668 ms | 3,646 ms | 3,737 ms | 0       | 4,551 of 4,551 |

Measured in December 2026 on a laptop with an Intel i5-13450HX and 16 threads, where Docker may use 11.5 GB. The load generator
ran on the same laptop. The runs took 25, 45 and 15 seconds. A second run with 200 for 15 seconds had 95% within 133 ms.

At the limit, the API uses one full processor core, while PostgreSQL uses 40% and the storage 42% of one. Node runs our code on one core,
so the next step would be a second API process. The batches of the test contain no errors, so it says nothing about the worker.

The batches are small: 2.1 KB on average, because the shop is a small page.
