# Decisions

## M0: Setup

**Prisma lives in `packages/db`, not `apps/api/prisma`.** The handbook puts it in the API, but the
worker also needs the database from M7. A shared package avoids one app importing from another.

**Prisma is pinned to 7.10.1.** The project is designed for Prisma 7. The `prisma` CLI's latest
release is 8, so an unpinned install would mix major versions.

**TypeScript is pinned to 6.0.3.** `typescript-eslint` 8.77 supports versions below 6.1.

**SeaweedFS stands in for S3 locally.** MinIO stopped publishing Docker images. The tests cover
signed URLs and CORS against SeaweedFS. Production uses real S3.

**Apps run on Node; only services run in Docker.** This keeps reloads fast on Windows.

**Integration tests use the Compose services with a separate database and bucket.** They run the
real migrations and never touch development data. CI uses the same Compose file.

**User ids are UUID version 7.** They cannot be guessed by counting, and being time-ordered they
keep the primary key index compact, unlike random version 4 ids.

**Redis uses `noeviction`.** BullMQ stores jobs in Redis, so evicting keys would lose work.

## M1: Accounts and login

**Two tokens.** A short access token is checked without a database query on every request. A longer
refresh token can be ended at any time, because it lives in the database.

**One database row per login, not one per refresh token.** Rotation replaces the hash in that row.
The check and the change are one `UPDATE`, so two requests with the same token cannot both win, and
a logout cannot miss a token that is being created at that moment. The table also stays small.

**A reused refresh token ends the login.** We cannot tell the thief from the real user, so both must
log in again. The dashboard uses a browser lock so that only one tab refreshes at a time.

**SHA-256 for refresh tokens, bcrypt for passwords.** People choose guessable passwords, so checking
a guess must be slow. A token is 32 random bytes, which nobody can guess, so a fast hash is enough.

**Password limit of 72 bytes.** bcrypt ignores the rest, so a longer password is refused instead of
being cut silently.

**Login fails when Redis is down.** Without Redis there is no limit on password guessing.

**Prisma error messages are not logged.** A test showed that they contain the query's values, even
with Prisma's `minimal` error format. The log keeps the error type, code and location.

**`GET /api/auth/me` is an addition to the handbook.** It proves the login check before M2 needs it.

## M2: Projects

**One function decides who may use a project.** `project-access.ts` is used by every project route, and
later by sessions and errors. A check copied into each route would be forgotten somewhere.

**404 for strangers, 403 for members.** A 403 would tell a stranger that the project exists. A member
already knows, so an honest "only the owner can do this" is more useful.

**Membership is not stored in the access token.** The token lives for 15 minutes, so a removed member
would keep access until it ended. One indexed query per request is a small price.

**The owner is a role in `project_members`, not also a column in `projects`.** This differs from the
handbook. Two places could disagree. A partial unique index keeps it to one owner per project.

**The project limit locks the user's row.** Without the lock, several requests at once could all count
19 projects and all create one.

**Origins are saved exactly as browsers send them.** Ingest can then compare plain text, which leaves
no room for tricks such as `https://shop.test.evil.test`.

**Replacing a key has its own route.** The handbook puts it in `PATCH`. A separate route cannot happen
by accident while changing a name.

**Project deletion came with M10.** It must also remove recordings from S3.

## M3: The recording SDK

**A second cleaning pass after rrweb.** Tests showed that rrweb does not mask hidden fields and file
names, and records full page addresses. `clean-event.ts` checks every event before it is stored.

**Masked values have a fixed length.** One star per character would show how long a password is.

**The key is in the address, and the body type is `text/plain`.** Custom headers cause a preflight
request, which is unreliable while a page closes. The key is public, so the address may contain it.

**Closing batches are not compressed.** Compression in the browser is asynchronous, and a closing page
does not wait for it.

**When too much is waiting, new events are dropped, not old ones.** The first batches hold the full
copy of the page. A new full copy is taken when the server is back.

**A duplicated tab is found with a flag in sessionStorage.** The flag is set while a page is open, and a
copied tab copies it too. After a browser crash the flag also stays, so a new session starts.

**Text patterns have limits.** Without them, one unusual console message took 18 seconds to clean and
would have frozen the website.

**Playwright is an addition to the handbook.** Closing pages, compression and duplicated tabs cannot be
tested properly in a simulated browser.

## M4: Ingest

**Checks run from cheap to expensive.** Bad traffic is refused before its body is read or unzipped.

**No cache for the project key.** The dashboard promises that a replaced key stops at once. One indexed
query per batch is the price, to be measured in M12.

**The daily limit answers 403, not 429.** The SDK tries again after a 429, so every open tab would keep
sending all day.

**The SDK stops after two refusals without an accepted copy of the page.** Before this, one tab with a
page that is too large sent 4,418 requests in 7 seconds.

