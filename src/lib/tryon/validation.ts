export const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_BYTES = 10 * 1024 * 1024;

export interface ValidationError {
  code: 'missing' | 'type' | 'size';
  message: string;
}

export function validateImage(file: File | null, label: string): ValidationError | null {
  if (!file) return { code: 'missing', message: `请上传${label}` };
  if (!ALLOWED_TYPES.includes(file.type)) {
    return { code: 'type', message: `${label}格式不支持，请上传 JPG / PNG / WebP` };
  }
  if (file.size > MAX_BYTES) {
    return { code: 'size', message: `${label}超过 10MB，请换一张` };
  }
  return null;
}
