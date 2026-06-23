import { NextResponse } from 'next/server';
import { isValidEmail } from '@/lib/auth/validation';
import { verifyPassword } from '@/lib/auth/password';
import { findUserByEmail } from '@/lib/db/users';
import { generateSessionToken } from '@/lib/auth/token';
import { createSession } from '@/lib/db/sessions';
import { setSessionCookie } from '@/lib/auth/cookies';

export const runtime = 'nodejs';

export async function POST(req: Request): Promise<Response> {
  const body = await req.json().catch(() => null);
  if (!body || !isValidEmail(body.email) || typeof body.password !== 'string') {
    return NextResponse.json({ error: '邮箱或密码不正确' }, { status: 401 });
  }

  const user = await findUserByEmail((body.email as string).toLowerCase());
  // 无论用户是否存在都返回同样的 401，避免用户枚举
  if (!user?.passwordHash || !(await verifyPassword(user.passwordHash, body.password))) {
    return NextResponse.json({ error: '邮箱或密码不正确' }, { status: 401 });
  }

  const token = generateSessionToken();
  await createSession(token, user.id);
  const res = NextResponse.json({ id: user.id, email: user.email });
  setSessionCookie(res, token);
  return res;
}
