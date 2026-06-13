import type { TryOnProvider } from './types';
import { MockTryOnProvider } from './mock-provider';

let cached: TryOnProvider | null = null;

export function getProvider(): TryOnProvider {
  if (cached) return cached;
  const name = process.env.TRYON_PROVIDER ?? 'mock';
  switch (name) {
    case 'mock':
      cached = new MockTryOnProvider();
      break;
    default:
      throw new Error(`Unknown TRYON_PROVIDER: ${name}`);
  }
  return cached;
}

export type { TryOnProvider } from './types';
