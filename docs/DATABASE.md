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

## password_links

One-time links for choosing a password. At most one per person.

| Column       | Notes                                                    |
| ------------ | -------------------------------------------------------- |
| `user_id`    | Primary key, so a new link replaces the old one          |
| `token_hash` | SHA-256 of the secret, unique. The secret is never saved |
| `expires_at` | One hour after asking, or 48 hours after an invitation   |
| `created_at` |                                                          |

The row is deleted when the link is used. The hourly cleanup removes the ones that ended.

## projects

| Column            | Notes                                                                     |
| ----------------- | ------------------------------------------------------------------------- |
| `id`              | UUID version 7                                                            |
| `name`            |                                                                           |
| `public_key`      | Unique. Starts with `pk_`. Public, so it is not hashed                    |
| `allowed_origins` | List of exact origins, written the way browsers send them                 |
| `created_at`      |                                                                           |
| `deleted_at`      | Hidden from this moment. The worker then removes the project and its data |

## project_members

| Column         | Notes                                                                |
| -------------- | -------------------------------------------------------------------- |
| `project_id`   | First half of the primary key. Deleting a project deletes these rows |
| `user_id`      | Second half of the primary key, and indexed for "my projects"        |
| `role`         | `owner` or `member`                                                  |
| `email_alerts` | Whether this person gets emails about errors. On for new owners      |
| `created_at`   |                                                                      |

A partial unique index, `project_members_one_owner_idx`, allows one `owner` per project. Prisma's schema
cannot describe it, so it is written by hand in the migration. A user who is in a project cannot be
deleted, so no project can lose its owner by accident.

## sessions

One row is one visit in one browser tab.

| Column         | Notes                                                                         |
| -------------- | ----------------------------------------------------------------------------- |
| `id`           | UUID, created by the SDK                                                      |
| `project_id`   | The first project that used the id. A project with sessions cannot be deleted |
| `started_at`   | Server time of the first batch                                                |
| `last_seen_at` | Server time of the latest batch                                               |
| `start_url`    | First page, cleaned by the SDK                                                |
| `browser`      | Short name, such as "Chrome on Windows"                                       |
| `deleted_at`   | Hidden from this moment. Set by the owner, or by the cleanup after 14 days    |
| `purged_at`    | When the files and data were removed. The empty row goes a day later          |

The index on `project_id`, `started_at` and `id` matches the order of the recordings list.

## chunks

One row is one saved batch.

| Column       | Notes                                                                   |
| ------------ | ----------------------------------------------------------------------- |
| `session_id` | First half of the primary key                                           |
| `seq`        | Second half. The batch's number, from 0 to 4,999                        |
| `s3_key`     | Name of the file in S3                                                  |
| `bytes`      | Size of the file, compressed                                            |
| `started_at` | Time of its first event, by the visitor's clock                         |
| `activity`   | Number of actions in each second after that. For the strips in the list |

## error_groups

One row is one bug in one project.

| Column                          | Notes                                                       |
| ------------------------------- | ----------------------------------------------------------- |
| `id`                            | UUID version 7                                              |
| `project_id`, `fingerprint`     | Unique together, so a bug has one group                     |
| `type`, `message`, `stack`      | From the first error of the group                           |
| `count`                         | How often it happened. Changed together with `error_events` |
| `status`                        | `open`, `resolved` or `ignored`                             |
| `first_seen_at`, `last_seen_at` | Server times                                                |

## error_events

One row is one time that an error happened.

| Column                          | Notes                                                     |
| ------------------------------- | --------------------------------------------------------- |
| `session_id`, `seq`, `position` | Primary key: the recording, the batch and the place in it |
| `group_id`                      |                                                           |
| `occurred_at`                   | The visitor's clock, to find the moment in the recording  |
| `received_at`                   | The server's clock, for sorting                           |

## alerts

One row is one email text that has to be sent about an error.

| Column              | Notes                                                                    |
| ------------------- | ------------------------------------------------------------------------ |
| `group_id`          | The error. Deleting it deletes its alerts                                |
| `reason`            | `new` or `returned`                                                      |
| `session_id`, `seq` | The batch that caused it, so a repeated job finds alerts that still wait |
| `created_at`        | Also used for the limit per hour                                         |
| `finished_at`       | Empty until everyone has got the email                                   |

## alert_deliveries

One row is one email that the mail server accepted. The primary key is `alert_id` and `user_id`.

## shares

One row is a link that shows one recording to people without an account.

| Column                        | Notes                                                               |
| ----------------------------- | ------------------------------------------------------------------- |
| `session_id`                  | Primary key, so a recording has one link at most                    |
| `project_id`, `created_by_id` | The creator's membership. If it ends, the database deletes the link |
| `token_hash`                  | SHA-256 of the secret, unique. The secret itself is never saved     |
| `expires_at`                  | Checked for every request. The cleanup removes old rows             |

## Files in S3

`projects/<project id>/sessions/<session id>/<seq>.json.gz`

Each file is one batch as gzip, in the format of [INGEST.md](INGEST.md). Files are never changed.

## About logins

Logging out deletes the row in `refresh_tokens`. Rows that expire without a logout are removed by the hourly cleanup.
