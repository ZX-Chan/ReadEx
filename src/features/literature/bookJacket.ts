import { SCENES, type Illustration } from '../appearance/appearance.ts';

export type Jacket = { scene: Illustration } | { image: string; page: number };
export const sceneDye: Record<Illustration, number> = { pine: 0, coast: 5, sakura: 2, orbit: 4, rain: 3, snow: 1, whale: 6, cloud: 7 };

export function jacketSize(width: number, height: number) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) return null;
  const scale = Math.min(1, 520 / width, 246 / height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

// Only a local, downsampled raster or a known scene can become a jacket.
// In particular never use file paths or external URLs from storage.
export function readJacket(raw: unknown): Jacket | null {
  if (!raw || typeof raw !== 'object') return null;
  if ('scene' in raw) {
    const scene = SCENES.find(name => name === raw.scene);
    if (scene) return { scene };
  }
  if ('image' in raw && 'page' in raw && typeof raw.page === 'number' &&
      Number.isSafeInteger(raw.page) && raw.page > 0 &&
      typeof raw.image === 'string' && raw.image.length <= 720000 &&
      /^data:image\/(?:webp|png);base64,[a-zA-Z0-9+/]+={0,2}$/.test(raw.image)) {
    return { image: raw.image, page: raw.page };
  }
  return null;
}
