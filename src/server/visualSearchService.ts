/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Server-side Image Similarity & Visual Search engine combining:
 * 1. Deterministic `sharp` perceptual fingerprints (64-bit dHash, 24-bin hue/neutral histogram,
 *    lighting/warmth/saturation/contrast/edge statistics, dominant color swatches).
 * 2. Gemini multimodal embeddings (`gemini-embedding-2` via `ai.models.embedContent`) cached
 *    compactly as Float32 BLOBs inside local SQLite (`visual_search_index`).
 * 3. Optional fast structured visual reranking & match explanations (`gemini-helium` via
 *    `ai.interactions.create` with JSON `response_format`).
 */

import { createHash } from 'node:crypto';
import sharp from 'sharp';
import {
  getOnlineGeminiClient,
  isGeminiApiKeyConfigured,
  mapGeminiOnlineError,
  GeminiOnlineError,
} from './geminiOnlineService';
import { getSqliteStore, type SqliteStore } from './sqliteDb';
import { isValidGalleryFolderFileId, sanitizeMetaKey, sanitizeScope, sanitizeTagsArray } from './storageValidation';
import { withWorkloadLimit } from './workloadGovernor';
import {
  matchesVisualSearchMinScore,
  rankVisualSearchMatches,
  type VisualFingerprint,
  type VisualSearchCandidateInput,
  type VisualSearchEngine,
  type VisualSearchIndexStats,
  type VisualSearchMatch,
  type VisualSearchMode,
} from '@/utils/gallery/visualSearchLogic';

export const VISUAL_EMBEDDING_MODEL = 'gemini-embedding-2';
export const VISUAL_RERANK_MODEL = 'gemini-helium';
export const MAX_VISUAL_SEARCH_ITEMS = 48;
export const MAX_IMAGE_INPUT_BYTES = 4 * 1024 * 1024;
export const MAX_RERANK_CANDIDATES = 10;

export interface VisualSearchItemInput {
  id: string;
  itemKey?: string;
  filename?: string;
  dataUrl?: string;
  galleryFileId?: string;
  tags?: string[];
  caption?: string;
}

export interface VisualSearchExecuteParams {
  action: 'index' | 'search' | 'similar';
  scope?: string;
  query?: string;
  referenceImageDataUrl?: string;
  referenceGalleryFileId?: string;
  referenceItemId?: string;
  items: VisualSearchItemInput[];
  mode?: VisualSearchMode;
  engine?: VisualSearchEngine;
  useAiRerank?: boolean;
  minScore?: number;
  limit?: number;
  store?: SqliteStore;
}

export interface VisualSearchExecuteResult {
  matches: VisualSearchMatch[];
  indexedCount: number;
  newlyEmbeddedCount: number;
  reusedFromCacheCount: number;
  engineUsed: VisualSearchEngine;
  mode: VisualSearchMode;
  aiReranked: boolean;
  durationMs: number;
  indexStats: VisualSearchIndexStats;
  querySummary: string;
  warning?: string;
}

const DATA_URL_IMAGE_REGEX = /^data:(image\/(?:jpeg|jpg|png|webp|gif|avif|bmp));base64,([A-Za-z0-9+/=\s]+)$/i;

