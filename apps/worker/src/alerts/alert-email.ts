export interface AlertEmailData {
  projectName: string;
  reason: 'new' | 'returned';
  type: string;
  message: string;
  /** The error's page in the dashboard. The only link in the email. */
  errorUrl: string;
  settingsUrl: string;
}

export interface AlertEmail {
  subject: string;
  text: string;
  html: string;
}

const MAX_LENGTH = 300;

/**
 * Makes text from a recording safe for an email. Anyone can send a made-up error, and mail programs turn
 * every web address into a link. So addresses are removed, and "evil.com" becomes "evil[.]com".
 */
export function cleanForEmail(text: string): string {
  const clean = text
    .slice(0, MAX_LENGTH * 4)
    // Line breaks, invisible characters and characters that change the reading direction.
    .replace(/[\p{C}\p{Z}]+/gu, ' ')
    .replace(/\S*:\/\/\S*/g, '[address removed]')
    .replace(/@/g, '[at]')
    .replace(/(?<=\S)[.\u3002\uFF0E\uFF61](?=\S)/gu, '[.]')
    .trim();
  return clean.length > MAX_LENGTH ? `${clean.slice(0, MAX_LENGTH)}…` : clean;
}

const escapeHtml = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export function createAlertEmail(data: AlertEmailData): AlertEmail {
  const project = cleanForEmail(data.projectName);
  const type = cleanForEmail(data.type) || 'Error';
  const message = cleanForEmail(data.message);
  const what = data.reason === 'new' ? 'New error' : 'A resolved error is back';
  const footer = `You get this email because alerts are switched on for you in the project "${project}".`;

  const text = [
    `${what} in ${project}`,
    '',
    type,
    message,
    '',
    `Watch it happen: ${data.errorUrl}`,
    '',
    footer,
    `Switch alerts off: ${data.settingsUrl}`,
  ].join('\n');

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#f8fafc;color:#0f172a;font:16px/1.5 system-ui,sans-serif">
    <div style="max-width:560px;margin:0 auto;padding:24px;background:#ffffff;border:1px solid #cbd5e1;border-radius:8px">
      <p style="margin:0;color:#475569">${escapeHtml(what)} in ${escapeHtml(project)}</p>
      <p style="margin:16px 0 0;color:#b91c1c;font-weight:600">${escapeHtml(type)}</p>
      <p style="margin:4px 0 0;font-size:18px;font-weight:600;overflow-wrap:anywhere">${escapeHtml(message)}</p>
      <p style="margin:24px 0 0"><a href="${escapeHtml(data.errorUrl)}" style="display:inline-block;padding:10px 16px;border-radius:6px;background:#1d4ed8;color:#ffffff;text-decoration:none;font-weight:600">Watch it happen</a></p>
    </div>
    <p style="max-width:560px;margin:16px auto 0;color:#475569;font-size:13px">${escapeHtml(footer)} <a href="${escapeHtml(data.settingsUrl)}" style="color:#1d4ed8">Switch alerts off</a></p>
  </body>
</html>`;

  return { subject: `[${project}] ${what}: ${type}`, text, html };
}
