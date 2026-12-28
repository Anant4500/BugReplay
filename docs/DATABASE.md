# Database

The schema is in `packages/db/prisma/schema.prisma`. It changes only through migrations.

## users

| Column          | Notes                                        |
| --------------- | -------------------------------------------- |
| `id`            | UUID version 7                               |
| `email`         | Unique. Trimmed and lowercased before saving |
| `password_hash` | bcrypt, cost 12                              |
| `created_at`    |                                              |

## refresh_tokens

One row is one login on one device.

| Column       | Notes                                                    |
| ------------ | -------------------------------------------------------- |
| `id`         | Identifies the login. It is the first half of the cookie |
| `user_id`    | Indexed. Deleting a user deletes their logins            |
| `token_hash` | SHA-256 of the current secret. Replaced on each refresh  |
| `expires_at` | Seven days after the last refresh                        |
| `created_at` | When the user logged in                                  |

Logging out deletes the row. Rows that expire without a logout stay until the cleanup job is built in M10.
