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

## projects

| Column            | Notes                                                     |
| ----------------- | --------------------------------------------------------- |
| `id`              | UUID version 7                                            |
| `name`            |                                                           |
| `public_key`      | Unique. Starts with `pk_`. Public, so it is not hashed    |
| `allowed_origins` | List of exact origins, written the way browsers send them |
| `created_at`      |                                                           |

## project_members

| Column       | Notes                                                                |
| ------------ | -------------------------------------------------------------------- |
| `project_id` | First half of the primary key. Deleting a project deletes these rows |
| `user_id`    | Second half of the primary key, and indexed for "my projects"        |
| `role`       | `owner` or `member`                                                  |
| `created_at` |                                                                      |

A partial unique index, `project_members_one_owner_idx`, allows one `owner` per project. Prisma's schema
cannot describe it, so it is written by hand in the migration. A user who is in a project cannot be
deleted, so no project can lose its owner by accident.

## About logins

Logging out deletes the row in `refresh_tokens`. Rows that expire without a logout stay until the cleanup job is built in M10.
