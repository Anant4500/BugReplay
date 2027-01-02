import { createPrismaClient, INVITE_LINK_MS, passwordLinkUrl } from '@bugreplay/db';
import { emailSchema } from '@bugreplay/shared';
import { invite } from '../src/modules/auth/invite.ts';

// For the person who runs the server. It creates an account where registration is closed, and helps someone
// who forgot their password where no emails are sent.
const { DATABASE_URL, WEB_ORIGIN } = process.env;

async function run(): Promise<string> {
  if (!DATABASE_URL || !WEB_ORIGIN) throw new Error('Set DATABASE_URL and WEB_ORIGIN.');
  const email = emailSchema.safeParse(process.argv[2]);
  if (!email.success) throw new Error('Add an email: npm run invite -- you@example.com');
  const prisma = createPrismaClient(DATABASE_URL);
  try {
    const { token, isNew } = await invite(prisma, email.data);
    return [
      isNew ? 'The account was created.' : 'This account exists. The link replaces its password.',
      `Open this link to choose a password. It works once, for ${INVITE_LINK_MS / 3_600_000} hours:`,
      passwordLinkUrl(WEB_ORIGIN, token),
    ].join('\n');
  } finally {
    await prisma.$disconnect();
  }
}

try {
  console.log(await run());
} catch (error) {
  console.error(error instanceof Error ? error.message : 'The invitation failed.');
  process.exitCode = 1;
}
