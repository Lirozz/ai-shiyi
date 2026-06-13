import sharp from 'sharp';
import type { TryOnProvider, TryOnResult } from './types';

const WIDTH = 768;
const HEIGHT = 1024;

export class MockTryOnProvider implements TryOnProvider {
  constructor(private readonly delayMs = 2000) {}

  async generate(person: Buffer, garment: Buffer): Promise<TryOnResult> {
    if (this.delayMs > 0) {
      await new Promise((r) => setTimeout(r, this.delayMs));
    }

    const base = await sharp(person).resize(WIDTH, HEIGHT, { fit: 'cover' }).toBuffer();
    const thumb = await sharp(garment).resize(180, 180, { fit: 'cover' }).toBuffer();

    const watermark = Buffer.from(
      `<svg width="${WIDTH}" height="${HEIGHT}">
        <rect x="0" y="${HEIGHT - 70}" width="${WIDTH}" height="70" fill="black" fill-opacity="0.45"/>
        <text x="50%" y="${HEIGHT - 28}" font-family="sans-serif" font-size="34"
              fill="white" text-anchor="middle" letter-spacing="2">TRY-ON PREVIEW</text>
      </svg>`,
    );

    const image = await sharp(base)
      .composite([
        { input: thumb, top: 20, left: WIDTH - 200 },
        { input: watermark, top: 0, left: 0 },
      ])
      .png()
      .toBuffer();

    return { image, category: 'top', contentType: 'image/png' };
  }
}
