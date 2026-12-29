/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pure perceptual similarity, multimodal embedding fusion, ranking, and vector
 * serialization helpers for FrameVault Image Similarity & Visual Search.
 */

export type VisualSearchMode = 'semantic' | 'style' | 'subject' | 'visual';
export type VisualSearchEngine = 'hybrid' | 'local-llm' | 'local';

export interface VisualFingerprintStats {
  brightness: number; // 0..1
  contrast: number; // 0..1
  warmth: number; // -1..1 (cool blue -> warm red/amber)
  saturation: number; // 0..1
  edgeDensity: number; // 0..1
  aspectRatio: number; // width / height
}

export interface VisualFingerprint {
  /** 16-char hex representing 64-bit difference hash (dHash). */
  dHashHex: string;
  /** Normalized 24-bin color histogram (hue/neutral distribution, sums to ~1). */
  colorHist: number[];
  stats: VisualFingerprintStats;
  /** Up to 3 dominant hex swatches (e.g. ["#D4A373", "#264653"]). */
  dominantColors: string[];
}

export interface VisualSearchMatch {
  id: string;
  itemKey: string;
  score: number; // 0..100 calibrated display percentage
  semanticScore: number | null; // 0..100 or null when local-only
  visualScore: number; // 0..100
  styleScore: number; // 0..100
  reason: string;
  dominantColors: string[];
  aiVerified?: boolean;
}

export interface VisualSearchCandidateInput {
  id: string;
  itemKey: string;
  filename: string;
  fingerprint: VisualFingerprint;
  embedding?: number[] | null;
  tags?: string[];
  caption?: string;
}

export interface VisualSearchIndexStats {
  totalIndexed: number;
  withEmbeddings: number;
  embeddingModel: string;
  lastUpdatedAt: number | null;
  geminiConfigured?: boolean;
}

export interface VisualSearchModeOption {
  id: VisualSearchMode;
  label: string;
  shortLabel: string;
  description: string;
}

export const VISUAL_SEARCH_MODES: VisualSearchModeOption[] = [
  {
    id: 'semantic',
    label: 'All Matches',
    shortLabel: 'All',
    description: 'Balanced meaning, subject, and visual match',
  },
  {
    id: 'style',
    label: 'Visual Style',
    shortLabel: 'Style',
    description: 'Prioritize palette, lighting, mood, and composition',
  },
  {
    id: 'subject',
    label: 'Subject & Character',
    shortLabel: 'Subject',
    description: 'Focus on specific objects, people, or characters',
  },
  {
    id: 'visual',
    label: 'Color & Layout',
    shortLabel: 'Color',
    description: 'Instant local pixel, palette, and layout similarity',
  },
];

export const DEFAULT_STARTER_VISUAL_QUERIES: string[] = [
  'Golden hour sunlight & glass',
  'Warm studio portraits',
  'Blue sky & mountain peaks',
  'Minimalist architectural lines',
  'Red sports cars',
];

/** Default minimum confidence threshold: only show visual matches strictly above 70%. */
export const DEFAULT_VISUAL_SEARCH_MIN_SCORE = 70;

/**
 * Checks whether a 0..100 visual search match score passes the minimum threshold.
 * When `minScore > 0`, matches must be strictly above `minScore` (e.g. `> 70`).
 */
export function matchesVisualSearchMinScore(score: number, minScore: number): boolean {
  if (!Number.isFinite(score)) return false;
  if (!Number.isFinite(minScore) || minScore <= 0) return true;
  return score > minScore;
}

export function sanitizeVisualSearchMode(value: unknown): VisualSearchMode {
  if (value === 'style' || value === 'subject' || value === 'visual' || value === 'semantic') {
    return value;
  }
  return 'semantic';
}

export function sanitizeVisualSearchEngine(value: unknown): VisualSearchEngine {
  if (value === 'local') return 'local';
  if (value === 'local-llm') return 'local-llm';
  return 'hybrid';
}

