export type GarmentCategory = 'top' | 'bottom' | 'dress';

export interface TryOnResult {
  image: Buffer;
  category: GarmentCategory;
}

export interface TryOnProvider {
  generate(person: Buffer, garment: Buffer): Promise<TryOnResult>;
}
