import type { User } from '@prisma/client';
import { prisma } from './client';
import { hashToken } from '@/lib/auth/token';

const DAY_MS = 24 * 60 * 60 * 1000;
const SESSION_TTL_MS = 30 * DAY_MS;

export async function createSession(
  token: string,
  userId: string,
  expiresAt = new Date(Date.now() + SESSION_TTL_MS),
): Promise<void> {
  await prisma.session.create({
    data: { sessionToken: hashToken(token), userId, expiresAt },
  });
}

export async function validateSessionToken(
  token: string,
): Promise<{ user: User } | null> {
  const session = await prisma.session.findUnique({
    where: { sessionToken: hashToken(token) },
    include: { user: true },
  });
  if (!session) return null;
  if (session.expiresAt.getTime() < Date.now()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }
  if (session.user.deletedAt) return null;
  return { user: session.user };
}

export async function invalidateSession(token: string): Promise<void> {
  await prisma.session.deleteMany({ where: { sessionToken: hashToken(token) } });
}
