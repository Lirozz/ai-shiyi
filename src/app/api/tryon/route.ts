import { NextResponse } from 'next/server';
import { getProvider } from '@/lib/tryon';
import { validateImage } from '@/lib/tryon/validation';
import { withTimeout, TimeoutError } from '@/lib/tryon/timeout';

export const runtime = 'nodejs';

const GENERATE_TIMEOUT_MS = 60_000;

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

  try {
    const result = await withTimeout(
      getProvider().generate(personBuf, garmentBuf),
      GENERATE_TIMEOUT_MS,
    );
    const resultImage = `data:image/png;base64,${result.image.toString('base64')}`;
    return NextResponse.json({ resultImage, category: result.category });
  } catch (e) {
    if (e instanceof TimeoutError) {
      return NextResponse.json({ error: '生成超时，请重试' }, { status: 504 });
    }
    return NextResponse.json({ error: '生成失败，请重试' }, { status: 502 });
  }
}