/** Cosine similarity bounded to [-1, 1]; returns 0 for empty or mismatched vectors. */
export function cosineSimilarity(a: readonly number[] | null | undefined, b: readonly number[] | null | undefined): number {
  if (!a || !b || a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = Number.isFinite(a[i]) ? a[i] : 0;
    const vb = Number.isFinite(b[i]) ? b[i] : 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  if (normA === 0 || normB === 0) return 0;
  const sim = dot / (Math.sqrt(normA) * Math.sqrt(normB));
  return Math.max(-1, Math.min(1, sim));
}

const POPCOUNT_NIBBLE = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];

/** Hamming bit distance between two equal-length hex dHash strings. */
export function hammingDistanceHex(a: string, b: string): number {
  const cleanA = (a || '').trim().toLowerCase();
  const cleanB = (b || '').trim().toLowerCase();
  const len = Math.max(cleanA.length, cleanB.length);
  if (len === 0) return 0;
  const padA = cleanA.padStart(len, '0');
  const padB = cleanB.padStart(len, '0');
  let dist = 0;
  for (let i = 0; i < len; i++) {
    const na = parseInt(padA[i], 16);
    const nb = parseInt(padB[i], 16);
    if (Number.isNaN(na) || Number.isNaN(nb)) {
      dist += 4;
    } else {
      dist += POPCOUNT_NIBBLE[(na ^ nb) & 0xf];
    }
  }
  return dist;
}

/** Normalized dHash structure similarity in [0, 1]. */
export function dHashSimilarity(a: string, b: string): number {
  const cleanA = (a || '').trim();
  const cleanB = (b || '').trim();
  if (!cleanA || !cleanB) return 0;
  const maxBits = Math.max(cleanA.length, cleanB.length) * 4;
  if (maxBits === 0) return 0;
  return Math.max(0, Math.min(1, 1 - hammingDistanceHex(cleanA, cleanB) / maxBits));
}

/** Histogram intersection similarity in [0, 1] for normalized color distributions. */
export function histogramIntersection(a: readonly number[], b: readonly number[]): number {
  const len = Math.min(a?.length || 0, b?.length || 0);
  if (len === 0) return 0;
  let sumA = 0;
  let sumB = 0;
  for (let i = 0; i < len; i++) {
    sumA += Math.max(0, Number.isFinite(a[i]) ? a[i] : 0);
    sumB += Math.max(0, Number.isFinite(b[i]) ? b[i] : 0);
  }
  if (sumA === 0 || sumB === 0) return 0;
  let minSum = 0;
  for (let i = 0; i < len; i++) {
    const va = Math.max(0, Number.isFinite(a[i]) ? a[i] : 0) / sumA;
    const vb = Math.max(0, Number.isFinite(b[i]) ? b[i] : 0) / sumB;
    minSum += Math.min(va, vb);
  }
  return Math.max(0, Math.min(1, minSum));
}

export interface FingerprintSimilarityBreakdown {
  overall: number; // 0..1
  colorScore: number; // 0..1
  structureScore: number; // 0..1
  styleScore: number; // 0..1
}

