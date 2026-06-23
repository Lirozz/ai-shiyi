import { describe, it, expect, beforeEach } from 'vitest';
import { prisma } from '@/lib/db/client';
import { truncateAll } from '../setup/db';

describe('db smoke', () => {
  beforeEach(truncateAll);

  it('creates and reads a user', async () => {
    const u = await prisma.user.create({ data: { email: 'a@example.com' } });
    expect(u.id).toBeTruthy();
    const found = await prisma.user.findUnique({ where: { email: 'a@example.com' } });
    expect(found?.id).toBe(u.id);
  });
});
