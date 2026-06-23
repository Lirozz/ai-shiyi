import { describe, it, expect } from 'vitest';
import { generateSessionToken, hashToken } from '@/lib/auth/token';

describe('session token', () => {
  it('generates a long random token', () => {
    const a = generateSessionToken();
    const b = generateSessionToken();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(32);
  });

  it('hashes deterministically and differently from the raw token', () => {
    const t = generateSessionToken();
    expect(hashToken(t)).toBe(hashToken(t));
    expect(hashToken(t)).not.toBe(t);
  });
});