export function computeFingerprintSimilarity(
  a: VisualFingerprint,
  b: VisualFingerprint,
  mode: VisualSearchMode = 'semantic'
): FingerprintSimilarityBreakdown {
  const colorScore = histogramIntersection(a.colorHist, b.colorHist);
  const structureScore = dHashSimilarity(a.dHashHex, b.dHashHex);

  const brightDiff = Math.abs((a.stats.brightness ?? 0.5) - (b.stats.brightness ?? 0.5));
  const contrastDiff = Math.abs((a.stats.contrast ?? 0.5) - (b.stats.contrast ?? 0.5));
  const warmthDiff = Math.abs((a.stats.warmth ?? 0) - (b.stats.warmth ?? 0)) / 2;
  const satDiff = Math.abs((a.stats.saturation ?? 0.5) - (b.stats.saturation ?? 0.5));
  const edgeDiff = Math.abs((a.stats.edgeDensity ?? 0.5) - (b.stats.edgeDensity ?? 0.5));
  const toneMood = Math.max(
    0,
    1 - (brightDiff * 0.28 + contrastDiff * 0.2 + warmthDiff * 0.24 + satDiff * 0.16 + edgeDiff * 0.12)
  );

  const ratioA = Math.max(0.1, a.stats.aspectRatio || 1);
  const ratioB = Math.max(0.1, b.stats.aspectRatio || 1);
  const ratioSim = Math.min(ratioA, ratioB) / Math.max(ratioA, ratioB);

  const styleScore = Math.max(0, Math.min(1, colorScore * 0.5 + toneMood * 0.38 + ratioSim * 0.12));

  let overall: number;
  if (mode === 'style') {
    overall = styleScore * 0.68 + colorScore * 0.2 + structureScore * 0.12;
  } else if (mode === 'visual') {
    overall = colorScore * 0.42 + structureScore * 0.3 + styleScore * 0.28;
  } else {
    overall = structureScore * 0.4 + colorScore * 0.35 + styleScore * 0.25;
  }

  return {
    overall: Math.max(0, Math.min(1, overall)),
    colorScore,
    structureScore,
    styleScore,
  };
}

/**
 * Calibrates raw similarity values into a human-friendly 0..100 percentage.
 * Embedding cosine similarities for unrelated image/text pairs often sit around 0.45–0.85,
 * so remapping with gentle floor/ceiling curves makes match badges intuitive.
 */
export function normalizeScorePercent(raw: number, floor = 0.0, ceiling = 1.0): number {
  if (!Number.isFinite(raw)) return 0;
  const span = Math.max(0.001, ceiling - floor);
  const norm = (raw - floor) / span;
  return Math.round(Math.max(0, Math.min(1, norm)) * 100);
}

/**
 * Computes hybrid match score weights based on the active search mode.
 */
export function getModeBlendWeights(
  mode: VisualSearchMode,
  hasSemantic: boolean
): { semantic: number; visual: number } {
  if (!hasSemantic || mode === 'visual') {
    return { semantic: 0, visual: 1 };
  }
  switch (mode) {
    case 'style':
      return { semantic: 0.48, visual: 0.52 };
    case 'subject':
      return { semantic: 0.9, visual: 0.1 };
    case 'semantic':
    default:
      return { semantic: 0.82, visual: 0.18 };
  }
}

/** Lightweight keyword affinity boost when user searches with text alongside filename/tags/captions. */
export function computeLexicalAffinity(query: string, candidate: Pick<VisualSearchCandidateInput, 'filename' | 'tags' | 'caption'>): number {
  const tokens = (query || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
  if (tokens.length === 0) return 0;

  const haystack = [
    candidate.filename.replace(/[_.-]/g, ' '),
    (candidate.tags || []).join(' '),
    candidate.caption || '',
  ]
    .join(' ')
    .toLowerCase();

  let hits = 0;
  for (const tok of tokens) {
    if (haystack.includes(tok)) hits += 1;
  }
  return Math.min(1, hits / tokens.length);
}

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'of', 'in', 'on', 'at', 'to', 'for', 'with',
  'by', 'is', 'are', 'was', 'find', 'all', 'images', 'image', 'photos', 'photo',
  'pictures', 'picture', 'show', 'me', 'containing', 'that', 'like', 'this', 'one',
  'similar', 'resembling',
]);

