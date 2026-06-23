import { NextResponse } from 'next/server';
import { invalidateSession } from '@/lib/db/sessions';
import { readSessionTokenFromRequest, clearSessionCookie } from '@/lib/auth/cookies';

export const runtime = 'nodejs';

export async function POST(req: Request): Promise<Response> {
  const token = readSessionTokenFromRequest(req);
  if (token) await invalidateSession(token);
  const res = NextResponse.json({ ok: true });
  clearSessionCookie(res);
  return res;
}
