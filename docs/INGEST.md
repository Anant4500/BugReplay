# Ingest

`POST /ingest/v1/batch?key=pk_…&gzip=1` receives one batch from the SDK. Anyone on the internet can call
it, so the checks run from the cheapest to the most expensive.

| Order | Check                                | Refusal                  | What the SDK does |
| ----- | ------------------------------------ | ------------------------ | ----------------- |
| 1     | Requests from this address           | 429 `rate_limited`       | Tries again later |
| 2     | The project key exists               | 401 `invalid_key`        | Stops             |
| 3     | The website is on the project's list | 403 `origin_not_allowed` | Stops             |
| 4     | Requests for this project            | 429 `rate_limited`       | Tries again later |
| 5     | Data and rows for this project today | 403 `daily_limit`        | Stops             |
| 6     | Body size                            | 413                      | Skips the batch   |
| 7     | Size after decompression             | 413 `too_large`          | Skips the batch   |
| 8     | Unzipped data for this project       | 429 `rate_limited`       | Tries again later |
| 9     | Not too many or too deep JSON parts  | 400 `invalid_batch`      | Skips the batch   |
| 10    | Valid gzip, JSON and format          | 400 `invalid_batch`      | Skips the batch   |

A good batch gets `202` with an empty body. If Redis, PostgreSQL or S3 is down, the answer is 500 and the
SDK tries again.

An accepted batch is saved before the answer: first as a file in S3, then as rows in PostgreSQL. If the same
batch arrives again, the answer is 202 and nothing changes. A session id that belongs to another project gets
409 `session_taken`. See [DATABASE.md](DATABASE.md) for the tables and file names.

## Errors

If a saved batch contains errors, the API adds a job to the `errors` queue in Redis. The worker groups them. A failed
job is tried again for about 17 minutes and then kept for a week. See [DECISIONS.md](DECISIONS.md) for the
fingerprint.

## Limits

| Limit                          | Value                                                           |
| ------------------------------ | --------------------------------------------------------------- |
| Requests per address           | 600 a minute                                                    |
| Requests per project           | 3,000 a minute                                                  |
| Data per project               | 500 MB a UTC day, as it arrives                                 |
| Batches and errors per project | 200,000 a UTC day, together. Each becomes a row in the database |
| Unzipped per project           | 200 MB a minute                                                 |
| JSON of one batch              | 300,000 objects and lists, 2,000 levels                         |
| One batch                      | 2 MB as it arrives, 5 MB unzipped                               |
| Parts of one batch             | 20,000 events, 20 errors, 200 requests                          |
| Batches per session            | 5,000                                                           |

They are in `ingest-limits.ts` in `apps/api` and `packages/shared`. The [load test](TESTING.md#load-test)
shows what the server can handle.

## Body

JSON, compressed with gzip when the address contains `gzip=1`. The format is `ingestBatchSchema` in
`packages/shared/src/ingest.ts`.

```json
{
  "sessionId": "a UUID",
  "seq": 3,
  "url": "https://shop.test/cart",
  "events": [{ "type": 3, "timestamp": 1766000000000, "data": {} }],
  "errors": [{ "type": "TypeError", "message": "…", "stack": "…", "at": 1766000000000 }],
  "network": [{ "method": "POST", "url": "…", "status": 500, "ms": 212, "at": 1766000000000 }]
}
```

## Try it with the real API

1. Create a project in the dashboard and allow `http://localhost:5199`.
2. Run this with the project's key:

```sh
npm run playground -w bugreplay-sdk -- pk_…
```
