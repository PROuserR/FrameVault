/**
 * @module gifService
 * Server-side animated GIF creation service backing `GET|POST /api/gif`.
 * Decodes input frames via `sharp`, builds forward/reverse/boomerang + crossfade timelines
 * using `gifMakerLogic`, applies optional XML-escaped caption banners, and encodes GIF89a
 * binaries with `gifEncoder`.
 */
import sharp, { type Metadata } from 'sharp';
import {
  buildGifSequence,
  clampFps,
  clampLoopCount,
  computeGifCanvasDimensions,
  DEFAULT_GIF_CONFIG,
  estimateTotalGifDurationMs,
  type GifAspectPreset,
  type GifCaptionPosition,
  type GifFitMode,
  type GifMakerConfig,
  type GifPlaybackOrder,
} from '@/utils/gif-maker/gifMakerLogic.ts';
import { type GifFrameRgbaInput } from '@/utils/gif-maker/gifEncoder.ts';
import { encodeAnimatedGifOffThread } from './gifWorkerManager.ts';
import { withWorkloadLimit } from './workloadGovernor.ts';
import {
  decodeInputBase64Image,
  fetchPublicImageBuffer,
  ImageProcessError,
} from './imageProcessService.ts';

export const MAX_GIF_INPUT_FRAMES = 40;
export const MAX_GIF_OUTPUT_STEPS = 120;
export const MAX_GIF_EDGE_PX = 960;

export interface GifFrameSourceInput {
  imageUrl?: string;
  imageBase64?: string;
}

export interface GifCreateOptions {
  fps: number;
  playbackOrder: GifPlaybackOrder;
  loopCount: number;
  aspectPreset: GifAspectPreset;
  maxEdge: number;
  customWidth: number;
  customHeight: number;
  fitMode: GifFitMode;
  backgroundColor: string;
  crossfadeFrames: number;
  dither: boolean;
  captionText: string;
  captionPosition: GifCaptionPosition;
  responseType: 'binary' | 'json';
}

export interface GifCreateResult {
  buffer: Buffer;
  width: number;
  height: number;
  inputFrameCount: number;
  sequenceStepCount: number;
  durationMs: number;
  sizeBytes: number;
  mimeType: 'image/gif';
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeHexColor(raw: unknown, fallback = '#090A0F'): string {
  if (typeof raw === 'string' && /^#[0-9a-f]{6}$/i.test(raw.trim())) {
    return raw.trim();
  }
  return fallback;
}

function parseHexToRgba(hex: string): { r: number; g: number; b: number; alpha: number } {
  const clean = sanitizeHexColor(hex).slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
    alpha: 1,
  };
}

export function parseGifRequestOptions(raw: Record<string, any> = {}): GifCreateOptions {
  const validOrders = new Set<GifPlaybackOrder>(['forward', 'reverse', 'boomerang']);
  const validAspects = new Set<GifAspectPreset>([
    'original',
    'square',
    'landscape',
    'portrait',
    'story',
    'custom',
  ]);
  const validFits = new Set<GifFitMode>(['cover', 'contain']);
  const validCaptions = new Set<GifCaptionPosition>(['none', 'bottom', 'top']);

  const playbackOrder: GifPlaybackOrder = validOrders.has(raw.playbackOrder)
    ? raw.playbackOrder
    : DEFAULT_GIF_CONFIG.playbackOrder;
  const aspectPreset: GifAspectPreset = validAspects.has(raw.aspectPreset)
    ? raw.aspectPreset
    : DEFAULT_GIF_CONFIG.aspectPreset;
  const fitMode: GifFitMode = validFits.has(raw.fitMode)
    ? raw.fitMode
    : DEFAULT_GIF_CONFIG.fitMode;
  const captionPosition: GifCaptionPosition = validCaptions.has(raw.captionPosition)
    ? raw.captionPosition
    : DEFAULT_GIF_CONFIG.captionPosition;

  const maxEdgeRaw = Number(raw.maxEdge ?? DEFAULT_GIF_CONFIG.maxEdge);
  const maxEdge = Number.isFinite(maxEdgeRaw)
    ? Math.max(120, Math.min(MAX_GIF_EDGE_PX, Math.round(maxEdgeRaw)))
    : DEFAULT_GIF_CONFIG.maxEdge;

  const customWidthRaw = Number(raw.customWidth ?? raw.width ?? DEFAULT_GIF_CONFIG.customWidth);
  const customHeightRaw = Number(raw.customHeight ?? raw.height ?? DEFAULT_GIF_CONFIG.customHeight);

  const crossfadeRaw = Number(raw.crossfadeFrames ?? DEFAULT_GIF_CONFIG.crossfadeFrames);
  const crossfadeFrames = Number.isFinite(crossfadeRaw)
    ? Math.max(0, Math.min(3, Math.round(crossfadeRaw)))
    : 0;

  return {
    fps: clampFps(Number(raw.fps ?? DEFAULT_GIF_CONFIG.fps)),
    playbackOrder,
    loopCount: clampLoopCount(Number(raw.loopCount ?? DEFAULT_GIF_CONFIG.loopCount)),
    aspectPreset,
    maxEdge,
    customWidth: Number.isFinite(customWidthRaw)
      ? Math.max(64, Math.min(MAX_GIF_EDGE_PX, Math.round(customWidthRaw)))
      : DEFAULT_GIF_CONFIG.customWidth,
    customHeight: Number.isFinite(customHeightRaw)
      ? Math.max(64, Math.min(MAX_GIF_EDGE_PX, Math.round(customHeightRaw)))
      : DEFAULT_GIF_CONFIG.customHeight,
    fitMode,
    backgroundColor: sanitizeHexColor(raw.backgroundColor, DEFAULT_GIF_CONFIG.backgroundColor),
    crossfadeFrames,
    dither: raw.dither !== undefined ? Boolean(raw.dither) : DEFAULT_GIF_CONFIG.dither,
    captionText: typeof raw.captionText === 'string' ? raw.captionText.trim().slice(0, 120) : '',
    captionPosition,
    responseType:
      typeof raw.responseType === 'string' && raw.responseType.toLowerCase() === 'json'
        ? 'json'
        : 'binary',
  };
}

