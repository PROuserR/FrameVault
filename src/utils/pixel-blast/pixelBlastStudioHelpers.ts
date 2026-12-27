import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import type { PixelBlastImageItem } from '@/utils/pixel-blast/pixelBlastAssets';

export type ImageDeckTab = 'curated' | 'capture' | 'tray';
export type PixelBlastViewMode = 'standard' | 'full';
export type PixelBlastOpponentMode = 'solo' | 'rival';
export type RaceEndReason = 'completed' | 'player_stuck' | 'rival_stuck';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

export interface Star {
  x: number;
  y: number;
  speed: number;
  size: number;
  alpha: number;
}

export interface CodeGlyph {
  char: string;
  color: string;
  speed: number;
  phase: number;
}

export const ASCII_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@#$%&*+=-';
export const CODE_COLORS = [
  '#38bdf8',
  '#4ade80',
  '#c084fc',
  '#fbbf24',
  '#fb7185',
  '#2dd4bf',
  '#818cf8',
];

function inferImageFormat(filename: string): ScrapedImage['format'] {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.png')) return 'png';
  if (lower.endsWith('.webp')) return 'webp';
  if (lower.endsWith('.gif')) return 'gif';
  if (lower.endsWith('.avif')) return 'avif';
  if (lower.endsWith('.svg')) return 'svg';
  return 'jpg';
}

export function toScrapedImage(item: PixelBlastImageItem): ScrapedImage {
  const w = item.width || 1024;
  const h = item.height || 1024;
  return {
    id: `pb-${item.id}-${Date.now()}`,
    thumbnailUrl: item.thumbnailUrl || item.url,
    fullUrl: item.url,
    isUnshrunk: false,
    unshrinkMethod: 'Pixel Blast Studio',
    altText: item.title,
    format: inferImageFormat(item.filename),
    width: w,
    height: h,
    aspectRatio: `${w}:${h}`,
    resolutionTier: w >= 1920 ? '4k' : w >= 1000 ? 'hd' : 'medium',
    filename: item.filename,
    sourceContext: 'Pixel Blast',
  };
}

export function fromScrapedImage(
  img: ScrapedImage,
  sourceKind: 'capture' | 'tray',
  sourceLabel: string
): PixelBlastImageItem {
  return {
    id: `${sourceKind}-${img.id}`,
    title: img.altText || img.filename || 'FrameVault Image',
    sourceLabel,
    sourceKind,
    url: img.fullUrl || img.thumbnailUrl,
    thumbnailUrl: img.thumbnailUrl || img.fullUrl,
    filename: img.filename || 'pixel_blast_image.jpg',
    width: img.width,
    height: img.height,
  };
}

const DIRECT_SQLITE_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);

export async function prepareImageBlobForSqlite(
  file: Blob,
  filename: string
): Promise<{ blob: Blob; filename: string; width?: number; height?: number } | null> {
  const mime = (file.type || '').toLowerCase();
  if (DIRECT_SQLITE_IMAGE_MIMES.has(mime) && file.size > 0 && file.size <= 9_500_000) {
    return { blob: file, filename };
  }
  if (typeof document === 'undefined' || typeof URL === 'undefined') return null;

  const tempUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('decode failed'));
      el.src = tempUrl;
    });
    const natW = img.naturalWidth || 1024;
    const natH = img.naturalHeight || 1024;
    const maxDim = 2048;
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const w = Math.max(1, Math.round(natW * scale));
    const h = Math.max(1, Math.round(natH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const outBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/webp', 0.9)
    );
    if (!outBlob) return null;
    const baseName = filename.replace(/\.[^.]+$/, '') || 'artwork';
    return { blob: outBlob, filename: `${baseName}.webp`, width: w, height: h };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(tempUrl);
  }
}

export function drawBeveledBlock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  outer: string,
  inner: string,
  alpha = 1
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  const pad = Math.max(1, Math.floor(size * 0.08));
  const stroke = Math.max(1.5, Math.floor(size * 0.09));
  ctx.fillStyle = '#09090b';
  ctx.fillRect(x + 0.5, y + 0.5, size - 1, size - 1);

  ctx.strokeStyle = outer;
  ctx.lineWidth = stroke;
  ctx.strokeRect(
    x + stroke * 0.6,
    y + stroke * 0.6,
    size - stroke * 1.2,
    size - stroke * 1.2
  );

  const innerPad = Math.max(stroke + 1, pad + stroke * 0.7);
  if (size - innerPad * 2 > 1) {
    ctx.fillStyle = inner;
    ctx.fillRect(x + innerPad, y + innerPad, size - innerPad * 2, size - innerPad * 2);
  }
  ctx.restore();
}
