# API

The base URL is `http://localhost:4000` in development. Bodies are JSON.

## Errors

```json
{ "error": "Text for the user", "code": "invalid_input", "fields": { "email": "…" } }
```

`code` and `fields` appear only when they apply.

| Status | Code                  | Meaning                                         |
| ------ | --------------------- | ----------------------------------------------- |
| 400    | `invalid_input`       | The body is broken or a field is not valid      |
| 401    | `invalid_credentials` | The email or password is wrong                  |
| 401    | `not_authenticated`   | Not logged in, or the login has ended           |
| 403    | `wrong_origin`        | The request did not come from the dashboard     |
| 409    | `email_taken`         | An account with this email exists               |
| 413    | `invalid_input`       | The body is larger than 10 KB                   |
| 429    | `rate_limited`        | Too many attempts. See the `Retry-After` header |
| 500    | none                  | Unexpected problem. Details are only in the log |

## Accounts

Every `POST` needs the dashboard's `Origin` header, which browsers send automatically.

| Method and path           | Needs           | Success                      |
| ------------------------- | --------------- | ---------------------------- |
| `POST /api/auth/register` | Email, password | 201 with login data          |
| `POST /api/auth/login`    | Email, password | 200 with login data          |
| `POST /api/auth/refresh`  | Refresh cookie  | 200 with new login data      |
| `POST /api/auth/logout`   | Refresh cookie  | 204, also when not logged in |
| `GET /api/auth/me`        | Access token    | 200 with the user            |

Login data is `{ "accessToken": "…", "user": { "id": "…", "email": "…" } }`. The response also sets the
refresh cookie. Send the access token as `Authorization: Bearer <token>`.

A password needs at least 10 characters and at most 72 bytes.

## Health

`GET /health` returns 200 when PostgreSQL, Redis and S3 respond, or 503 with the failing service
marked `down`.