function buildCaptionSvgBuffer(
  text: string,
  width: number,
  height: number,
  position: GifCaptionPosition
): Buffer | null {
  const clean = text.trim();
  if (!clean || position === 'none') return null;

  const fontSize = Math.max(12, Math.min(28, Math.round(width * 0.044)));
  const barHeight = Math.round(fontSize * 1.9);
  const yBar = position === 'top' ? 0 : Math.max(0, height - barHeight);
  const yText = yBar + Math.round(barHeight * 0.68);
  const escaped = escapeXml(clean);

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">`,
    `<rect x="0" y="${yBar}" width="${width}" height="${barHeight}" fill="rgba(9,10,15,0.72)"/>`,
    `<text x="${Math.round(width / 2)}" y="${yText}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="${fontSize}" font-weight="700" fill="#F8FAFC">${escaped}</text>`,
    `</svg>`,
  ].join('');
  return Buffer.from(svg, 'utf8');
}

export async function createAnimatedGifFromBuffers(
  frameBuffers: Buffer[],
  options: GifCreateOptions,
  runtimeOpts?: {
    signal?: AbortSignal;
    onEncodeProgress?: (completedFrames: number, totalFrames: number) => void;
  }
): Promise<GifCreateResult> {
  if (!frameBuffers || frameBuffers.length === 0) {
    throw new ImageProcessError('At least one image frame is required to build a GIF.', 400);
  }
  if (frameBuffers.length > MAX_GIF_INPUT_FRAMES) {
    throw new ImageProcessError(
      `GIF creation supports up to ${MAX_GIF_INPUT_FRAMES} input frames per request.`,
      400
    );
  }

  // Probe first frame dimensions for `aspectPreset === 'original'`
  let firstMeta: Metadata;
  try {
    firstMeta = await withWorkloadLimit(
      'sharp',
      () =>
        sharp(frameBuffers[0], { animated: false, limitInputPixels: 100_000_000 })
          .rotate()
          .metadata(),
      { signal: runtimeOpts?.signal }
    );
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err;
    throw new ImageProcessError('Unable to decode the first image frame.', 422);
  }

  const dims = computeGifCanvasDimensions(
    {
      aspectPreset: options.aspectPreset,
      maxEdge: options.maxEdge,
      customWidth: options.customWidth,
      customHeight: options.customHeight,
    },
    firstMeta.width && firstMeta.height
      ? { width: firstMeta.width, height: firstMeta.height }
      : undefined
  );

  const bgRgba = parseHexToRgba(options.backgroundColor);
  const normalizedFrames: Uint8ClampedArray[] = [];

  for (let i = 0; i < frameBuffers.length; i++) {
    if (runtimeOpts?.signal?.aborted) {
      throw new ImageProcessError('GIF creation was cancelled.', 499);
    }
    try {
      const { data } = await withWorkloadLimit(
        'sharp',
        () =>
          sharp(frameBuffers[i], {
            animated: false,
            limitInputPixels: 100_000_000,
          })
            .rotate()
            .resize(dims.width, dims.height, {
              fit: options.fitMode === 'cover' ? 'cover' : 'contain',
              position: 'centre',
              background: bgRgba,
            })
            .flatten({ background: bgRgba })
            .ensureAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true }),
        { signal: runtimeOpts?.signal }
      );

      normalizedFrames.push(new Uint8ClampedArray(data));
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') throw err;
      throw new ImageProcessError(`Frame ${i + 1} is not a supported or valid image.`, 422);
    }
  }

  const sequence = buildGifSequence(normalizedFrames.length, {
    fps: options.fps,
    playbackOrder: options.playbackOrder,
    crossfadeFrames: options.crossfadeFrames,
  }).slice(0, MAX_GIF_OUTPUT_STEPS);

  const captionSvg = buildCaptionSvgBuffer(
    options.captionText,
    dims.width,
    dims.height,
    options.captionPosition
  );

  const rgbaInputs: GifFrameRgbaInput[] = [];
  for (const step of sequence) {
    const primary = normalizedFrames[step.primaryIndex];
    let frameRgba: Uint8ClampedArray;

    if (step.secondaryIndex !== null && step.blendFactor > 0) {
      const secondary = normalizedFrames[step.secondaryIndex];
      const blended = new Uint8ClampedArray(primary.length);
      const t = step.blendFactor;
      const inv = 1 - t;
      for (let p = 0; p < primary.length; p += 4) {
        blended[p] = Math.round(primary[p] * inv + secondary[p] * t);
        blended[p + 1] = Math.round(primary[p + 1] * inv + secondary[p + 1] * t);
        blended[p + 2] = Math.round(primary[p + 2] * inv + secondary[p + 2] * t);
        blended[p + 3] = 255;
      }
      frameRgba = blended;
    } else {
      frameRgba = primary;
    }

    if (captionSvg) {
      const composited = await withWorkloadLimit(
        'sharp',
        () =>
          sharp(
            Buffer.from(frameRgba.buffer, frameRgba.byteOffset, frameRgba.byteLength),
            { raw: { width: dims.width, height: dims.height, channels: 4 } }
          )
            .composite([{ input: captionSvg, top: 0, left: 0 }])
            .raw()
            .toBuffer(),
        { signal: runtimeOpts?.signal }
      );
      frameRgba = new Uint8ClampedArray(composited);
    }

    rgbaInputs.push({
      rgba: frameRgba,
      width: dims.width,
      height: dims.height,
      delayMs: step.delayMs,
    });
  }

  const encoded = await encodeAnimatedGifOffThread(rgbaInputs, {
    width: dims.width,
    height: dims.height,
    loopCount: options.loopCount,
    dither: options.dither,
    signal: runtimeOpts?.signal,
    onProgress: runtimeOpts?.onEncodeProgress,
  });

  const buffer = Buffer.from(encoded);
  return {
    buffer,
    width: dims.width,
    height: dims.height,
    inputFrameCount: frameBuffers.length,
    sequenceStepCount: sequence.length,
    durationMs: estimateTotalGifDurationMs(sequence),
    sizeBytes: buffer.byteLength,
    mimeType: 'image/gif',
  };
}

