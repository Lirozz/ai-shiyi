import { prisma } from '@/lib/db/client';

const TABLES = [
  'stripe_webhook_events',
  'try_on_jobs',
  'images',
  'subscriptions',
  'sessions',
  'oauth_accounts',
  'users',
];

export async function truncateAll(): Promise<void> {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE ${TABLES.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE;`,
  );
}
