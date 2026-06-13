/**
 * 生成 Provider 的上游错误类型。
 * 路由层据此映射成对前端友好的 HTTP 状态与中文文案。
 * 超时复用 ./timeout.ts 的 TimeoutError。
 */

/** 上游鉴权失败（如 Ark 返回 401）：属配置问题，用户重试无用。 */
export class ProviderAuthError extends Error {
  constructor(message = 'provider authentication failed') {
    super(message);
    this.name = 'ProviderAuthError';
  }
}

/** 上游限流（如 Ark 返回 429）：用户可稍后重试。 */
export class ProviderRateLimitError extends Error {
  constructor(message = 'provider rate limited') {
    super(message);
    this.name = 'ProviderRateLimitError';
  }
}

/** 其他上游失败（5xx、网络异常、返回体异常等）的兜底类型。 */
export class ProviderError extends Error {
  constructor(message = 'provider request failed') {
    super(message);
    this.name = 'ProviderError';
  }
}
