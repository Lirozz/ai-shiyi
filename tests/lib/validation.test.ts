import { describe, it, expect } from 'vitest';
import { validateImage } from '@/lib/tryon/validation';

function fakeFile(type: string, size: number): File {
  const blob = new Blob([new Uint8Array(size)], { type });
  return new File([blob], 'x', { type });
}

describe('validateImage', () => {
  it('rejects missing file', () => {
    expect(validateImage(null, '人物照片')?.code).toBe('missing');
  });
  it('rejects wrong type', () => {
    expect(validateImage(fakeFile('application/pdf', 10), '人物照片')?.code).toBe('type');
  });
  it('rejects oversize file', () => {
    expect(validateImage(fakeFile('image/png', 11 * 1024 * 1024), '人物照片')?.code).toBe('size');
  });
  it('accepts valid png', () => {
    expect(validateImage(fakeFile('image/png', 1024), '人物照片')).toBeNull();
  });
});
