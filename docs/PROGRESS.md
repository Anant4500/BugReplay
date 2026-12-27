# Progress

## Done

- **M0 Setup:** workspaces, Docker services, first migration, `/health`, a test job in the worker,
  a status page, tests and a CI workflow

## Next

- **M1 Auth:** register, login, refresh with token rotation, logout

## Open points

- The CI workflow has not run yet. It needs a GitHub repository.
- Emails must be normalised (trimmed, lower case) before saving in M1. The unique index is
  case-sensitive.
