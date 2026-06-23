import { Google } from 'arctic';

export function googleClient(): Google {
  return new Google(
    process.env.GOOGLE_CLIENT_ID ?? '',
    process.env.GOOGLE_CLIENT_SECRET ?? '',
    process.env.GOOGLE_REDIRECT_URI ?? '',
  );
}

export const GOOGLE_SCOPES = ['openid', 'profile', 'email'];
