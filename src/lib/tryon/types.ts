export type GarmentCategory = 'top' | 'bottom' | 'dress';

export interface TryOnResult {
  image: Buffer;
  category: GarmentCategory;
  /** 结果图的 MIME 类型，路由据此拼 data URL 前缀（如 'image/png' | 'image/jpeg'）。 */
  contentType: string;
}

export interface TryOnProvider {
  generate(person: Buffer, garment: Buffer): Promise<TryOnResult>;
}
