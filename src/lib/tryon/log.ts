/**
 * 极简开发日志器。受 TRYON_DEBUG=1（或非 production 环境）开关控制。
 * 统一前缀 [tryon]，仅用于排查；绝不打印 API Key 或 base64 图像内容。
 */
type LogFields = Record<string, string | number | boolean | undefined>;

function enabled(): boolean {
  return process.env.TRYON_DEBUG === '1' || process.env.NODE_ENV !== 'production';
}

export function logTryon(event: string, fields: LogFields = {}): void {
  if (!enabled()) return;
  // eslint-disable-next-line no-console
  console.log(`[tryon] ${event}`, JSON.stringify(fields));
}
