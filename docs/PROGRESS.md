# Progress

## Done

- **M0 Setup:** workspaces, Docker services, first migration, `/health`, a test job in the worker,
  a status page, tests and a CI workflow that passes on GitHub
- **M1 Auth:** register, login, refresh with token rotation, logout, rate limits, login and
  register pages, and a home page. The status page moved to `/status`

## Next

- **M2 Projects:** projects, members, project keys and allowed origins

## Open points

- Expired logins stay in `refresh_tokens` until the cleanup job in M10.
- Set Express's `trust proxy` in M12, or rate limits will treat all users as one.
