import type { Email } from '../alerts/mailer.ts';

/** The link is made by us, so nothing in this email comes from a stranger. */
export function createPasswordEmail(url: string): Email {
  const ignore =
    'If you did not ask for this, you can ignore this email. Your password stays the same.';
  const text = [
    'Choose a new password for BugReplay:',
    '',
    url,
    '',
    'The link works once, for one hour.',
    ignore,
  ].join('\n');
  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#f5f6f8;color:#14171f;font:16px/1.5 system-ui,sans-serif">
    <div style="max-width:560px;padding:24px;background:#ffffff;border:1px solid #e2e5ea;border-radius:10px">
      <p style="margin:0;font-size:18px;font-weight:600">Choose a new password</p>
      <p style="margin:8px 0 0;color:#596070">The link works once, for one hour.</p>
      <p style="margin:24px 0 0"><a href="${url}" style="display:inline-block;padding:10px 16px;border-radius:7px;background:#14171f;color:#ffffff;text-decoration:none;font-weight:600">Choose a password</a></p>
    </div>
    <p style="max-width:560px;margin:16px 0 0;color:#596070;font-size:13px">${ignore}</p>
  </body>
</html>`;
  return { subject: 'Choose a new password for BugReplay', text, html };
}
