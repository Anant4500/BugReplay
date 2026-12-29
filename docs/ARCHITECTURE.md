# Architecture

This describes the full design. [PROGRESS.md](PROGRESS.md) says which parts exist today.

```mermaid
flowchart TD
  SDK[Website + BugReplay SDK] -->|gzip batches + project key| API[Express API]
  WEB[React dashboard] -->|JWT| API
  API --> S3[(S3: event chunks)]
  API --> PG[(PostgreSQL: projects, sessions, errors)]
  API --> REDIS[(Redis: queues, rate limits, cache)]
  REDIS --> WORKER[BullMQ worker]
  WORKER --> PG
  WORKER --> MAIL[Email]
  WORKER -->|delete old files| S3
  S3 -.->|signed URLs| WEB
```

## Folders

| Folder             | Purpose                                           | Added in |
| ------------------ | ------------------------------------------------- | -------- |
| `apps/api`         | HTTP API, one folder per feature in `src/modules` | M0       |
| `apps/worker`      | Background jobs                                   | M0       |
| `apps/web`         | Dashboard                                         | M0       |
| `packages/db`      | Prisma schema, migrations and client              | M0       |
| `packages/shared`  | Zod schemas and types used by several apps        | M0       |
| `packages/storage` | Files in S3, for the API and the worker           | M10      |
| `packages/sdk`     | Recorder, masking and transport                   | M3       |
| `apps/demo-shop`   | A shop that is broken on purpose                  | M11      |

Packages export their TypeScript source directly, so there is no build step between them.

Online, all parts run on one server behind Caddy. See [DEPLOYMENT.md](DEPLOYMENT.md).

## Layer rules

| Layer   | Does                     | Must not                         |
| ------- | ------------------------ | -------------------------------- |
| Route   | Parse, validate, respond | Query the database directly      |
| Service | Business rules           | Know about `req` or `res`        |
| Worker  | Slow or retried work     | Assume a job runs only once      |
| SDK     | Record, mask, send       | Ever crash or slow the host site |

## Health check

`GET /health` checks PostgreSQL, Redis and S3 at the same time, with a two-second limit each. It
returns 200 when all respond, or 503 with the failing service marked `down`. The body never
includes the reason, because the endpoint is public.
