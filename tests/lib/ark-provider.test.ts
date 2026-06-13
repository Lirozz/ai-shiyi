import {
  describe, it, expect, vi, beforeEach, afterEach,
} from 'vitest';
import sharp from 'sharp';
import { ArkTryOnProvider } from '@/lib/tryon/ark-provider';
import {
  ProviderAuthError, ProviderRateLimitError, ProviderError,
} from '@/lib/tryon/errors';
import { TimeoutError } from '@/lib/tryon/timeout';

async function solid(color: string): Promise<Buffer> {
  return sharp({
    create: { width: 100, height: 100, channels: 3, background: color },
  }).png().toBuffer();
}

function makeProvider() {
  return new ArkTryOnProvider({
    apiKey: 'test-key',
    model: 'doubao-seedream-5-0-260128',
    baseUrl: 'https://ark.example/api/v3',
    timeoutMs: 1000,
  });
}

const RESULT_BYTES = new Uint8Array([1, 2, 3, 4]);

function genResponse(): Response {
  return new Response(
    JSON.stringify({ data: [{ url: 'https://img.example/out.jpeg' }] }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

function downloadResponse(): Response {
  return new Response(RESULT_BYTES, {
    status: 200,
    headers: { 'Content-Type': 'image/jpeg' },
  });
}

describe('ArkTryOnProvider', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sends a well-formed request and returns the downloaded image as a Buffer', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(genResponse())
      .mockResolvedValueOnce(downloadResponse());
    vi.stubGlobal('fetch', fetchMock);

    const result = await makeProvider().generate(await solid('red'), await solid('blue'));

    expect(result.category).toBe('top');
    expect(result.contentType).toBe('image/jpeg');
    expect(Buffer.isBuffer(result.image)).toBe(true);
    expect(Array.from(result.image)).toEqual([1, 2, 3, 4]);

    // 第一次调用：生成请求
    const [genUrl, genInit] = fetchMock.mock.calls[0];
    expect(genUrl).toBe('https://ark.example/api/v3/images/generations');
    expect(genInit.method).toBe('POST');
    expect(genInit.headers.Authorization).toBe('Bearer test-key');
    const body = JSON.parse(genInit.body as string);
    expect(body.model).toBe('doubao-seedream-5-0-260128');
    expect(body.response_format).toBe('url');
    expect(Array.isArray(body.image)).toBe(true);
    expect(body.image).toHaveLength(2);
    expect(body.image[0]).toMatch(/^data:image\/jpeg;base64,/);
    expect(body.image[1]).toMatch(/^data:image\/jpeg;base64,/);

    // 第二次调用：下载结果图
    expect(fetchMock.mock.calls[1][0]).toBe('https://img.example/out.jpeg');
  });

  it('throws ProviderAuthError on 401', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response('unauthorized', { status: 401 }),
    ));
    await expect(makeProvider().generate(await solid('red'), await solid('blue')))
      .rejects.toBeInstanceOf(ProviderAuthError);
  });

  it('throws ProviderRateLimitError on 429', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response('rate limited', { status: 429 }),
    ));
    await expect(makeProvider().generate(await solid('red'), await solid('blue')))
      .rejects.toBeInstanceOf(ProviderRateLimitError);
  });

  it('throws ProviderError on 500', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response('boom', { status: 500 }),
    ));
    await expect(makeProvider().generate(await solid('red'), await solid('blue')))
      .rejects.toBeInstanceOf(ProviderError);
  });

  it('throws TimeoutError when fetch aborts', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(
      Object.assign(new Error('aborted'), { name: 'AbortError' }),
    ));
    await expect(makeProvider().generate(await solid('red'), await solid('blue')))
      .rejects.toBeInstanceOf(TimeoutError);
  });
});
