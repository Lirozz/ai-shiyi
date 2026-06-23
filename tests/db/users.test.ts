import { describe, it, expect, beforeEach } from 'vitest';
import { truncateAll } from '../setup/db';
import {
  createUserWithPassword, findUserByEmail, findUserByOAuth, upsertOAuthUser,
} from '@/lib/db/users';

describe('user repository', () => {
  beforeEach(truncateAll);

  it('creates a password user and finds by email', async () => {
    const u = await createUserWithPassword('p@e.com', 'hash123');
    expect(u.email).toBe('p@e.com');
    const found = await findUserByEmail('p@e.com');
    expect(found?.id).toBe(u.id);
  });

  it('upserts an oauth user and finds by provider id', async () => {
    const u = await upsertOAuthUser({
      provider: 'google', providerAccountId: 'g-1', email: 'o@e.com', displayName: 'O',
    });
    const found = await findUserByOAuth('google', 'g-1');
    expect(found?.id).toBe(u.id);
  });

  it('reuses the same user when the same oauth account logs in again', async () => {
    const a = await upsertOAuthUser({ provider: 'google', providerAccountId: 'g-2', email: 'x@e.com' });
    const b = await upsertOAuthUser({ provider: 'google', providerAccountId: 'g-2', email: 'x@e.com' });
    expect(b.id).toBe(a.id);
  });
});
