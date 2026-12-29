import { createPrismaClient } from '@bugreplay/db';
import { emailSchema } from '@bugreplay/shared';
import { setUpDemo } from '../src/modules/share/setup-demo.ts';

const { DATABASE_URL, DEMO_PROJECT_KEY, VITE_DEMO_SHOP_URL } = process.env;

async function run(): Promise<string> {
  if (!DATABASE_URL || !DEMO_PROJECT_KEY || !VITE_DEMO_SHOP_URL) {
    throw new Error('Set DATABASE_URL, DEMO_PROJECT_KEY and VITE_DEMO_SHOP_URL. See .env.example.');
  }
  const email = emailSchema.safeParse(process.argv[2]);
  if (!email.success) {
    throw new Error('Add the email of your account: npm run demo:setup -- you@example.com');
  }
  const prisma = createPrismaClient(DATABASE_URL);
  try {
    const role = await setUpDemo(prisma, {
      publicKey: DEMO_PROJECT_KEY,
      shopUrl: VITE_DEMO_SHOP_URL,
      email: email.data,
    });
    return `The demo project is ready, and you are its ${role}. The shop: ${VITE_DEMO_SHOP_URL}`;
  } finally {
    await prisma.$disconnect();
  }
}

try {
  console.log(await run());
} catch (error) {
  console.error(error instanceof Error ? error.message : 'The setup failed.');
  process.exitCode = 1;
}
