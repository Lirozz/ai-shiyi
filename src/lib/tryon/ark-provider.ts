import sharp from 'sharp';
import type { GarmentCategory, TryOnProvider, TryOnResult } from './types';
import { ProviderAuthError, ProviderRateLimitError, ProviderError } from './errors';
import { TimeoutError } from './timeout';
import { logTryon } from './log';

export interface ArkConfig {
  apiKey: string;
  model?: string;
  baseUrl?: string;
  timeoutMs?: number;
}

const DEFAULT_MODEL = 'doubao-seedream-5-0-260128';
const DEFAULT_BASE_URL = 'https://ark.cn-beijing.volces.com/api/v3';
const DEFAULT_TIMEOUT_MS = 60_000;
const MAX_EDGE = 2048;

// 提示词贴合 SPEC 生成目标：换装的同时尽量保住身份感、姿势与背景。
const PROMPT = '将图1中人物的服装替换为图2中的服装，尽量保持人物的脸部、身材、姿势与背景不变';

/** 把用户上传的图归一化为受控大小的 JPEG base64 data URL，满足 Ark 的 base64 输入格式。 */
async function toDataUrl(input: Buffer): Promise<string> {
  const jpeg = await sharp(input)
    .resize(MAX_EDGE, MAX_EDGE, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 90 })
    .toBuffer();
  return `data:image/jpeg;base64,${jpeg.toString('base64')}`;
}

/** 把上游错误统一抛成类型化错误，供路由层映射状态码。 */
function throwForStatus(status: number, detail: string): never {
  if (status === 401) throw new ProviderAuthError(`ark ${status}: ${detail}`);
  if (status === 429) throw new ProviderRateLimitError(`ark ${status}: ${detail}`);
  throw new ProviderError(`ark ${status}: ${detail}`);
}

/** 区分超时（AbortError）与其他网络异常。 */
function rethrowFetchError(e: unknown): never {
  if (e instanceof Error && e.name === 'AbortError') throw new TimeoutError();
  if (e instanceof ProviderError
    || e instanceof ProviderAuthError
    || e instanceof ProviderRateLimitError
    || e instanceof TimeoutError) {
    throw e;
  }
  throw new ProviderError(e instanceof Error ? e.message : 'unknown fetch error');
}

export class ArkTryOnProvider implements TryOnProvider {
  private readonly apiKey: string;

  private readonly model: string;

  private readonly baseUrl: string;

  private readonly timeoutMs: number;

  constructor(config: ArkConfig) {
    this.apiKey = config.apiKey;
    this.model = config.model ?? DEFAULT_MODEL;
    this.baseUrl = (config.baseUrl ?? DEFAULT_BASE_URL).replace(/\/$/, '');
    this.timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  async generate(person: Buffer, garment: Buffer): Promise<TryOnResult> {
    const startedAt = Date.now();
    logTryon('ark:start', {
      model: this.model,
      personBytes: person.byteLength,
      garmentBytes: garment.byteLength,
      promptLen: PROMPT.length,
    });

    const [personUrl, garmentUrl] = await Promise.all([
      toDataUrl(person),
      toDataUrl(garment),
    ]);

    const url = await this.requestGeneration(personUrl, garmentUrl, startedAt);
    const { buffer, contentType } = await this.download(url);

    logTryon('ark:done', {
      elapsedMs: Date.now() - startedAt,
      resultBytes: buffer.byteLength,
      contentType,
    });
    return { image: buffer, category: 'top' satisfies GarmentCategory, contentType };
  }

  private async requestGeneration(
    personUrl: string,
    garmentUrl: string,
    startedAt: number,
  ): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}/images/generations`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: this.model,
          prompt: PROMPT,
          image: [personUrl, garmentUrl],
          sequential_image_generation: 'disabled',
          response_format: 'url',
          size: '2K',
          stream: false,
          watermark: false,
        }),
        signal: controller.signal,
      });
    } catch (e) {
      logTryon('ark:fetch-error', { elapsedMs: Date.now() - startedAt, error: (e as Error)?.name });
      rethrowFetchError(e);
    } finally {
      clearTimeout(timer);
    }

    logTryon('ark:response', { status: res.status, elapsedMs: Date.now() - startedAt });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throwForStatus(res.status, detail.slice(0, 200));
    }

    const body = await res.json().catch(() => null);
    const resultUrl = body?.data?.[0]?.url;
    if (typeof resultUrl !== 'string') {
      throw new ProviderError('ark response missing data[0].url');
    }
    return resultUrl;
  }

  private async download(url: string): Promise<{ buffer: Buffer; contentType: string }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new ProviderError(`ark image download ${res.status}`);
      const header = res.headers.get('content-type');
      const contentType = header && header.startsWith('image/') ? header : 'image/jpeg';
      const arrayBuffer = await res.arrayBuffer();
      return { buffer: Buffer.from(arrayBuffer), contentType };
    } catch (e) {
      rethrowFetchError(e);
    } finally {
      clearTimeout(timer);
    }
  }
}
