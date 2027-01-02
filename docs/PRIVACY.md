# Privacy

Private data is removed in the visitor's browser, before anything is stored or sent.

## What is recorded

- The page's structure, styles and visible text
- Clicks, scrolling, mouse movement, and the fact that something was typed
- Uncaught errors, and console warnings and errors
- For each request: method, cleaned address, status and duration

- The number of actions in each second, to draw the strip of a visit

## What is never recorded

- Anything typed. Every value becomes `****`, so even its length is hidden
- Passwords, hidden fields and file names, whatever the settings
- Anything inside `[data-private]` or the website's own `blockSelector`
- Request and response bodies, headers and cookies
- Queries and hashes in page, link and request addresses
- Inline scripts, event handlers and `<meta>` values

## How it works

1. rrweb hides inputs and leaves out private areas while it reads the page.
2. A second pass, `clean-event.ts`, checks every event. It covers what rrweb misses: hidden fields,
   values that were in the HTML before the visitor changed them, and addresses with tokens.
3. Addresses are rebuilt from safe parts only. Path parts that look like an email, a token or a long
   id become `:hidden`.

## What website owners must know

- **Visible text is recorded.** A name or balance printed on the page needs `data-private`.
- **Console and error messages are cleaned by pattern.** Emails, card numbers, tokens and fields such
  as `password` are removed, but a private value in an unusual form can remain.
- **Image and stylesheet addresses keep their query**, because the replay must load them.
- Visitors must be told that they are recorded, and must agree where the law requires it.

In this project, record only the demo shop and test data.

## How long it is kept

| Data                                           | Kept                                     |
| ---------------------------------------------- | ---------------------------------------- |
| Recordings                                     | 14 days, or until the owner deletes them |
| Errors: type, message, stack                   | 90 days after they last happened         |
| Ended sharing links, password links and logins | Until the next hourly cleanup            |
| Files without a recording                      | One day                                  |

A deleted recording disappears at once. Its files and data are removed within minutes. Its id and times stay for one
more day, so that late data from an open page is refused.