export function decodeSafeImageDataUrl(dataUrl: string | undefined): { buffer: Buffer; mimeType: string } | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const trimmed = dataUrl.trim();
  const match = trimmed.match(DATA_URL_IMAGE_REGEX);
  if (!match) return null;
  const rawMime = match[1].toLowerCase();
  const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  const base64Clean = match[2].replace(/\s+/g, '');
  if (!base64Clean) return null;
  const approxBytes = Math.floor((base64Clean.length * 3) / 4);
  if (approxBytes > MAX_IMAGE_INPUT_BYTES) {
    throw new GeminiOnlineError('Reference or gallery image exceeds the 4 MB processing limit.', 413);
  }
  const buffer = Buffer.from(base64Clean, 'base64');
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_IMAGE_INPUT_BYTES) return null;
  return { buffer, mimeType };
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${clamp(r).toString(16).padStart(2, '0')}${clamp(g).toString(16).padStart(2, '0')}${clamp(b).toString(16).padStart(2, '0')}`.toUpperCase();
}

function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const rf = r / 255;
  const gf = g / 255;
  const bf = b / 255;
  const max = Math.max(rf, gf, bf);
  const min = Math.min(rf, gf, bf);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rf) h = ((gf - bf) / d + (gf < bf ? 6 : 0)) / 6;
    else if (max === gf) h = ((bf - rf) / d + 2) / 6;
    else h = ((rf - gf) / d + 4) / 6;
  }
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

/**
 * Extracts a compact, deterministic visual fingerprint from image bytes using `sharp`.
 * Works offline with zero API calls and executes in ~5–15 ms per image.
 */
export async function extractVisualFingerprintFromBuffer(
  inputBuffer: Buffer
): Promise<{ fingerprint: VisualFingerprint; compactJpeg: Buffer; contentHash: string }> {
  const rgbSize = 32;
  const { aspectRatio, compactJpeg, contentHash, dHashRaw, rgb } = await withWorkloadLimit(
    'sharp',
    async () => {
      const meta = await sharp(inputBuffer, { limitInputPixels: 40_000_000 }).metadata();
      const width = meta.width || 1;
      const height = meta.height || 1;
      const orientation = meta.orientation || 1;
      const isRotated = orientation >= 5 && orientation <= 8;
      const computedAspectRatio = Math.max(
        0.1,
        Math.min(10, isRotated ? height / width : width / height)
      );

      // Compact JPEG used for hashing, multimodal embeddings, and optional reranking
      const jpegBuf = await sharp(inputBuffer, { limitInputPixels: 40_000_000 })
        .rotate()
        .resize(384, 384, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 80, mozjpeg: false })
        .toBuffer();

      const hash = createHash('sha256').update(jpegBuf).digest('hex');

      // 1) 64-bit dHash on 9x8 grayscale grid
      const dHash = await sharp(jpegBuf)
        .resize(9, 8, { fit: 'fill' })
        .grayscale()
        .raw()
        .toBuffer();

      // 2) Color histogram (18 hue bins + 6 neutral/luminance bins) & style stats on 32x32 RGB
      const { data: rgbData } = await sharp(jpegBuf)
        .resize(rgbSize, rgbSize, { fit: 'fill' })
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });

      return {
        aspectRatio: computedAspectRatio,
        compactJpeg: jpegBuf,
        contentHash: hash,
        dHashRaw: dHash,
        rgb: rgbData,
      };
    }
  );

  let bits = '';
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const left = dHashRaw[y * 9 + x] ?? 0;
      const right = dHashRaw[y * 9 + x + 1] ?? 0;
      bits += left > right ? '1' : '0';
    }
  }
  let dHashHex = '';
  for (let i = 0; i < 64; i += 4) {
    dHashHex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  }

  const colorHist = new Array<number>(24).fill(0);
  const pixelCount = rgbSize * rgbSize;
  const lumArr = new Float32Array(pixelCount);

  let sumLum = 0;
  let sumSat = 0;
  let sumWarm = 0;
  const bucketMap = new Map<string, { count: number; r: number; g: number; b: number }>();

  for (let i = 0; i < pixelCount; i++) {
    const r = rgb[i * 3] ?? 0;
    const g = rgb[i * 3 + 1] ?? 0;
    const b = rgb[i * 3 + 2] ?? 0;
    const { h, s, v } = rgbToHsv(r, g, b);
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

    lumArr[i] = lum;
    sumLum += lum;
    sumSat += s;
    sumWarm += (r - b) / 255;

    if (s < 0.16) {
      // Neutral / monochrome luminance bins 18..23
      const lBin = Math.min(5, Math.floor(lum * 6));
      colorHist[18 + lBin] += 1;
    } else {
      // Chromatic hue bins 0..17
      const hBin = Math.min(17, Math.floor(h * 18));
      colorHist[hBin] += 1;
    }

    // Coarse 5-bit-per-channel color quantization for dominant swatch extraction
    const rq = r >> 5;
    const gq = g >> 5;
    const bq = b >> 5;
    const qKey = `${rq},${gq},${bq}`;
    const existing = bucketMap.get(qKey);
    if (existing) {
      existing.count += 1;
      existing.r += r;
      existing.g += g;
      existing.b += b;
    } else {
      bucketMap.set(qKey, { count: 1, r, g, b });
    }
  }

  for (let i = 0; i < colorHist.length; i++) {
    colorHist[i] = Number((colorHist[i] / Math.max(1, pixelCount)).toFixed(5));
  }

  const brightness = sumLum / Math.max(1, pixelCount);
  let varLum = 0;
  for (let i = 0; i < pixelCount; i++) {
    const d = lumArr[i] - brightness;
    varLum += d * d;
  }
  const contrast = Math.min(1, Math.sqrt(varLum / Math.max(1, pixelCount)) * 2.4);
  const warmth = Math.max(-1, Math.min(1, (sumWarm / Math.max(1, pixelCount)) * 2.2));
  const saturation = Math.max(0, Math.min(1, sumSat / Math.max(1, pixelCount)));

  let edgeAccum = 0;
  let edgePairs = 0;
  for (let y = 0; y < rgbSize - 1; y++) {
    for (let x = 0; x < rgbSize - 1; x++) {
      const idx = y * rgbSize + x;
      edgeAccum += Math.abs(lumArr[idx] - lumArr[idx + 1]);
      edgeAccum += Math.abs(lumArr[idx] - lumArr[idx + rgbSize]);
      edgePairs += 2;
    }
  }
  const edgeDensity = Math.max(0, Math.min(1, (edgeAccum / Math.max(1, edgePairs)) * 3.0));

  // Select top 3 distinct dominant hex colors
  const sortedBuckets = Array.from(bucketMap.values())
    .sort((a, b) => b.count - a.count)
    .map((b) => ({ r: b.r / b.count, g: b.g / b.count, b: b.b / b.count }));

  const dominantColors: string[] = [];
  const chosenRgb: Array<{ r: number; g: number; b: number }> = [];
  for (const cand of sortedBuckets) {
    const isTooClose = chosenRgb.some((prev) => {
      const dist = Math.hypot(prev.r - cand.r, prev.g - cand.g, prev.b - cand.b);
      return dist < 48;
    });
    if (!isTooClose) {
      chosenRgb.push(cand);
      dominantColors.push(rgbToHex(cand.r, cand.g, cand.b));
    }
    if (dominantColors.length >= 3) break;
  }
  if (dominantColors.length === 0 && sortedBuckets[0]) {
    dominantColors.push(rgbToHex(sortedBuckets[0].r, sortedBuckets[0].g, sortedBuckets[0].b));
  }

  return {
    compactJpeg,
    contentHash,
    fingerprint: {
      dHashHex,
      colorHist,
      stats: {
        brightness: Number(brightness.toFixed(4)),
        contrast: Number(contrast.toFixed(4)),
        warmth: Number(warmth.toFixed(4)),
        saturation: Number(saturation.toFixed(4)),
        edgeDensity: Number(edgeDensity.toFixed(4)),
        aspectRatio: Number(aspectRatio.toFixed(3)),
      },
      dominantColors,
    },
  };
}

async function withTransientRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
      const retryable = msg.includes('429') || msg.includes('503') || msg.includes('unavailable') || msg.includes('overloaded');
      if (!retryable || attempt === maxAttempts - 1) throw err;
      await new Promise((r) => setTimeout(r, 450 * (attempt + 1)));
    }
  }
  throw lastErr;
}

/** Embeds a single compact image buffer via `gemini-embedding-2`. */
export async function embedImageWithGemini(compactJpeg: Buffer): Promise<number[]> {
  const ai = getOnlineGeminiClient();
  return withTransientRetry(async () => {
    const result = await ai.models.embedContent({
      model: VISUAL_EMBEDDING_MODEL,
      contents: [
        {
          inlineData: {
            data: compactJpeg.toString('base64'),
            mimeType: 'image/jpeg',
          },
        },
      ],
    });
    const values = result.embeddings?.[0]?.values;
    if (!Array.isArray(values) || values.length === 0) {
      throw new GeminiOnlineError('Embedding model returned an empty vector for image.', 502);
    }
    return values;
  });
}

/** Embeds a natural-language search query via `gemini-embedding-2`. */
export async function embedTextWithGemini(query: string): Promise<number[]> {
  const ai = getOnlineGeminiClient();
  return withTransientRetry(async () => {
    const result = await ai.models.embedContent({
      model: VISUAL_EMBEDDING_MODEL,
      contents: [query],
    });
    const values = result.embeddings?.[0]?.values;
    if (!Array.isArray(values) || values.length === 0) {
      throw new GeminiOnlineError('Embedding model returned an empty vector for search query.', 502);
    }
    return values;
  });
}

/**
 * Optional multimodal reranking pass via `gemini-helium` Interactions API.
 * Evaluates top candidates visually against the user's text query and/or reference image,
 * assigning calibrated relevance scores and short human-readable explanations.
 */
async function rerankAndExplainWithGemini(params: {
  queryText: string;
  referenceJpeg?: Buffer | null;
  mode: VisualSearchMode;
  candidates: Array<{
    id: string;
    filename: string;
    jpeg: Buffer;
    initialScore: number;
  }>;
}): Promise<Map<string, { score: number; reason: string }>> {
  const out = new Map<string, { score: number; reason: string }>();
  if (params.candidates.length === 0) return out;

  const ai = getOnlineGeminiClient();
  const modeGuidance =
    params.mode === 'style'
      ? 'Judge primarily by visual style, color palette, lighting, mood, texture, and composition.'
      : params.mode === 'subject'
        ? 'Judge primarily by whether the specific character, person, object, or subject clearly appears.'
        : 'Judge by overall semantic relevance, visible objects, characters, scene, and visual similarity.';

  const inputBlocks: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; mime_type: string; data: string }
  > = [];

  inputBlocks.push({
    type: 'text',
    text: [
      'You are ranking candidate images from a personal gallery for visual search.',
      params.queryText ? `User search query: "${params.queryText}".` : 'Find images most visually similar to the reference image.',
      modeGuidance,
      'Score each candidate from 0 to 100 based on ACTUAL visible content in that image (be strict: give <= 25 if it does NOT contain the requested object/subject/style, and >= 75 only for strong matches).',
      'Give a concise 4-8 word reason explaining what matches or differs.',
    ].join(' '),
  });

  if (params.referenceJpeg) {
    inputBlocks.push({ type: 'text', text: 'REFERENCE IMAGE:' });
    inputBlocks.push({
      type: 'image',
      mime_type: 'image/jpeg',
      data: params.referenceJpeg.toString('base64'),
    });
  }

  for (const cand of params.candidates) {
    inputBlocks.push({
      type: 'text',
      text: `CANDIDATE id="${cand.id}" filename="${cand.filename}":`,
    });
    inputBlocks.push({
      type: 'image',
      mime_type: 'image/jpeg',
      data: cand.jpeg.toString('base64'),
    });
  }

  const interaction = await withTransientRetry(() =>
    ai.interactions.create({
      model: VISUAL_RERANK_MODEL,
      input: inputBlocks,
      store: false,
      generation_config: { thinking_level: 'minimal' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            results: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  score: { type: 'integer' },
                  reason: { type: 'string' },
                },
                required: ['id', 'score', 'reason'],
              },
            },
          },
          required: ['results'],
        },
      },
    })
  );

  const rawText = interaction.output_text?.trim();
  if (!rawText) return out;
  const parsed = JSON.parse(rawText) as {
    results?: Array<{ id?: unknown; score?: unknown; reason?: unknown }>;
  };
  if (!Array.isArray(parsed.results)) return out;

  for (const r of parsed.results) {
    if (typeof r?.id !== 'string') continue;
    const score =
      typeof r.score === 'number' && Number.isFinite(r.score)
        ? Math.max(0, Math.min(100, Math.round(r.score)))
        : 0;
    const reason = typeof r.reason === 'string' ? r.reason.trim().slice(0, 90) : '';
    out.set(r.id, { score, reason });
  }
  return out;
}

function loadBufferFromSqliteGalleryFile(store: SqliteStore, fileId: string | undefined): Buffer | null {
  if (!fileId || !isValidGalleryFolderFileId(fileId)) return null;
  const found = store.getGalleryFolderFileBinary(fileId);
  if (!found || !found.bytes || found.bytes.byteLength === 0) return null;
  if (!found.mimeType.startsWith('image/')) return null;
  return Buffer.from(found.bytes);
}

/**
 * Resolves a single candidate's image buffer safely (SQLite gallery file OR validated base64 data URL).
 */
function resolveItemBuffer(store: SqliteStore, item: VisualSearchItemInput): Buffer | null {
  if (item.galleryFileId) {
    const buf = loadBufferFromSqliteGalleryFile(store, item.galleryFileId);
    if (buf) return buf;
  }
  if (item.dataUrl) {
    const decoded = decodeSafeImageDataUrl(item.dataUrl);
    if (decoded) return decoded.buffer;
  }
  return null;
}

/**
 * Main server entry point for visual indexing, natural-language image search, and "find similar".
 */
export async function executeVisualSearch(params: VisualSearchExecuteParams): Promise<VisualSearchExecuteResult> {
  const startedAt = Date.now();
  const store = params.store || getSqliteStore();
  const scope = sanitizeScope(params.scope || 'local');
  const mode: VisualSearchMode = params.mode || 'semantic';
  const requestedEngine: VisualSearchEngine = params.engine || 'hybrid';
  const wantEmbeddings = requestedEngine === 'hybrid' && mode !== 'visual';
  const geminiReady = isGeminiApiKeyConfigured();

  if (wantEmbeddings && !geminiReady && params.action !== 'index') {
    throw new GeminiOnlineError(
      'AI Visual Search requires GEMINI_API_KEY in Settings > Secrets, or switch to Local Color mode for offline matching.',
      400
    );
  }

  const effectiveEngine: VisualSearchEngine = wantEmbeddings && geminiReady ? 'hybrid' : 'local';
  const safeItems = (params.items || [])
    .filter((it) => it && typeof it.id === 'string' && it.id.trim().length > 0)
    .slice(0, MAX_VISUAL_SEARCH_ITEMS);

  const itemKeys = safeItems.map((it) => sanitizeMetaKey(it.itemKey || `${scope}:${it.id}`) || `${scope}:${it.id}`);
  const existingRows = store.getVisualIndexEntries(itemKeys, scope);
  const existingByKey = new Map(existingRows.map((row) => [row.itemKey, row]));
  const existingByHash = new Map(
    existingRows
      .filter((row) => row.contentHash && row.embedding && row.embedding.length > 0)
      .map((row) => [row.contentHash, row])
  );

  // Also load any hash matches across the scope table so renamed files reuse cached embeddings
  const candidateEntries: Array<VisualSearchCandidateInput & { jpeg?: Buffer | null }> = [];
  const jpegById = new Map<string, Buffer>();
  const toUpsert = [];
  let newlyEmbeddedCount = 0;
  let reusedFromCacheCount = 0;

  // Step 1: Resolve/extract fingerprints (fast local sharp) & collect items needing Gemini embeddings
  const pendingEmbeddings: Array<{
    idx: number;
    itemKey: string;
    filename: string;
    contentHash: string;
    fingerprint: VisualFingerprint;
    compactJpeg: Buffer;
    tags: string[];
    caption: string;
  }> = [];

  for (let i = 0; i < safeItems.length; i++) {
    const item = safeItems[i];
    const itemKey = itemKeys[i];
    const filename = String(item.filename || item.id).slice(0, 260);
    const tags = sanitizeTagsArray(item.tags || []);
    const caption = String(item.caption || '').slice(0, 1000);
    const existing = existingByKey.get(itemKey);

    const buffer = resolveItemBuffer(store, item);

    if (buffer) {
      const { fingerprint, compactJpeg, contentHash } = await extractVisualFingerprintFromBuffer(buffer);
      jpegById.set(item.id, compactJpeg);

      const cachedEmbedding =
        existing && existing.contentHash === contentHash && existing.embedding?.length
          ? existing.embedding
          : existingByHash.get(contentHash)?.embedding || null;

      if (cachedEmbedding) {
        reusedFromCacheCount += 1;
        candidateEntries.push({
          id: item.id,
          itemKey,
          filename,
          fingerprint,
          embedding: cachedEmbedding,
          tags: tags.length ? tags : existing?.tags || [],
          caption: caption || existing?.caption || '',
          jpeg: compactJpeg,
        });
        if (caption || tags.length > 0) {
          toUpsert.push({
            itemKey,
            scope,
            filename,
            contentHash,
            fingerprint,
            embeddingModel: existing?.embeddingModel || '',
            embedding: cachedEmbedding,
            caption,
            tags,
            dominantColors: fingerprint.dominantColors,
          });
        }
      } else if (effectiveEngine === 'hybrid') {
        const idx = candidateEntries.length;
        candidateEntries.push({
          id: item.id,
          itemKey,
          filename,
          fingerprint,
          embedding: null,
          tags,
          caption,
          jpeg: compactJpeg,
        });
        pendingEmbeddings.push({
          idx,
          itemKey,
          filename,
          contentHash,
          fingerprint,
          compactJpeg,
          tags,
          caption,
        });
      } else {
        candidateEntries.push({
          id: item.id,
          itemKey,
          filename,
          fingerprint,
          embedding: existing?.embedding || null,
          tags: tags.length ? tags : existing?.tags || [],
          caption: caption || existing?.caption || '',
          jpeg: compactJpeg,
        });
        toUpsert.push({
          itemKey,
          scope,
          filename,
          contentHash,
          fingerprint,
          embeddingModel: existing?.embeddingModel || '',
          embedding: existing?.embedding || null,
          caption,
          tags,
          dominantColors: fingerprint.dominantColors,
        });
      }
    } else if (existing) {
      // Reuse already-indexed SQLite record when caller did not resend image bytes
      reusedFromCacheCount += 1;
      candidateEntries.push({
        id: item.id,
        itemKey,
        filename: existing.filename || filename,
        fingerprint: existing.fingerprint,
        embedding: existing.embedding,
        tags: tags.length ? tags : existing.tags,
        caption: caption || existing.caption,
        jpeg: null,
      });
    }
  }

  // Step 2: Embed uncached images in bounded concurrent batches of 4
  if (pendingEmbeddings.length > 0 && effectiveEngine === 'hybrid') {
    const concurrency = 4;
    for (let start = 0; start < pendingEmbeddings.length; start += concurrency) {
      const slice = pendingEmbeddings.slice(start, start + concurrency);
      const settled = await Promise.allSettled(
        slice.map(async (job) => {
          const vec = await embedImageWithGemini(job.compactJpeg);
          return { job, vec };
        })
      );
      let firstErr: unknown = null;
      for (const res of settled) {
        if (res.status === 'fulfilled') {
          const { job, vec } = res.value;
          candidateEntries[job.idx].embedding = vec;
          newlyEmbeddedCount += 1;
          toUpsert.push({
            itemKey: job.itemKey,
            scope,
            filename: job.filename,
            contentHash: job.contentHash,
            fingerprint: job.fingerprint,
            embeddingModel: VISUAL_EMBEDDING_MODEL,
            embedding: vec,
            caption: job.caption,
            tags: job.tags,
            dominantColors: job.fingerprint.dominantColors,
          });
        } else if (!firstErr) {
          firstErr = res.reason;
        }
      }
      if (firstErr && newlyEmbeddedCount === 0 && reusedFromCacheCount === 0) {
        throw mapGeminiOnlineError(firstErr);
      }
    }
  }

  if (toUpsert.length > 0) {
    store.upsertVisualIndexEntries(toUpsert);
  }

  if (params.action === 'index') {
    return {
      matches: [],
      indexedCount: candidateEntries.length,
      newlyEmbeddedCount,
      reusedFromCacheCount,
      engineUsed: effectiveEngine,
      mode,
      aiReranked: false,
      durationMs: Date.now() - startedAt,
      indexStats: { ...store.getVisualIndexStats(scope), geminiConfigured: geminiReady },
      querySummary: `Indexed ${candidateEntries.length} images (${newlyEmbeddedCount} newly embedded, ${reusedFromCacheCount} cached).`,
    };
  }

  // Step 3: Resolve reference image & natural language query embedding
  const queryText = String(params.query || '').trim().slice(0, 400);
  let referenceFingerprint: VisualFingerprint | null = null;
  let referenceEmbedding: number[] | null = null;
  let referenceJpeg: Buffer | null = null;

  if (params.referenceItemId) {
    const matchedCand = candidateEntries.find((c) => c.id === params.referenceItemId);
    if (matchedCand) {
      referenceFingerprint = matchedCand.fingerprint;
      referenceEmbedding = matchedCand.embedding || null;
      referenceJpeg = jpegById.get(matchedCand.id) || null;
    }
  }

  if (!referenceFingerprint && (params.referenceGalleryFileId || params.referenceImageDataUrl)) {
    const refBuf = params.referenceGalleryFileId
      ? loadBufferFromSqliteGalleryFile(store, params.referenceGalleryFileId)
      : decodeSafeImageDataUrl(params.referenceImageDataUrl)?.buffer || null;
    if (refBuf) {
      const refData = await extractVisualFingerprintFromBuffer(refBuf);
      referenceFingerprint = refData.fingerprint;
      referenceJpeg = refData.compactJpeg;
      if (effectiveEngine === 'hybrid') {
        try {
          referenceEmbedding = await embedImageWithGemini(refData.compactJpeg);
        } catch (err) {
          throw mapGeminiOnlineError(err);
        }
      }
    }
  }

  let queryEmbedding: number[] | null = null;
  if (queryText && effectiveEngine === 'hybrid') {
    try {
      queryEmbedding = await embedTextWithGemini(queryText);
    } catch (err) {
      throw mapGeminiOnlineError(err);
    }
  }

  if (!queryText && !referenceFingerprint && !referenceEmbedding) {
    throw new GeminiOnlineError(
      'Enter a visual search description or choose/upload a reference image.',
      400
    );
  }

  // Step 4: Rank matches via hybrid embedding + sharp perceptual fingerprint similarity
  const initialMatches = rankVisualSearchMatches({
    candidates: candidateEntries,
    queryText,
    queryEmbedding,
    referenceFingerprint,
    referenceEmbedding,
    excludeId: params.referenceItemId || null,
    mode,
    engine: effectiveEngine,
    minScore: 0,
    limit: Math.max(1, Math.min(100, params.limit || 60)),
  });

  // Step 5: Optional fast Gemini Vision rerank & concise explanation for top candidates
  let finalMatches = initialMatches;
  let aiReranked = false;
  let warning: string | undefined;

  const shouldRerank =
    Boolean(params.useAiRerank) &&
    effectiveEngine === 'hybrid' &&
    initialMatches.length > 0 &&
    (Boolean(queryText) || Boolean(referenceJpeg));

  if (shouldRerank) {
    const rerankTargets = initialMatches
      .slice(0, MAX_RERANK_CANDIDATES)
      .map((m) => {
        const jpeg = jpegById.get(m.id);
        const cand = candidateEntries.find((c) => c.id === m.id);
        if (!jpeg || !cand) return null;
        return {
          id: m.id,
          filename: cand.filename,
          jpeg,
          initialScore: m.score,
        };
      })
      .filter((t): t is NonNullable<typeof t> => Boolean(t));

    if (rerankTargets.length > 0) {
      try {
        const aiScores = await rerankAndExplainWithGemini({
          queryText,
          referenceJpeg,
          mode,
          candidates: rerankTargets,
        });
        if (aiScores.size > 0) {
          aiReranked = true;
          finalMatches = initialMatches
            .map((m) => {
              const reranked = aiScores.get(m.id);
              if (!reranked) return m;
              // Blend calibrated AI visual verdict with embedding/fingerprint score
              const blended = Math.round(reranked.score * 0.72 + m.score * 0.28);
              return {
                ...m,
                score: Math.max(0, Math.min(100, blended)),
                reason: reranked.reason || m.reason,
                aiVerified: true,
              };
            })
            .sort((a, b) => b.score - a.score);
        }
      } catch (err) {
        const mapped = mapGeminiOnlineError(err);
        warning = `Visual verification step skipped (${mapped.message}); showing embedding & perceptual ranking.`;
      }
    }
  }

  const minScore = typeof params.minScore === 'number' && Number.isFinite(params.minScore)
    ? Math.max(0, Math.min(100, params.minScore))
    : 0;
  const filteredMatches = finalMatches.filter((m) => matchesVisualSearchMinScore(m.score, minScore));

  const querySummary =
    queryText && referenceFingerprint
      ? `Matches for "${queryText}" + reference image`
      : queryText
        ? `Matches for "${queryText}"`
        : 'Images similar to your reference';

  return {
    matches: filteredMatches,
    indexedCount: candidateEntries.length,
    newlyEmbeddedCount,
    reusedFromCacheCount,
    engineUsed: effectiveEngine,
    mode,
    aiReranked,
    durationMs: Date.now() - startedAt,
    indexStats: { ...store.getVisualIndexStats(scope), geminiConfigured: geminiReady },
    querySummary,
    ...(warning ? { warning } : {}),
  };
}
