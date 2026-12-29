# SDK

`packages/sdk` records a web page. Its [README](../packages/sdk/README.md) is the page on npm. It is not published yet.

```ts
import { init } from 'bugreplay-sdk';

const bugreplay = init({
  projectKey: 'pk_…',
  endpoint: 'https://api.example.com/ingest/v1/batch',
});
```

Call `init` once, as early as possible. If the law requires consent, call it only after the visitor
agrees. It never throws. If an option is wrong, it prints a warning and records nothing.

## Options

| Option          | Default             | Meaning                                                                                             |
| --------------- | ------------------- | --------------------------------------------------------------------------------------------------- |
| `projectKey`    | required            | The public key from the dashboard                                                                   |
| `endpoint`      | required            | Full address of the ingest API                                                                      |
| `maskAllInputs` | `true`              | Hide everything visitors type. Passwords, hidden fields and file names are hidden even when `false` |
| `blockSelector` | none                | More areas to leave out, besides `[data-private]`                                                   |
| `consoleLevels` | `['warn', 'error']` | Console messages to record                                                                          |

`init` returns:

- `getSessionId()`: the id of the visit, or `null` if nothing is recorded
- `flush()`: sends everything at once. Resolves to `true` when the server has it, or to `false` after 8 seconds
- `stop()`: ends the recording

## How it sends

- The first batch goes out at once, because nothing can be replayed without it. Then every 5 seconds,
  or at 256 KB.
- Batches are compressed and sent one after another. The key is in the address and the type is
  `text/plain`, so the browser needs no preflight request.
- When the page is hidden or closed, the SDK sends what is waiting with `keepalive`. Browsers allow
  about 64 KB for this, so on a very busy page the last seconds can be lost.
- A batch can arrive twice. Both copies are identical and have the same session id and `seq`.

| Answer                         | What the SDK does                                     |
| ------------------------------ | ----------------------------------------------------- |
| 2xx                            | Sends the next batch                                  |
| 408, 429, 5xx or no connection | Tries again after about 1, 2, 4 … up to 30 seconds    |
| 401, 403 or 404                | Stops recording                                       |
| Other 4xx                      | Skips the batch and takes a new full copy of the page |

After two refused batches without an accepted full copy, recording stops. Otherwise a page that is too
large would be sent again and again.

If 2 MB is waiting, new events are dropped. When the server is back, recording continues from a new full
copy of the page. A full copy is also taken every 4 minutes.

## Sessions

A session is one visit in one tab. It continues after a reload and on the next page. A duplicated tab
gets its own. A new session starts after 30 minutes without activity, or after 60 minutes in total.

## Try it

```sh
npm run playground -w bugreplay-sdk
```

This opens a test page and a small server that prints each batch and saves it in
`packages/sdk/playground/recordings`.

To send to the real API, see [INGEST.md](INGEST.md).

## Publish it

```sh
npm run package -w bugreplay-sdk
cd packages/sdk/package
npm publish
```

The first command creates the folder with exactly the files that go to npm: JavaScript, types, README and license. Raise `version` in
`packages/sdk/package.json` before each release, because npm never replaces a published version.

## Limits

- Canvas, video and frames from other websites are not recorded.
- It needs a browser from about 2024 or newer. In an older one it does nothing.
