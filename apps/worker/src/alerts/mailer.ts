import { createTransport } from 'nodemailer';
import type { AlertEmail } from './alert-email.ts';

export interface Mailer {
  /** Resolves when the mail server has accepted the email. */
  send: (to: string, email: AlertEmail) => Promise<void>;
  close: () => void;
}

export function createMailer(smtpUrl: string | undefined, from: string): Mailer {
  if (!smtpUrl) {
    console.log('Emails are switched off, because SMTP_URL is not set');
    return { send: () => Promise.resolve(), close: () => {} };
  }
  const transport = createTransport({
    url: smtpUrl,
    // Without limits, a mail server that hangs would block the worker.
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 10_000,
    // Emails are made of texts only. This stops the library from ever reading files or addresses.
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  return {
    async send(to, email) {
      // An object, because a text such as "a@x.test, b@y.test" would be read as two people.
      await transport.sendMail({ from, to: { name: '', address: to }, ...email });
    },
    close: () => transport.close(),
  };
}
