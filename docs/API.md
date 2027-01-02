# API

The base URL is `http://localhost:4000` in development. Bodies are JSON.

## Errors

```json
{ "error": "Text for the user", "code": "invalid_input", "fields": { "email": "…" } }
```

`code` and `fields` appear only when they apply.

| Status | Code                  | Meaning                                                |
| ------ | --------------------- | ------------------------------------------------------ |
| 400    | `invalid_input`       | The body is broken or a field is not valid             |
| 401    | `invalid_credentials` | The email or password is wrong                         |
| 401    | `not_authenticated`   | Not logged in, or the login has ended                  |
| 400    | `wrong_password`      | The current password is not right                      |
| 400    | `link_expired`        | A one-time link was used, replaced or is too old       |
| 403    | `wrong_origin`        | The request did not come from the dashboard            |
| 403    | `registration_closed` | Accounts are created by the person who runs the server |
| 409    | `email_taken`         | An account with this email exists                      |
| 403    | `owner_only`          | Members can view a project but not change it           |
| 404    | `not_found`           | No such project or member, or no access to it          |
| 404    | `user_not_found`      | No account uses this email                             |
| 409    | `already_member`      | This person is already in the project                  |
| 409    | `cannot_remove_owner` | The owner cannot leave or be removed                   |
| 409    | `project_limit`       | The user already owns 20 projects                      |
| 413    | `invalid_input`       | The body is too large                                  |
| 429    | `rate_limited`        | Too many attempts. See the `Retry-After` header        |
| 500    | none                  | Unexpected problem. Details are only in the log        |

## Accounts

Every `POST` needs the dashboard's `Origin` header, which browsers send automatically.

| Method and path                  | Needs                                          | Success                                                   |
| -------------------------------- | ---------------------------------------------- | --------------------------------------------------------- |
| `POST /api/auth/register`        | Email, password                                | 201 with login data                                       |
| `POST /api/auth/login`           | Email, password                                | 200 with login data                                       |
| `POST /api/auth/refresh`         | Refresh cookie                                 | 200 with new login data                                   |
| `POST /api/auth/logout`          | Refresh cookie                                 | 204, also when not logged in                              |
| `GET /api/auth/me`               | Access token                                   | 200 with the user                                         |
| `POST /api/auth/password`        | Access token, `currentPassword`, `newPassword` | 200 with new login data. Every other device is logged out |
| `POST /api/auth/password/forgot` | Email                                          | 202, whether there is an account or not                   |
| `POST /api/auth/password/reset`  | `token` of a one-time link, `password`         | 200 with login data. Every device is logged out           |

Login data is `{ "accessToken": "…", "user": { "id": "…", "email": "…" } }`. The response also sets the
refresh cookie. Send the access token as `Authorization: Bearer <token>`.

A password needs at least 10 characters and at most 72 bytes.

## Projects

Every route needs an access token. Someone who is not a member gets the same 404 as for a project that
does not exist.

| Method and path                            | Who                          | Success                                                                              |
| ------------------------------------------ | ---------------------------- | ------------------------------------------------------------------------------------ |
| `GET /api/projects`                        | Any user                     | 200, `{ "projects": [] }`                                                            |
| `POST /api/projects`                       | Any user                     | 201 with the project                                                                 |
| `GET /api/projects/:id`                    | Members                      | 200 with the project                                                                 |
| `PATCH /api/projects/:id`                  | Owner                        | 200 with the project                                                                 |
| `GET /api/projects/:id/overview`           | Every member                 | 200 with the last 14 days, open and new errors. `timeZone` decides when a day starts |
| `DELETE /api/projects/:id`                 | Owner                        | 204. The data is removed in the background                                           |
| `PATCH /api/projects/:id/alerts`           | Every member, for themselves | 200 with the project                                                                 |
| `POST /api/projects/:id/rotate-key`        | Owner                        | 200 with the project                                                                 |
| `POST /api/projects/:id/members`           | Owner                        | 201 with the project                                                                 |
| `DELETE /api/projects/:id/members/:userId` | Owner, or members themselves | 204                                                                                  |

- Create takes `{ "name": "My shop" }`.
- Change takes `name`, `allowedOrigins`, or both. `allowedOrigins` replaces the whole list.
- Add a member takes `{ "email": "…" }`. The person must already have an account.

A project looks like this:

```json
{
  "id": "…",
  "name": "My shop",
  "role": "owner",
  "publicKey": "pk_…",
  "allowedOrigins": ["https://shop.example.com"],
  "members": [{ "userId": "…", "email": "ana@example.com", "role": "owner" }]
}
```

`role` is the role of the user who asked.

An allowed origin is a full `https` address without a path. Only localhost may use `http`, and
wildcards are refused. Limits: 20 projects per owner, 20 origins per project, and 30 attempts to add
a member per hour.

## Recordings

Only members can use these routes. Everyone else gets the same 404 as for something that does not exist.

| Method and path                  | Success                                                          |
| -------------------------------- | ---------------------------------------------------------------- |
| `GET /api/projects/:id/sessions` | 200 with up to 25 recordings, newest first                       |
| `GET /api/sessions/:id`          | 200 with one recording and its `projectId`                       |
| `GET /api/sessions/:id/chunks`   | 200 with up to 200 download links, in recorded order             |
| `DELETE /api/sessions/:id`       | 204, only for the owner. The files are removed in the background |

The list accepts `from` (a date), `search` (part of the first page's address) and `cursor` (the
`nextCursor` of the previous page). The chunks accept `after` (the previous `nextAfter`). Both next values
are `null` at the end.

Download links work for five minutes and need no login.

## Errors

Every member can use these routes. Everyone else gets a 404.

| Method and path                | Success                                                |
| ------------------------------ | ------------------------------------------------------ |
| `GET /api/projects/:id/errors` | 200 with up to 25 errors, the latest first             |
| `GET /api/errors/:id`          | 200 with one error, its stack and the latest 20 visits |
| `PATCH /api/errors/:id`        | 200 with the changed error                             |

The list accepts `status` (`open`, `resolved` or `ignored`) and `cursor`. The change takes
`{ "status": "resolved" }`.

## Sharing

| Method and path                  | Who                       | Success                                                                 |
| -------------------------------- | ------------------------- | ----------------------------------------------------------------------- |
| `POST /api/sessions/:id/share`   | Every member              | 201 with the secret, once. It replaces an earlier link                  |
| `DELETE /api/sessions/:id/share` | Every member              | 204, also if there was no link                                          |
| `GET /api/shared`                | Anyone with a link        | 200 with the recording's details                                        |
| `GET /api/shared/chunks`         | Anyone with a link        | 200 with download links, like for members                               |
| `POST /api/demo/replay`          | Visitors of the demo shop | 201 with the secret of a link for one day. Takes `{ "sessionId": "…" }` |

Creating takes `{ "days": 7 }` with 1, 7 or 14, but a link never outlives its recording. The last two routes need the header
`Authorization: Share <secret>`. A link that ended, was stopped or never existed gets the same 404.

## Ingest

`POST /ingest/v1/batch` receives recordings from the SDK. See [INGEST.md](INGEST.md).

## Health

`GET /health` returns 200 when PostgreSQL, Redis and S3 respond, or 503 with the failing service
marked `down`.
