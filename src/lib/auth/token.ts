import { randomBytes, createHash } from 'node:crypto';

/** 生成不透明随机 session token（放进 cookie 的原值）。 */
export function generateSessionToken(): string {
  return randomBytes(32).toString('hex');
}

/** 对 token 取 SHA-256（DB 里只存哈希，泄库也无法还原 cookie 值）。 */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
