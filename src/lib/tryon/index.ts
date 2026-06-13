import type { TryOnProvider } from './types';
import { MockTryOnProvider } from './mock-provider';
import { ArkTryOnProvider } from './ark-provider';

let cached: TryOnProvider | null = null;

export function getProvider(): TryOnProvider {
  if (cached) return cached;
  const name = process.env.TRYON_PROVIDER ?? 'mock';
  switch (name) {
    case 'mock':
      cached = new MockTryOnProvider();
      break;
    case 'ark': {
      const apiKey = process.env.ARK_API_KEY;
      if (!apiKey) throw new Error('ARK_API_KEY is not set');
      cached = new ArkTryOnProvider({
        apiKey,
        model: process.env.ARK_MODEL,
        baseUrl: process.env.ARK_BASE_URL,
      });
      break;
    }
    default:
      throw new Error(`Unknown TRYON_PROVIDER: ${name}`);
  }
  return cached;
}

export type { TryOnProvider } from './types';
