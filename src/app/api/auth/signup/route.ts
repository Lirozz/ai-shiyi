import { NextResponse } from 'next/server';
import { isValidEmail, isValidPassword } from '@/lib/auth/validation';
import { hashPassword } from '@/lib/auth/password';
import { createUserWithPassword, findUserByEmail } from '@/lib/db/users';
import { generateSessionToken } from '@/lib/auth/token';
import { createSession } from '@/lib/db/sessions';
import { setSessionCookie } from '@/lib/auth/cookies';

export const runtime = 'nodejs';

export async function POST(req: Request): Promise<Response> {
  const body = await req.json().catch(() => null);
  if (!body || !isValidEmail(body.email) || !isValidPassword(body.password)) {
    return NextResponse.json({ error: '邮箱或密码格式不正确（密码至少 8 位）' }, { status: 400 });
  }

  const email = (body.email as string).toLowerCase();
  if (await findUserByEmail(email)) {
    return NextResponse.json({ error: '该邮箱已注册' }, { status: 409 });
  }

  const user = await createUserWithPassword(email, await hashPassword(body.password));
  const token = generateSessionToken();
  await createSession(token, user.id);
  const res = NextResponse.json({ id: user.id, email: user.email });
  setSessionCookie(res, token);
  return res;
}
