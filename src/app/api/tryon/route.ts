import { NextResponse } from 'next/server';
import { getProvider } from '@/lib/tryon';
import { validateImage } from '@/lib/tryon/validation';
import { withTimeout, TimeoutError } from '@/lib/tryon/timeout';
import { ProviderAuthError, ProviderRateLimitError } from '@/lib/tryon/errors';
import { logTryon } from '@/lib/tryon/log';

export const runtime = 'nodejs';

const GENERATE_TIMEOUT_MS = 60_000;

/** 把生成阶段的异常映射成对前端友好的状态码与中文文案。 */
function errorResponse(e: unknown): Response {
  if (e instanceof TimeoutError) {
    logTryon('error', { kind: 'timeout' });
    return NextResponse.json({ error: '生成超时，请重试' }, { status: 504 });
  }
  if (e instanceof ProviderRateLimitError) {
    logTryon('error', { kind: 'rate-limit' });
    return NextResponse.json({ error: '当前使用人数较多，请稍后再试' }, { status: 429 });
  }
  if (e instanceof ProviderAuthError) {
    // 鉴权失败是服务端配置问题、用户重试无用，记明细但对外只给通用文案。
    logTryon('error', { kind: 'auth', message: (e as Error).message });
    return NextResponse.json({ error: '服务暂时不可用，请稍后再试' }, { status: 502 });
  }
  logTryon('error', { kind: 'provider', message: e instanceof Error ? e.message : String(e) });
  return NextResponse.json({ error: '生成失败，请重试' }, { status: 502 });
}

export async function POST(req: Request): Promise<Response> {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: '请求格式错误' }, { status: 400 });
  }

  const personField = form.get('personImage');
  const garmentField = form.get('garmentImage');
  const person = personField instanceof File ? personField : null;
  const garment = garmentField instanceof File ? garmentField : null;

  const personErr = validateImage(person, '人物照片');
  if (personErr) return NextResponse.json({ error: personErr.message }, { status: 400 });
  const garmentErr = validateImage(garment, '服装图片');
  if (garmentErr) return NextResponse.json({ error: garmentErr.message }, { status: 400 });

  const personBuf = Buffer.from(await person!.arrayBuffer());
  const garmentBuf = Buffer.from(await garment!.arrayBuffer());

  const startedAt = Date.now();
  logTryon('request', { personBytes: personBuf.byteLength, garmentBytes: garmentBuf.byteLength });
  try {
    const result = await withTimeout(
      getProvider().generate(personBuf, garmentBuf),
      GENERATE_TIMEOUT_MS,
    );
    const resultImage = `data:${result.contentType};base64,${result.image.toString('base64')}`;
    logTryon('response', { status: 200, elapsedMs: Date.now() - startedAt, category: result.category });
    return NextResponse.json({ resultImage, category: result.category });
  } catch (e) {
    logTryon('response', { status: 'error', elapsedMs: Date.now() - startedAt });
    return errorResponse(e);
  }
}