**`gzip=1` in the address decides about decompression, not a header.** Express would unzip by header
without our size cap.

**The structure is counted before `JSON.parse`.** Parsing blocks the whole server. Four kilobytes of gzip
can hold two million brackets, which took about half a second. A quick scan refuses this first. For the
same reason, unzipped data has its own limit for each project and minute.

**Nothing is accepted without Redis.** There would be no limits, and the SDK keeps the data anyway.

## M5: Storage

**The file is stored before the row.** S3 and PostgreSQL cannot share a transaction. A file without a row
is harmless, and the SDK's next attempt adds the row. A row without a file would break the replay.

**The first copy of a batch wins, and S3 decides.** The upload uses `If-None-Match: *`. Nobody can replace a
saved recording, and two copies at the same moment cannot mix.

**A session belongs to the first project that uses its id.** This is checked before the upload and again
inside the transaction.

**The list uses the server's clock.** A visitor's clock can be wrong. The replay uses the recorded times.

**Cursor pages, not page numbers.** New recordings arrive all the time and would shift the pages.

**Only a short browser name is saved.** The full text helps to recognise a person.

**Download links come in parts of 200 and last five minutes.** Links work without a login, so they must
end soon, and a long recording must not run out of time.

## M6: Replay

**Own controls around rrweb's engine.** They fit the panels and the timeline marks, and the ready-made player
would hide the interesting part.

**Recordings are hostile until proven otherwise.** Anyone can send one with a public key. The frame has a
sandbox without scripts, texts are never HTML, and sizes and times are checked before playing.

**After a missing part, playing continues at the next full copy.** Changes applied to the wrong page would
show something that never happened.

**Everything is downloaded before playing, up to 200 MB.** Jumping stays simple. Loading while playing can be
added when recordings get larger.

**The slider works in whole milliseconds.** With larger steps the browser rounded the value, which looked
like the user moving it, and the player jumped away from the end.

**Own skipping of quiet parts.** rrweb's version decides only at an event, so it did nothing when playing
started in the middle of a quiet part.

**The full test uses the production build.** It is what users get. It also allows running the tests next to
`npm run dev`.

## M7: Grouping errors

**The fingerprint uses type, cleaned message, file and function.** Line numbers and the random parts of file
names change with every release. The price: two bugs in one function with the same message are one group, and
Chrome and Firefox can have separate groups for one bug.

**The API adds the job after saving, also for a batch that was already saved.** If adding fails, the SDK sends the
batch again, and the job is added then.

**Errors travel inside the job.** With ids only, the worker would have to download the batch from S3 again.

**Groups are always updated in the same order.** Without it, two jobs could wait for each other.

**The stack is stored once per group, not per event.** This differs from the handbook. It saves space, and made-up
errors cannot fill the database so quickly. For the same reason a project has at most 1,000 groups.

**Links to an error use the visitor's clock.** The recording uses it too, so the moment is exact even if that
clock is wrong.

## M8: Email alerts

**An alert is saved in the same transaction as its error, and sent by another job.** So an alert cannot get lost,
and a slow mail server does not stop the counting. If the worker stops before the sending job is added, the
grouping job runs again and finds the alert.

**An email can arrive twice, but never gets lost.** The worker saves each sent email. If it stops between sending
and saving, that one is sent again.

**At most 10 alerts per project per hour.** Anyone can send made-up errors with the public key.

**Alerts are on for owners and off for members.** Email addresses are not checked, so nobody gets emails that they
did not ask for. Everyone changes only their own setting.

**Text from a recording never becomes a link.** Web addresses are removed and dots are written as `[.]`, because an
attacker could use our emails for phishing.

**Mailpit in development and tests.** The real sending code runs, but nothing reaches real people. A mail provider
follows in M12 and changes only `SMTP_URL` and `MAIL_FROM`.

**`SMTP_URL` uses `127.0.0.1` and not `localhost`.** Nodemailer asks the DNS server for every name, also for
`localhost`. When an answer got lost, sending failed after 5 seconds. With a real mail server, the retries cover this.

## M9: Sharing links

**Only a hash of the secret is saved.** A stolen database opens no links. The price: a link is shown once, and a lost one
must be replaced.

**The secret stands after the "#" and travels in a header.** This differs from the handbook's `/api/shared/:token`.
Addresses are written to logs, and the part after "#" is never sent to a server.

**One link per recording.** The recording's id is the primary key, so it is always clear what is shared.

**A link belongs to the membership of its creator.** When someone leaves the project, the database deletes their links.

**A row and not a signed token (JWT).** A link must stop at once, and a signed token stays valid until its end.

**The link's secret is accepted by two routes only.** It is not a login with fewer rights, where one forgotten check would
be a leak.

## M10: Deleting and cleanup

