# Progress

## Done

- **M0 Setup:** workspaces, Docker services, first migration, `/health`, a test job in the worker,
  a status page, tests and a CI workflow that passes on GitHub
- **M1 Auth:** register, login, refresh with token rotation, logout, rate limits, login and
  register pages. The status page moved to `/status`
- **M2 Projects:** projects, one owner and members, project keys that can be replaced, allowed
  origins, and the project pages
- **M3 SDK:** recording with masking, error, console and request capture, sessions, batching, retries,
  a playground, and tests in a real browser

## Next

- **M4 Ingest:** the public endpoint that receives batches, with limits and validation

## Open points

- The SDK sends to a test server until M4. The batch format is `ingestBatchSchema` in
  `packages/shared`, and the key is in the address (`?key=`).
- `allowed_origins` is saved but not enforced until M4.
- The SDK has no published build yet. That and npm belong to M12.
- Projects cannot be deleted yet. That must also delete recordings from S3, so it belongs to M10.
- Expired logins stay in `refresh_tokens` until the cleanup job in M10.
- Set Express's `trust proxy` in M12, or rate limits will treat all users as one.