export async function resolveGifInputFrameBuffers(
  frames: Array<string | GifFrameSourceInput>
): Promise<Buffer[]> {
  if (!Array.isArray(frames) || frames.length === 0) {
    throw new ImageProcessError('Provide a non-empty "frames" array of URLs or base64 images.', 400);
  }
  if (frames.length > MAX_GIF_INPUT_FRAMES) {
    throw new ImageProcessError(
      `A maximum of ${MAX_GIF_INPUT_FRAMES} frames is allowed per animated GIF request.`,
      400
    );
  }

  const buffers: Buffer[] = [];
  for (let i = 0; i < frames.length; i++) {
    const entry = frames[i];
    if (typeof entry === 'string') {
      const trimmed = entry.trim();
      if (/^data:image\//i.test(trimmed) || !/^https?:\/\//i.test(trimmed)) {
        buffers.push(decodeInputBase64Image(trimmed));
      } else {
        buffers.push(await fetchPublicImageBuffer(trimmed));
      }
      continue;
    }

    if (entry && typeof entry === 'object') {
      if (typeof entry.imageBase64 === 'string' && entry.imageBase64.trim()) {
        buffers.push(decodeInputBase64Image(entry.imageBase64));
        continue;
      }
      if (typeof entry.imageUrl === 'string' && entry.imageUrl.trim()) {
        buffers.push(await fetchPublicImageBuffer(entry.imageUrl));
        continue;
      }
    }

    throw new ImageProcessError(`Frame at index ${i} is missing imageUrl or imageBase64.`, 400);
  }

  return buffers;
}
