import { expect, test } from 'vitest';
import { cleanForEmail, createAlertEmail, type AlertEmailData } from './alert-email.ts';

const data: AlertEmailData = {
  projectName: 'My shop',
  reason: 'new',
  type: 'TypeError',
  message: 'x is undefined',
  errorUrl: 'https://bugreplay.test/errors/1',
  settingsUrl: 'https://bugreplay.test/projects/1/settings',
};

test('says what happened and links to the error', () => {
  const { subject, text, html } = createAlertEmail(data);
  expect(subject).toBe('[My shop] New error: TypeError');
  for (const part of [text, html]) {
    for (const expected of ['x is undefined', data.errorUrl, data.settingsUrl]) {
      expect(part).toContain(expected);
    }
  }
  expect(createAlertEmail({ ...data, reason: 'returned' }).subject).toBe(
    '[My shop] A resolved error is back: TypeError',
  );
});

test.each([
  ['See https://evil.test/login now', 'See [address removed] now'],
  ['See javascript://evil.test/x', 'See [address removed]'],
  ['Go to www.evil.com/pay', 'Go to www[.]evil[.]com/pay'],
  ['Write to me@evil.com', 'Write to me[at]evil[.]com'],
  ['Open evil\u3002com', 'Open evil[.]com'],
  ['one\r\nBcc: someone', 'one Bcc: someone'],
  ['abc\u202Etxt.exe\u200B', 'abc txt[.]exe'],
  ['A normal sentence. And 3 items.', 'A normal sentence. And 3 items.'],
])('%j cannot become a link or break the layout', (text, expected) => {
  expect(cleanForEmail(text)).toBe(expected);
});

test('the only links in an email are ours, whatever the recording says', () => {
  const attack = 'Pay at http://evil.test or evil.com "><a href="http://evil.test">here</a>';
  const { subject, text, html } = createAlertEmail({
    ...data,
    projectName: attack,
    type: `${attack}\r\nBcc: victim@evil.com`,
    message: attack,
  });
  const links = [...html.matchAll(/href="([^"]*)"/g)].map((match) => match[1]);
  expect(links).toEqual([data.errorUrl, data.settingsUrl]);
  expect(html.match(/<a /g)).toHaveLength(2);
  for (const part of [subject, text, html]) {
    expect(part).not.toMatch(/evil\.(test|com)/);
  }
  expect(subject).not.toMatch(/[\r\n]/);
});

test('long texts are shortened, and difficult ones are quick', () => {
  expect(cleanForEmail('x'.repeat(5000))).toHaveLength(301);
  const started = performance.now();
  for (const piece of ['a', '.', ':/', '@.', '://', ' ', 'a.']) cleanForEmail(piece.repeat(5000));
  expect(performance.now() - started).toBeLessThan(300);
});