**Mark, then files, then rows.** PostgreSQL and S3 cannot share a transaction. The mark hides the data at once. The rows go last,
because only they know which files exist.

**A deleted recording keeps an almost empty row for one day.** The visitor's page may still send batches, and without the
row they would create the recording again.

**The hourly cleanup looks for marks too.** A delete job that is lost costs time, but nothing is forgotten.

**Files without a row are removed after a day.** New ones are normal, because the row follows the file. Names that are
not ours are never touched. The bucket and the database belong together: with a wrong database, all files would look unused.

**Errors stay when their recording is deleted.** They describe the program and not a person. They go 90 days after they
last happened.

**Sharing links last 14 days at most.** M9 offered 30, but no recording exists that long.

**The storage code is its own package.** The API and the worker both need it.

## Design

**The only strong colour is the bug.** Red marks only what broke. Everything else is black, white and grey.

**Colours have names, and all of them are in `apps/web/src/index.css`.** Tailwind's own colours are switched off. Each name has a
light and a dark value, so no page contains code for dark mode.

**Activity is counted when a batch is saved.** A list of 25 visits could otherwise need thousands of files from S3. Only the number of actions
per second is saved. Recordings from before have no strip.

**The timeline is a normal slider under the strip of bars.** Keyboard, touch and screen readers work without extra code.

**New visitors see the landing page without waiting for the API.** The browser remembers after a login that one may exist. This is only a hint and gives no access.

**Fonts are part of the project.** No other company learns who opens the dashboard.

**No component library.** The app needs few components, and each one is small.

## M11: Demo shop

**Visitors exchange the id of their visit for a sharing link.** The id is random, and the route works only for the project in
`DEMO_PROJECT_KEY`. Without this setting, the route does not exist. Whoever learns an id can watch that visit, which is fine for invented data only.

**The shop opens a page of the dashboard, and that page asks the API.** So the API allows no other website than before.

**The shop is a separate website and uses the SDK like a customer.** Nothing is downloaded or recorded before the visitor agrees.

**`flush()` is part of the SDK.** Otherwise the replay would open before the last five seconds have arrived.

**The bugs are marked and stand in `src/bugs`.** Each one is built into its own file and not minified, so the replay names the broken file.

## M12: Going online

**One server with Docker Compose, and no Kubernetes.** The whole product needs about 350 MB of memory when nobody uses it. One file describes it,
and it runs the same way on a laptop and with every provider. The price: while the server restarts, everything is offline.

**The server fetches releases itself.** GitHub publishes images, and the server looks for a new one every five minutes. So GitHub
holds no key to the server, and a stolen GitHub account cannot log in there.

**A release is started by hand and needs passed tests.** Not every pushed commit should go online.

**One image for the API and the worker.** They share almost all code, and can never run in two different versions.

**Node runs the TypeScript files directly.** There is no build step for the server, so the line numbers in errors are right.

**Addresses are not part of the web image.** Caddy answers `/config.js` with the addresses of the installation. The same
image works on a laptop and online.

**Everything uses one main address.** Pages and API share it, so the login cookie is never sent across websites, and no CORS is needed.
Only the shop and the files have their own names.

**The API trusts exactly one proxy.** With zero, all visitors would share one limit. With "all", anyone could invent an address.

**Several projects can share the server.** Then a separate web server, the door, has the ports and certificates, and BugReplay opens no
port at all. The API then trusts two proxies, and our own web server believes only the door's address.

**Every part has a maximum for memory.** A mistake in one project must not stop the others.

**Creating accounts is closed online.** A public demo with open registration would store data of strangers. The person who runs the
server creates accounts with a command.

**An invitation is a one-time link, and not a list of allowed emails.** With a list, whoever registers first with such an email gets the
account. The link proves that the right person received it. It also works without a mail server.

**Invitations and forgotten passwords use the same link.** Both mean: this person may choose a password once.

**The worker makes the link for an email, and not the API.** So its secret is never in the queue, and the API answers the same for
every email, after the same time.

**A new password ends every login.** People often change it because someone else may know it.

**Batches and errors are counted per day, not only bytes.** Each one is a row in the database, however small it is.

**Strips are read with our own SQL.** Prisma's `take` inside a list loads every row and cuts afterwards. In a test with invented
visits, opening the list needed 433 MB of memory. Now it needs 36 MB.

**Storage deletes files after 16 days itself.** Our cleanup does it after 14. The rule matters only if the cleanup is broken.

**Recordings are not part of the backup.** They are deleted after 14 days anyway, and would make every copy large.

**The npm package gets its own `package.json`.** Inside the repository, packages use the TypeScript source. The published one needs JavaScript,
types, and none of our private packages.

**The shared limits belong to the SDK's file in the demo shop.** In two files that import each other, the SDK started before its limits had a value,
and sent nothing until the page closed. A test now checks that the first batch arrives while the page is open.
