# Progress

## Done

- **M0 Setup:** workspaces, Docker services, first migration, `/health`, a test job in the worker,
  a status page, tests and a CI workflow that passes on GitHub
- **M1 Auth:** register, login, refresh with token rotation, logout, rate limits, login and
  register pages. The status page moved to `/status`
- **M2 Projects:** projects, one owner and members, project keys that can be replaced, allowed
  origins, and the project pages
- **M3 SDK:** recording with masking, error, console and request capture, sessions, batching, retries,
  a playground, and tests in a real browser
- **M4 Ingest:** the public endpoint with limits, a daily quota, safe decompression and validation, plus
  the code snippet on the project page
- **M5 Storage:** batches in S3, sessions and chunks in PostgreSQL, the recordings list with filters, and
  signed download links
- **M6 Replay:** the player with timeline, speeds and quiet parts, console and network panels, links to a
  moment, and a full test from website to replay
- **M7 Errors:** a queue between API and worker, the fingerprint, grouping, and the errors pages with links to the
  moment in the replay
- **M8 Alerts:** one email for each new error and for a resolved one that returns, with retries, a limit per hour and
  a switch for each member
- **M9 Sharing:** links that show one recording to people without an account, with an end date and a way to stop them
- **M10 Privacy:** deleting recordings and projects, and an hourly cleanup of old data and unused files
- **Design:** one look with light and dark mode, a landing page, a project overview, a strip for every visit, and "What
  happened" with clicks and opened pages
- **M11 Demo:** a shop with three bugs, where visitors watch their own replay without an account

## Next

- **M12 Ship:** load test, AWS, npm, the live link and the README

## Open points

- Errors in recordings from before M7 are not grouped.
- Recordings from before the design step have no strip.
- The SDK has no published build yet. That and npm belong to M12.
- S3's own delete rule, a second safety net, belongs to M12.
- Emails go to Mailpit until a mail provider is chosen in M12.
- Set Express's `trust proxy` in M12, or rate limits will treat all users as one.
