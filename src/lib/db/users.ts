import type { User } from '@prisma/client';
import { prisma } from './client';

export function createUserWithPassword(email: string, passwordHash: string): Promise<User> {
  return prisma.user.create({ data: { email, passwordHash } });
}

export function findUserByEmail(email: string): Promise<User | null> {
  return prisma.user.findFirst({ where: { email, deletedAt: null } });
}

export async function findUserByOAuth(
  provider: string,
  providerAccountId: string,
): Promise<User | null> {
  const acct = await prisma.oAuthAccount.findUnique({
    where: { provider_providerAccountId: { provider, providerAccountId } },
    include: { user: true },
  });
  if (!acct || acct.user.deletedAt) return null;
  return acct.user;
}

interface UpsertOAuthInput {
  provider: string;
  providerAccountId: string;
  email: string;
  displayName?: string;
  avatarUrl?: string;
}

export async function upsertOAuthUser(input: UpsertOAuthInput): Promise<User> {
  const existing = await findUserByOAuth(input.provider, input.providerAccountId);
  if (existing) return existing;

  return prisma.user.upsert({
    where: { email: input.email },
    update: {
      oauthAccounts: {
        create: { provider: input.provider, providerAccountId: input.providerAccountId },
      },
    },
    create: {
      email: input.email,
      displayName: input.displayName,
      avatarUrl: input.avatarUrl,
      emailVerifiedAt: new Date(),
      oauthAccounts: {
        create: { provider: input.provider, providerAccountId: input.providerAccountId },
      },
    },
  });
}
