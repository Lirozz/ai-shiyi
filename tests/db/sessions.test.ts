import { describe, it, expect, beforeEach } from 'vitest';
import { prisma } from '@/lib/db/client';
import { truncateAll } from '../setup/db';
import { generateSessionToken } from '@/lib/auth/token';
import { createSession, validateSessionToken, invalidateSession } from '@/lib/db/sessions';

async function makeUser() {
  return prisma.user.create({ data: { email: `u${Date.now()}@e.com` } });
}

describe('session repository', () => {
  beforeEach(truncateAll);

  it('creates then validates a session', async () => {
    const user = await makeUser();
    const token = generateSessionToken();
    await createSession(token, user.id);
    const result = await validateSessionToken(token);
    expect(result?.user.id).toBe(user.id);
  });

  it('returns null for an unknown token', async () => {
    expect(await validateSessionToken(generateSessionToken())).toBeNull();
  });

  it('invalidates a session', async () => {
    const user = await makeUser();
    const token = generateSessionToken();
    await createSession(token, user.id);
    await invalidateSession(token);
    expect(await validateSessionToken(token)).toBeNull();
  });

  it('rejects an expired session', async () => {
    const user = await makeUser();
    const token = generateSessionToken();
    await createSession(token, user.id, new Date(Date.now() - 1000));
    expect(await validateSessionToken(token)).toBeNull();
  });
});
