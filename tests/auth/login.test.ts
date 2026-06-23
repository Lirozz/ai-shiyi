import { describe, it, expect, beforeEach } from 'vitest';
import { truncateAll } from '../setup/db';
import { createUserWithPassword } from '@/lib/db/users';
import { hashPassword } from '@/lib/auth/password';
import { POST } from '@/app/api/auth/login/route';

function req(body: unknown): Request {
  return new Request('http://localhost/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/auth/login', () => {
  beforeEach(truncateAll);

  it('logs in with correct credentials and sets a cookie', async () => {
    await createUserWithPassword('l@e.com', await hashPassword('longenough1'));
    const res = await POST(req({ email: 'l@e.com', password: 'longenough1' }));
    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toMatch(/session=/);
  });

  it('401 on wrong password', async () => {
    await createUserWithPassword('l2@e.com', await hashPassword('longenough1'));
    const res = await POST(req({ email: 'l2@e.com', password: 'wrongpass1' }));
    expect(res.status).toBe(401);
  });

  it('401 on unknown email (no user enumeration)', async () => {
    const res = await POST(req({ email: 'nope@e.com', password: 'longenough1' }));
    expect(res.status).toBe(401);
  });
});
