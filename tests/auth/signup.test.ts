import { describe, it, expect, beforeEach } from 'vitest';
import { truncateAll } from '../setup/db';
import { POST } from '@/app/api/auth/signup/route';
import { findUserByEmail } from '@/lib/db/users';

function req(body: unknown): Request {
  return new Request('http://localhost/api/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/auth/signup', () => {
  beforeEach(truncateAll);

  it('400 on invalid email', async () => {
    const res = await POST(req({ email: 'bad', password: 'longenough1' }));
    expect(res.status).toBe(400);
  });

  it('creates a user and sets a session cookie', async () => {
    const res = await POST(req({ email: 'new@e.com', password: 'longenough1' }));
    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toMatch(/session=/);
    const u = await findUserByEmail('new@e.com');
    expect(u?.passwordHash).toBeTruthy();
  });

  it('409 on duplicate email', async () => {
    await POST(req({ email: 'dup@e.com', password: 'longenough1' }));
    const res = await POST(req({ email: 'dup@e.com', password: 'longenough1' }));
    expect(res.status).toBe(409);
  });
});
