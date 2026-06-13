import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import { POST } from '@/app/api/tryon/route';

async function solid(color: string): Promise<File> {
  const buf = await sharp({
    create: { width: 100, height: 100, channels: 3, background: color },
  }).png().toBuffer();
  return new File([buf], 'img.png', { type: 'image/png' });
}

function reqWith(form: FormData): Request {
  return new Request('http://localhost/api/tryon', { method: 'POST', body: form });
}

describe('POST /api/tryon', () => {
  it('400 when person image missing', async () => {
    const form = new FormData();
    form.set('garmentImage', await solid('blue'));
    const res = await POST(reqWith(form));
    expect(res.status).toBe(400);
  });

  it('200 with result data url and category for valid input', async () => {
    const form = new FormData();
    form.set('personImage', await solid('red'));
    form.set('garmentImage', await solid('blue'));
    const res = await POST(reqWith(form));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.resultImage).toMatch(/^data:image\/png;base64,/);
    expect(body.category).toBe('top');
  });
});
