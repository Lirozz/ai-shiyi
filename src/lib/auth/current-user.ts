import type { User } from '@prisma/client';
import { readSessionCookie } from './cookies';
import { validateSessionToken } from '@/lib/db/sessions';

export async function getCurrentUser(): Promise<User | null> {
  const token = await readSessionCookie();
  if (!token) return null;
  const result = await validateSessionToken(token);
  return result?.user ?? null;
}
