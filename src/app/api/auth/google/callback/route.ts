import { NextRequest, NextResponse } from 'next/server';
import { decodeIdToken } from 'arctic';
import { googleClient } from '@/lib/auth/google';
import { upsertOAuthUser } from '@/lib/db/users';
import { generateSessionToken } from '@/lib/auth/token';
import { createSession } from '@/lib/db/sessions';
import { setSessionCookie } from '@/lib/auth/cookies';

export const runtime = 'nodejs';

interface GoogleClaims {
  sub: string;
  email: string;
  name?: string;
  picture?: string;
}

export async function GET(req: NextRequest): Promise<Response> {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const storedState = req.cookies.get('google_oauth_state')?.value;
  const codeVerifier = req.cookies.get('google_code_verifier')?.value;

  if (!code || !state || !storedState || state !== storedState || !codeVerifier) {
    return new Response('OAuth state 校验失败', { status: 400 });
  }

  let claims: GoogleClaims;
  try {
    const tokens = await googleClient().validateAuthorizationCode(code, codeVerifier);
    claims = decodeIdToken(tokens.idToken()) as GoogleClaims;
  } catch {
    return new Response('OAuth 换码失败', { status: 400 });
  }

  const user = await upsertOAuthUser({
    provider: 'google',
    providerAccountId: claims.sub,
    email: claims.email.toLowerCase(),
    displayName: claims.name,
    avatarUrl: claims.picture,
  });

  const token = generateSessionToken();
  await createSession(token, user.id);

  const res = NextResponse.redirect(new URL('/', req.url).toString());
  setSessionCookie(res, token);
  res.cookies.delete('google_oauth_state');
  res.cookies.delete('google_code_verifier');
  return res;
}
