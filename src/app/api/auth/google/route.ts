import { generateState, generateCodeVerifier } from 'arctic';
import { NextResponse } from 'next/server';
import { googleClient, GOOGLE_SCOPES } from '@/lib/auth/google';

export const runtime = 'nodejs';

const TEN_MIN = 600;

export async function GET(): Promise<Response> {
  const state = generateState();
  const codeVerifier = generateCodeVerifier();
  const url = googleClient().createAuthorizationURL(state, codeVerifier, GOOGLE_SCOPES);

  const res = NextResponse.redirect(url.toString());
  const opts = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: TEN_MIN,
    sameSite: 'lax' as const,
  };
  res.cookies.set('google_oauth_state', state, opts);
  res.cookies.set('google_code_verifier', codeVerifier, opts);
  return res;
}
