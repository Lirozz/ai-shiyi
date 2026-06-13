import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import { MockTryOnProvider } from '@/lib/tryon/mock-provider';

async function solid(color: string): Promise<Buffer> {
  return sharp({
    create: { width: 200, height: 200, channels: 3, background: color },
  }).png().toBuffer();
}

describe('MockTryOnProvider', () => {
  it('returns a 768x1024 png and a category', async () => {
    const provider = new MockTryOnProvider(0);
    const result = await provider.generate(await solid('red'), await solid('blue'));
    expect(result.category).toBe('top');
    const meta = await sharp(result.image).metadata();
    expect(meta.width).toBe(768);
    expect(meta.height).toBe(1024);
    expect(meta.format).toBe('png');
  });
});
