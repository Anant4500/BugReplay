# Product requirements

BugReplay helps a developer see what a user did before a bug. It is a small version of tools like
LogRocket and Sentry, built to be fully understood and explained.

## Problems and answers

| Problem                           | Answer                                         |
| --------------------------------- | ---------------------------------------------- |
| "It does not work on my phone"    | Replay shows the exact steps                   |
| The same error reported 500 times | Errors are grouped by fingerprint              |
| Nobody notices a new bug          | Email alert for each new group                 |
| Recordings can leak private data  | Masking happens in the browser, before sending |
| Recordings are large              | Batched, compressed and stored in S3           |

## Features

1. Accounts, projects, members, project keys and allowed origins
2. An SDK that records, masks, batches and sends page events
3. A public ingest endpoint with limits and validation
4. Session replay with a timeline, console panel and network panel
5. Error grouping, with email alerts for new or returning errors
6. Expiring, revocable share links
7. Data deletion, with 14-day retention
8. A deliberately broken demo shop where visitors can watch their own replay

## Out of scope

- Mobile SDK
- Canvas or video capture
- Billing
- Recording request or response bodies, headers or cookies
