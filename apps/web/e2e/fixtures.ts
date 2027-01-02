import { randomUUID } from 'node:crypto';
import { createPrismaClient } from '@bugreplay/db';
import { authResponseSchema, projectSchema, type IngestBatch } from '@bugreplay/shared';
import { test as base, expect, type Page } from '@playwright/test';
import bcrypt from 'bcrypt';
import { createStorage, storageEnvSchema } from '@bugreplay/storage';
import { apiUrl, dashboardUrl, e2eEnv, shopUrl } from './env.ts';

export type Event = IngestBatch['events'][number];

/** A user with a project, logged in to the dashboard in the test's page. */
export interface Account {
  email: string;
  projectId: string;
  publicKey: string;
  /** The names of all files that S3 holds for the project. */
  files: () => Promise<string[]>;
  /** Sends made-up batches as a new recording, in the given order, and returns its id. */
  send: (batches: Partial<IngestBatch>[]) => Promise<string>;
}

async function call(path: string, token: string | null, method: string, body: object) {
  const response = await fetch(`${apiUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Origin: dashboardUrl,
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify(body),
  });
  expect(response.ok).toBe(true);
  return response.json() as Promise<unknown>;
}

const prisma = createPrismaClient(e2eEnv.DATABASE_URL);
const storage = createStorage(storageEnvSchema.parse(e2eEnv));
const password = 'only for this test';

/**
 * Creates a user and logs in on the login page. Registering would soon reach its hourly limit. Returns the
 * access token, or the email if the test needs that.
 */
export async function logIn(page: Page, result: 'token' | 'email' = 'token'): Promise<string> {
  const email = `${randomUUID()}@e2e.test`;
  await prisma.user.create({ data: { email, passwordHash: await bcrypt.hash(password, 4) } });
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  const answer = page.waitForResponse((response) => response.url().endsWith('/auth/login'));
  await page.getByRole('button', { name: 'Log in' }).click();
  const { accessToken } = authResponseSchema.parse(await (await answer).json());
  await page.getByRole('heading', { name: 'Projects' }).waitFor();
  return result === 'email' ? email : accessToken;
}

const mailUrl = e2eEnv.MAIL_API_URL;
const searchUrl = (email: string) =>
  `${mailUrl}/search?query=${encodeURIComponent(`to:"${email}"`)}`;

/** The emails that arrived for this address, as Mailpit caught them. */
export async function inbox(email: string): Promise<{ subject: string; html: string }[]> {
  const found = (await (await fetch(searchUrl(email))).json()) as { messages: { ID: string }[] };
  return Promise.all(
    found.messages.map(async ({ ID }) => {
      const reply = await fetch(`${mailUrl}/message/${ID}`);
      const { Subject, HTML } = (await reply.json()) as { Subject: string; HTML: string };
      return { subject: Subject, html: HTML };
    }),
  );
}

export const test = base.extend<{ account: Account; pageErrors: string[] }>({
  pageErrors: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await use(errors);
  },
  account: async ({ page }, use) => {
    const token = await logIn(page);
    const created = projectSchema.parse(
      await call('/api/projects', token, 'POST', { name: 'Shop' }),
    );
    await call(`/api/projects/${created.id}`, token, 'PATCH', { allowedOrigins: [shopUrl] });

    const { email } = created.members[0]!;
    await use({
      email,
      projectId: created.id,
      publicKey: created.publicKey,
      async files() {
        const keys: string[] = [];
        for await (const files of storage.listFiles(`projects/${created.id}/`)) {
          keys.push(...files.map(({ key }) => key));
        }
        return keys;
      },
      async send(batches) {
        const sessionId = randomUUID();
        for (const [index, changes] of batches.entries()) {
          const batch = {
            sessionId,
            seq: index,
            url: `${shopUrl}/`,
            events: [],
            errors: [],
            network: [],
            ...changes,
          };
          const response = await fetch(`${apiUrl}/ingest/v1/batch?key=${created.publicKey}`, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain', Origin: shopUrl },
            body: JSON.stringify(batch),
          });
          expect(response.status).toBe(202);
        }
        return sessionId;
      },
    });
    // Mailpit is shared with development, so only this account's emails are removed.
    await fetch(searchUrl(email), { method: 'DELETE' });
  },
});

export { expect };

export const START = 1_766_000_000_000;

let nextId = 100;
/** One element in rrweb's format. Texts become text nodes. */
export function element(
  tagName: string,
  attributes: Record<string, unknown> = {},
  children: (object | string)[] = [],
  id = nextId++,
): object {
  return {
    type: 2,
    tagName,
    attributes,
    childNodes: children.map((child) =>
      typeof child === 'string' ? { type: 3, textContent: child, id: nextId++ } : child,
    ),
    id,
  };
}

/** The two events that start a page. The body always has the id 10. */
export function pageAt(at: number, body: (object | string)[], head: object[] = []): Event[] {
  const html = element('html', {}, [element('head', {}, head), element('body', {}, body, 10)]);
  return [
    { type: 4, timestamp: START + at, data: { href: shopUrl, width: 1000, height: 600 } },
    {
      type: 2,
      timestamp: START + at,
      data: {
        node: { type: 0, childNodes: [html], id: 1 },
        initialOffset: { top: 0, left: 0 },
      },
    },
  ];
}

/** Adds a line of text to the page. */
export function addLine(at: number, text: string): Event {
  return {
    type: 3,
    timestamp: START + at,
    data: {
      source: 0,
      texts: [],
      attributes: [],
      removes: [],
      adds: [{ parentId: 10, nextId: null, node: element('p', { class: 'line' }) }].flatMap(
        (add) => {
          const { id } = add.node as { id: number };
          return [
            { ...add, node: { ...add.node, childNodes: [] } },
            { parentId: id, nextId: null, node: { type: 3, textContent: text, id: nextId++ } },
          ];
        },
      ),
    },
  };
}

export const consoleMessage = (at: number, level: string, text: string): Event => ({
  type: 6,
  timestamp: START + at,
  data: {
    plugin: 'rrweb/console@1',
    payload: { level, trace: [], payload: [JSON.stringify(text)] },
  },
});
