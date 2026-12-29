# bugreplay-sdk

Records visits to your website, so you can watch what happened before an error. It sends the recordings to your
own [BugReplay](https://github.com/Anant4500/BugReplay) server.

```sh
npm install bugreplay-sdk
```

```ts
import { init } from 'bugreplay-sdk';

init({
  projectKey: 'pk_your_key',
  endpoint: 'https://your-server/ingest/v1/batch',
});
```

Call `init` once, as early as possible. If the law requires consent, call it only after the visitor agrees.

## What it records

The page, clicks, scrolling and mouse movement, uncaught errors, console warnings and errors, and for each request the
method, address, status and duration.

**It never records** what visitors type, passwords, request bodies, headers, cookies, or anything inside
`<div data-private>`. This is removed in the browser, before anything is sent.

Visible text is recorded. If your page shows private data, such as a name or a balance, mark it with `data-private`.

## Options

| Option          | Default             | Meaning                                                    |
| --------------- | ------------------- | ---------------------------------------------------------- |
| `projectKey`    | required            | The public key from the dashboard                          |
| `endpoint`      | required            | Full address of your server's ingest API                   |
| `maskAllInputs` | `true`              | Hide everything visitors type. Passwords are always hidden |
| `blockSelector` | none                | More areas to leave out, besides `[data-private]`          |
| `consoleLevels` | `['warn', 'error']` | Console messages to record                                 |

`init` returns:

- `getSessionId()`: the id of the visit, or `null` if nothing is recorded
- `flush()`: sends everything now. Resolves to `true` when the server has it
- `stop()`: ends the recording

## Good to know

- About 28 KB compressed.
- It never throws into your page. If the server is down, your website does not notice.
- It needs a browser from about 2024 or newer. In an older one it does nothing.
- Canvas, video and frames from other websites are not recorded.

Recording is based on [rrweb](https://github.com/rrweb-io/rrweb). MIT license.