/** Simple color-intent descriptor for local text-only search without AI embeddings. */
const COLOR_HUE_TARGETS: Record<string, { hueBinRange: [number, number]; warmthMin?: number; satMin?: number; brightMin?: number; brightMax?: number }> = {
  red: { hueBinRange: [0, 2], warmthMin: 0.12, satMin: 0.2 },
  crimson: { hueBinRange: [0, 2], warmthMin: 0.12, satMin: 0.2 },
  orange: { hueBinRange: [1, 3], warmthMin: 0.18, satMin: 0.22 },
  amber: { hueBinRange: [2, 4], warmthMin: 0.18, satMin: 0.18 },
  gold: { hueBinRange: [2, 4], warmthMin: 0.16, satMin: 0.15, brightMin: 0.35 },
  golden: { hueBinRange: [2, 4], warmthMin: 0.16, satMin: 0.15, brightMin: 0.35 },
  warm: { hueBinRange: [0, 4], warmthMin: 0.1 },
  yellow: { hueBinRange: [3, 5], warmthMin: 0.1, brightMin: 0.45 },
  green: { hueBinRange: [5, 8], satMin: 0.12 },
  emerald: { hueBinRange: [6, 9], satMin: 0.16 },
  teal: { hueBinRange: [8, 10], satMin: 0.15 },
  cyan: { hueBinRange: [8, 11], satMin: 0.15 },
  blue: { hueBinRange: [10, 14], satMin: 0.1 },
  cobalt: { hueBinRange: [10, 14], satMin: 0.2 },
  indigo: { hueBinRange: [12, 15], satMin: 0.12 },
  cool: { hueBinRange: [9, 15] },
  purple: { hueBinRange: [13, 16], satMin: 0.12 },
  violet: { hueBinRange: [13, 16], satMin: 0.12 },
  pink: { hueBinRange: [15, 18], satMin: 0.12 },
  dark: { hueBinRange: [0, 17], brightMax: 0.4 },
  moody: { hueBinRange: [0, 17], brightMax: 0.48 },
  bright: { hueBinRange: [0, 17], brightMin: 0.56 },
  sunlit: { hueBinRange: [1, 5], brightMin: 0.48, warmthMin: 0.05 },
  monochrome: { hueBinRange: [18, 23] },
};

export function scoreLocalColorIntent(query: string, fp: VisualFingerprint): number {
  const words = (query || '').toLowerCase().split(/[^a-z]+/).filter(Boolean);
  const matched = words.filter((w) => Object.prototype.hasOwnProperty.call(COLOR_HUE_TARGETS, w));
  if (matched.length === 0) return 0;

  let total = 0;
  for (const w of matched) {
    const spec = COLOR_HUE_TARGETS[w];
    let binMass = 0;
    for (let i = spec.hueBinRange[0]; i <= spec.hueBinRange[1] && i < fp.colorHist.length; i++) {
      binMass += fp.colorHist[i] || 0;
    }
    let s = Math.min(1, binMass * 2.2);
    if (spec.warmthMin !== undefined && fp.stats.warmth >= spec.warmthMin) s += 0.2;
    if (spec.satMin !== undefined && fp.stats.saturation >= spec.satMin) s += 0.15;
    if (spec.brightMin !== undefined && fp.stats.brightness >= spec.brightMin) s += 0.2;
    if (spec.brightMax !== undefined && fp.stats.brightness <= spec.brightMax) s += 0.25;
    total += Math.min(1, s);
  }
  return Math.min(1, total / matched.length);
}

function buildDefaultReason(params: {
  mode: VisualSearchMode;
  semanticScore: number | null;
  breakdown: FingerprintSimilarityBreakdown | null;
  lexicalScore: number;
}): string {
  const { mode, semanticScore, breakdown, lexicalScore } = params;
  if (mode === 'style' && breakdown && breakdown.styleScore >= 0.72) {
    return 'Matching palette, lighting & tone';
  }
  if (semanticScore !== null && semanticScore >= 82) {
    return mode === 'subject' ? 'Strong subject match' : 'Strong visual & semantic match';
  }
  if (breakdown && breakdown.structureScore >= 0.78) {
    return 'Similar composition & layout';
  }
  if (breakdown && breakdown.colorScore >= 0.75) {
    return 'Similar color palette';
  }
  if (lexicalScore >= 0.5) {
    return 'Matches filename or tags';
  }
  if (semanticScore !== null && semanticScore >= 60) {
    return 'Related visual concept';
  }
  return 'Moderate tonal & visual overlap';
}

export interface RankVisualMatchesParams {
  candidates: VisualSearchCandidateInput[];
  queryText?: string;
  queryEmbedding?: number[] | null;
  referenceFingerprint?: VisualFingerprint | null;
  referenceEmbedding?: number[] | null;
  excludeId?: string | null;
  mode: VisualSearchMode;
  engine: VisualSearchEngine;
  minScore?: number; // 0..100
  limit?: number;
}

