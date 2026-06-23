import type { NextResponse } from 'next/server';
import { cookies } from 'next/headers';

export const SESSION_COOKIE = 'session';
const MAX_AGE = 30 * 24 * 60 * 60;

/** 在响应上写 session cookie（路由用，可被测试断言 set-cookie 头）。 */
export function setSessionCookie(res: NextResponse, token: string): void {
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: MAX_AGE,
  });
}

/** 在响应上清除 session cookie。 */
export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

/** 从请求 cookie 头解析 session token（路由用，兼容直接单测）。 */
export function readSessionTokenFromRequest(req: Request): string | undefined {
  const raw = req.headers.get('cookie') ?? '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === SESSION_COOKIE) return v.join('=');
  }
  return undefined;
}

/** 服务端组件里读当前 session token（依赖 Next 请求上下文）。 */
export async function readSessionCookie(): Promise<string | undefined> {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value;
}
