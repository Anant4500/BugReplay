# Security

## Login

| Threat                                       | Protection                                                                                      |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| The database is stolen                       | Passwords are bcrypt hashes. Refresh tokens are stored only as hashes                           |
| A script on the page looks for tokens        | The refresh cookie is `HttpOnly`. The access token is only in memory                            |
| A refresh token is stolen                    | Each works once. Reusing an old one ends that login                                             |
| An access token is stolen                    | It works for 15 minutes at most                                                                 |
| A changed or forged access token             | Signature, algorithm, issuer and audience are all checked                                       |
| Another website sends a request              | `SameSite=Strict` cookie, plus an exact `Origin` check on every auth `POST`                     |
| Guessing passwords                           | 10 failures per account and address, and 50 per address, in 15 minutes                          |
| Finding out who has an account by logging in | Same message and similar time for a wrong password and unknown email                            |
| Secrets in logs                              | Request bodies are never logged. Prisma's messages are hidden, because they repeat query values |

If Redis is down, login attempts are refused. Allowing them would remove the limit on guessing.

## Projects

| Threat                                              | Protection                                                                |
| --------------------------------------------------- | ------------------------------------------------------------------------- |
| Opening someone else's project by its id            | One membership check that every project route uses                        |
| Testing which project ids exist                     | A stranger gets the same 404 for a private and a missing project          |
| A member changing settings                          | Owner check in the service, not only hidden buttons                       |
| A removed member keeps access                       | Membership is read from the database on every request, not from the token |
| Setting fields that are not allowed                 | Unknown fields, such as `publicKey` or `role`, are refused                |
| Seeing the previous user's data in a shared browser | Each user gets a separate data cache in the dashboard                     |

The project key is public by design. Allowed origins, limits and quotas protect ingest from M4 on.

## Ingest

| Threat                               | Protection                                                                   |
| ------------------------------------ | ---------------------------------------------------------------------------- |
| Another website uses a project's key | Exact list of allowed origins                                                |
| A script fakes the `Origin` header   | Limits per address, per project and per day                                  |
| A gzip bomb or huge body             | 2 MB as it arrives, and decompression stops at 5 MB                          |
| Harmful or strange input             | Strict format, limits on the number of parts, no values in messages or logs  |
| Small JSON that blocks the server    | Brackets are counted before parsing, and unzipped data is limited per minute |
| One project slows down the others    | Its own request and daily limits                                             |
| Someone searches for valid keys      | Wrong keys count for the address limit. Keys have 144 random bits            |

## Recordings

| Threat                            | Protection                                                         |
| --------------------------------- | ------------------------------------------------------------------ |
| Opening a recording by its id     | The query only finds recordings in the user's own projects         |
| Replacing a saved recording       | Files are written once, and S3 refuses a second write              |
| Another project adds to a session | A session belongs to the first project that used its id            |
| Files are found without the API   | The bucket is private. Links are signed and end after five minutes |

## Errors

| Threat                                   | Protection                                             |
| ---------------------------------------- | ------------------------------------------------------ |
| Opening or changing an error by its id   | The query only finds errors in the user's own projects |
| Made-up errors fill the database         | At most 1,000 groups per project, and events are small |
| Data from recordings in the worker's log | Only the job's id and the kind of problem are logged   |

## Emails

| Threat                                | Protection                                                             |
| ------------------------------------- | ---------------------------------------------------------------------- |
| Phishing through a made-up error      | Web addresses are removed, HTML is escaped, the only links are our own |
| A flood of emails                     | At most 10 alerts per project per hour                                 |
| Extra recipients through a line break | Line breaks are removed from every text                                |
| Emails to people who did not ask      | Off for new members, and nobody can switch them on for others          |
| Addresses in the worker's log         | Only the number of failed emails is logged                             |

## Replay

| Threat                                     | Protection                                               |
| ------------------------------------------ | -------------------------------------------------------- |
| Scripts inside a recording                 | The iframe's sandbox does not allow scripts              |
| HTML inside messages, errors and addresses | React shows them as text                                 |
| Nonsense that breaks the player            | Sizes and times are checked, and errors are caught       |
| Very large recordings                      | At most 200 MB is loaded, and the panels show 1,000 rows |
| The recorded website learns our addresses  | Images are requested without a referrer                  |

## Sharing

| Threat                                 | Protection                                                        |
| -------------------------------------- | ----------------------------------------------------------------- |
| Guessing a link                        | 32 random bytes, and a limit on requests                          |
| A stolen database                      | It contains only hashes, which open nothing                       |
| The secret in a log                    | It is never part of an address, and the API does not log headers  |
| Reaching more than one recording       | The secret works on two routes and leads to exactly one recording |
| A former member keeps access by a link | Their links are deleted with their membership                     |

## Demo shop

| Threat                          | Protection                                                             |
| ------------------------------- | ---------------------------------------------------------------------- |
| Opening someone else's visit    | Ids are random, and only visits of the demo project are accepted       |
| Learning which recordings exist | Every refusal gives the same answer                                    |
| Asking without end              | 30 replays per address in 15 minutes                                   |
| Visitors type real data         | No payment fields, no address is sent, and typed text is always hidden |

## Deleting

| Threat                              | Protection                                                          |
| ----------------------------------- | ------------------------------------------------------------------- |
| Someone deletes what is not theirs  | Only the owner can delete, and strangers get a 404                  |
| Private files stay behind           | Rows go only after the files, and the cleanup looks for leftovers   |
| A deleted recording comes back      | Late batches for it are ignored                                     |
| A mistake in a job deletes too much | Nothing goes without its mark, and a folder's name is checked first |

## Known limits

- After a link is stopped, files that were already requested can be downloaded for up to five minutes, and what a
  browser has loaded stays there.
- Whoever gets a link can pass it on. Only an end date and "Stop sharing" limit that.

- Images and fonts load from the recorded website, which can see the request and may no longer have them.

- A download link that was already given out works until its five minutes end, also for a removed member.

- With a project's key and a faked `Origin`, someone can send false recordings until the daily limit
  stops the project for that day. Replacing the key ends it.

- Adding a member shows whether an email has an account. It is limited to 30 attempts per hour.
- A person is added to a project without being asked, but can leave it.
- If the owner edits a project in two tabs at once, the last change wins.
- After logout, a copied access token works until its 15 minutes end.
- Registration says when an email is taken, so it can reveal who has an account. Hiding this needs
  email verification, which is out of scope.
- A script that runs inside the dashboard could still act as the user while the page is open.
- Behind a proxy, Express must be told to trust it. Otherwise all users share one rate limit. This
  belongs to deployment (M12).
- Safari does not store `Secure` cookies from `http://localhost`, so use Chrome or Firefox in
  development.
- The secret in `.env.example` is public. Production needs its own long random value.