/**
 * Ranks candidate images against a natural-language query, reference image, or both.
 */
export function rankVisualSearchMatches(params: RankVisualMatchesParams): VisualSearchMatch[] {
  const {
    candidates,
    queryText = '',
    queryEmbedding = null,
    referenceFingerprint = null,
    referenceEmbedding = null,
    excludeId = null,
    mode,
    engine,
    minScore = 0,
    limit = 60,
  } = params;

  const trimmedQuery = queryText.trim();
  const hasRef = Boolean(referenceFingerprint || (referenceEmbedding && referenceEmbedding.length > 0));
  const useSemantic = engine === 'hybrid' && mode !== 'visual';

  // Build blended query embedding when both text & reference image are supplied
  let activeEmbedding: number[] | null = null;
  if (useSemantic) {
    if (queryEmbedding?.length && referenceEmbedding?.length && queryEmbedding.length === referenceEmbedding.length) {
      activeEmbedding = queryEmbedding.map((v, i) => v * 0.55 + referenceEmbedding[i] * 0.45);
    } else if (queryEmbedding?.length) {
      activeEmbedding = queryEmbedding;
    } else if (referenceEmbedding?.length) {
      activeEmbedding = referenceEmbedding;
    }
  }

  const rawRows: Array<{
    candidate: VisualSearchCandidateInput;
    semanticRaw: number | null;
    visualRaw: number;
    styleRaw: number;
    lexicalRaw: number;
    breakdown: FingerprintSimilarityBreakdown | null;
    combinedRaw: number;
  }> = [];

  for (const candidate of candidates) {
    if (excludeId && candidate.id === excludeId) continue;

    const hasCandidateEmb = Boolean(activeEmbedding && candidate.embedding && candidate.embedding.length === activeEmbedding.length);
    const semanticRaw = hasCandidateEmb
      ? Math.max(0, cosineSimilarity(activeEmbedding, candidate.embedding))
      : null;

    const breakdown = referenceFingerprint
      ? computeFingerprintSimilarity(referenceFingerprint, candidate.fingerprint, mode)
      : null;

    const lexicalRaw = trimmedQuery ? computeLexicalAffinity(trimmedQuery, candidate) : 0;
    const colorIntentRaw = trimmedQuery ? scoreLocalColorIntent(trimmedQuery, candidate.fingerprint) : 0;

    let visualRaw = 0;
    let styleRaw = 0;
    if (breakdown) {
      visualRaw = breakdown.overall;
      styleRaw = breakdown.styleScore;
      if (trimmedQuery) {
        visualRaw = Math.min(1, visualRaw * 0.8 + Math.max(colorIntentRaw, lexicalRaw) * 0.2);
      }
    } else if (trimmedQuery) {
      visualRaw = Math.min(1, colorIntentRaw * 0.6 + lexicalRaw * 0.55);
      styleRaw = colorIntentRaw;
    }

    const weights = getModeBlendWeights(mode, semanticRaw !== null);
    let combinedRaw: number;
    if (semanticRaw !== null && hasRef && trimmedQuery) {
      combinedRaw = semanticRaw * weights.semantic + visualRaw * weights.visual;
      combinedRaw = Math.min(1, combinedRaw + lexicalRaw * 0.06);
    } else if (semanticRaw !== null) {
      // Scale text-to-image/image-to-image cosine smoothly into [0..1]
      const scaledSem = normalizeScorePercent(semanticRaw, 0.28, 0.88) / 100;
      const baseVis = breakdown ? visualRaw : Math.max(colorIntentRaw, lexicalRaw);
      combinedRaw = scaledSem * weights.semantic + baseVis * weights.visual;
    } else {
      combinedRaw = visualRaw;
    }

    rawRows.push({
      candidate,
      semanticRaw,
      visualRaw,
      styleRaw,
      lexicalRaw,
      breakdown,
      combinedRaw: Math.max(0, Math.min(1, combinedRaw)),
    });
  }

  const matches: VisualSearchMatch[] = rawRows.map((row) => {
    const semanticScore =
      row.semanticRaw !== null ? normalizeScorePercent(row.semanticRaw, 0.28, 0.88) : null;
    const visualScore = Math.round(row.visualRaw * 100);
    const styleScore = Math.round(row.styleRaw * 100);
    const score = Math.round(row.combinedRaw * 100);
    return {
      id: row.candidate.id,
      itemKey: row.candidate.itemKey,
      score,
      semanticScore,
      visualScore,
      styleScore,
      reason: buildDefaultReason({
        mode,
        semanticScore,
        breakdown: row.breakdown,
        lexicalScore: row.lexicalRaw,
      }),
      dominantColors: row.candidate.fingerprint.dominantColors.slice(0, 3),
    };
  });

  return matches
    .filter((m) => matchesVisualSearchMinScore(m.score, minScore))
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, limit));
}

