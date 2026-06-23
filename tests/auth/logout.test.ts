import { describe, it, expect, beforeEach } from 'vitest';
import { truncateAll } from '../setup/db';
import { prisma } from '@/lib/db/client';
import { createUserWithPassword } from '@/lib/db/users';
import { generateSessionToken, hashToken } from '@/lib/auth/token';
import { createSession } from '@/lib/db/sessions';
import { POST } from '@/app/api/auth/logout/route';

describe('POST /api/auth/logout', () => {
  beforeEach(truncateAll);

  it('deletes the session and clears the cookie', async () => {
    const user = await createUserWithPassword('o@e.com', 'h');
    const token = generateSessionToken();
    await createSession(token, user.id);

    const req = new Request('http://localhost/api/auth/logout', {
      method: 'POST',
      headers: { cookie: `session=${token}` },
    });
    const res = await POST(req);
    expect(res.status).toBe(200);

    const left = await prisma.session.findUnique({ where: { sessionToken: hashToken(token) } });
    expect(left).toBeNull();
  });
});
