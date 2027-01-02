# Security

## Login

| Threat                                              | Protection                                                                                                             |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| The database is stolen                              | Passwords are bcrypt hashes. Refresh tokens are stored only as hashes                                                  |
| A script on the page looks for tokens               | The refresh cookie is `HttpOnly`. The access token is only in memory                                                   |
| A refresh token is stolen                           | Each works once. Reusing an old one ends that login                                                                    |
| An access token is stolen                           | It works for 15 minutes at most                                                                                        |
| A changed or forged access token                    | Signature, algorithm, issuer and audience are all checked                                                              |
| Another website sends a request                     | `SameSite=Strict` cookie, plus an exact `Origin` check on every auth `POST`                                            |
| Changing the password at an unlocked computer       | Needs the current password, with 10 attempts in 15 minutes                                                             |
| Someone else knows the password                     | A new password ends every login on every device                                                                        |
| Guessing or stealing a one-time link                | 32 random bytes, saved only as a hash. It works once, for one hour, and is never part of an address that a server sees |
| Finding out who has an account by "Forgot password" | The same answer for every email. Only the worker looks, later                                                          |
| Flooding a mailbox with links                       | 5 per hour for one email, whoever asks                                                                                 |
| Taking an invited person's account                  | Knowing the email is not enough. The account needs the one-time link                                                   |
| Guessing passwords                                  | 10 failures per account and address, and 50 per address, in 15 minutes                                                 |
| Finding out who has an account by logging in        | Same message and similar time for a wrong password and unknown email                                                   |
| Secrets in logs                                     | Request bodies are never logged. Prisma's messages are hidden, because they repeat query values                        |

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

| Threat                                                          | Protection                                                                                  |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Opening a recording by its id                                   | The query only finds recordings in the user's own projects                                  |
| Replacing a saved recording                                     | Files are written once, and S3 refuses a second write                                       |
| Another project adds to a session                               | A session belongs to the first project that used its id                                     |
| Files are found without the API                                 | The bucket is private. Links are signed and end after five minutes                          |
| Millions of tiny batches fill the database                      | 200,000 batches and errors per project and day                                              |
| Made-up visits with thousands of parts fill the server's memory | The list reads a limited number of parts for each visit, and the database applies the limit |
| A file stays because its id was written in capital letters      | File names always use small letters                                                         |
| A file of a stranger is opened in the browser                   | It has its own address, no script may run there, and its type is not guessed                |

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

## Server

| Threat                                             | Protection                                                                               |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Reaching the database or Redis                     | Only Caddy has open ports. The rest is in Docker's own network                           |
| A broken-in container                              | No root user, no extra rights, and its files cannot be changed                           |
| A script from elsewhere runs in our pages          | The content security policy allows scripts only from our own address                     |
| Someone puts our pages into theirs                 | `frame-ancestors 'none'`                                                                 |
| Inventing an address to avoid the limits           | Caddy replaces the header, and the API trusts only Caddy                                 |
| An action in the workflows is changed by its owner | Each one is fixed to an exact commit. Dependabot proposes new ones                       |
| A stolen GitHub account logs in                    | GitHub has no key to the server. It could still release a harmful version, so use 2FA    |
| Secrets in Git or in an image                      | They exist only in `.env` on the server. The image is built from a list of allowed files |
| Weak secrets                                       | `setup.sh` creates random ones with 256 bits, readable only by their owner               |
| Losing the database                                | A copy every day for seven days. Bringing one back was tested                            |

## Checking every route

`routes.test.ts` lists every route and says whether it needs a login. A new route fails the test until someone adds it, and each
one with a login is tried without a token, with a false one, with a sharing link and with only the cookie.

## Known limits

- Whoever can read a person's mailbox can take over the account with "Forgot password". A second factor would help and does not
  exist.
- `package.json` replaces two packages inside Prisma's command line tool (`overrides`) by fixed versions. Remove this when Prisma
  brings them itself.

- Backups on the same server are lost together with it. Someone must fetch a copy.

- After a link is stopped, files that were already requested can be downloaded for up to five minutes, and what a
  browser has loaded stays there.
- Whoever gets a link can pass it on. Only an end date and "Stop sharing" limit that.

- Images and fonts load from the recorded website, which can see the request and may no longer have them.

- A download link that was already given out works until its five minutes end, also for a removed member.

- With a project's key and a faked `Origin`, someone can send false recordings until a daily limit
  stops the project for that day. Replacing the key ends it.

- Adding a member shows whether an email has an account. It is limited to 30 attempts per hour.
- A person is added to a project without being asked, but can leave it.
- If the owner edits a project in two tabs at once, the last change wins.
- After logout, a copied access token works until its 15 minutes end.
- Registration says when an email is taken, so it can reveal who has an account. Hiding this needs
  email verification, which is out of scope.
- A script that runs inside the dashboard could still act as the user while the page is open.
- The content security policy allows styles, images and fonts from everywhere, because recordings need them.
- Safari does not store `Secure` cookies from `http://localhost`, so use Chrome or Firefox in
  development.
- The secrets in `.env.example` and `deploy/local.env` are public. `setup.sh` creates new ones for a server.