export function buildSuggestedSearchQueries(availableTags: string[] = []): string[] {
  const fromTags = availableTags
    .map((t) => t.trim())
    .filter((t) => t.length >= 2)
    .slice(0, 3)
    .map((t) => `Images with ${t}`);
  const merged = [...fromTags, ...DEFAULT_STARTER_VISUAL_QUERIES];
  return Array.from(new Set(merged)).slice(0, 5);
}

/** Compact Float32 binary serialization for SQLite BLOB storage. */
export function serializeVectorToBuffer(vec: readonly number[]): Uint8Array {
  const f32 = new Float32Array(vec.length);
  for (let i = 0; i < vec.length; i++) {
    f32[i] = Number.isFinite(vec[i]) ? vec[i] : 0;
  }
  return new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength);
}

export function deserializeVectorFromBuffer(bytes: Uint8Array | null | undefined): number[] | null {
  if (!bytes || bytes.byteLength === 0 || bytes.byteLength % 4 !== 0) return null;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const f32 = new Float32Array(copy.buffer);
  return Array.from(f32);
}

/**
 * Safely normalizes an untrusted fingerprint JSON object read from SQLite or API.
 */
export function sanitizeVisualFingerprint(raw: unknown): VisualFingerprint | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const dHashHex = typeof obj.dHashHex === 'string' && /^[0-9a-f]{4,64}$/i.test(obj.dHashHex.trim())
    ? obj.dHashHex.trim().toLowerCase()
    : '';
  const colorHist = Array.isArray(obj.colorHist)
    ? obj.colorHist.slice(0, 64).map((v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0))
    : [];
  const rawStats = (obj.stats && typeof obj.stats === 'object' ? obj.stats : {}) as Record<string, unknown>;
  const clamp01 = (val: unknown, fallback = 0.5) =>
    typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.min(1, val)) : fallback;
  const clampNeg1To1 = (val: unknown, fallback = 0) =>
    typeof val === 'number' && Number.isFinite(val) ? Math.max(-1, Math.min(1, val)) : fallback;
  const stats: VisualFingerprintStats = {
    brightness: clamp01(rawStats.brightness, 0.5),
    contrast: clamp01(rawStats.contrast, 0.5),
    warmth: clampNeg1To1(rawStats.warmth, 0),
    saturation: clamp01(rawStats.saturation, 0.3),
    edgeDensity: clamp01(rawStats.edgeDensity, 0.3),
    aspectRatio:
      typeof rawStats.aspectRatio === 'number' && Number.isFinite(rawStats.aspectRatio) && rawStats.aspectRatio > 0
        ? Math.max(0.1, Math.min(10, rawStats.aspectRatio))
        : 1,
  };
  const dominantColors = Array.isArray(obj.dominantColors)
    ? obj.dominantColors
        .filter((c): c is string => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c.trim()))
        .map((c) => c.trim().toUpperCase())
        .slice(0, 3)
    : [];
  if (!dHashHex && colorHist.length === 0) return null;
  return { dHashHex, colorHist, stats, dominantColors };
}
