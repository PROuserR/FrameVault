/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pure TypeScript Duplicate Intelligence engine for FrameVault.
 * Supports:
 * - Exact content matching via raw binary SHA-256 hashes (catches renamed & moved copies)
 * - Perceptual near-duplicate detection via 64-bit dHash, color histogram intersection,
 *   tonal stats, and aspect ratio similarity (catches resized, recompressed, or converted copies)
 * - Quality-aware "Best Copy" keeper selection across resolution, file size, format, and date
 * - Anchor-verified clustering to avoid false transitive chains
 *
 * Zero DOM or Node dependencies so all logic runs in browser, server, and `tsx --test`.
 */

import {
  computeFingerprintSimilarity,
  hammingDistanceHex,
  type VisualFingerprint,
} from '@/utils/gallery/visualSearchLogic';
import { normalizeDuplicateFilename } from '@/utils/gallery/galleryToolsLogic';

export type DuplicateIntelligenceMode = 'smart' | 'exact-content' | 'perceptual' | 'size' | 'name';
export type DuplicateSensitivity = 'strict' | 'balanced' | 'broad';
export type DuplicateKeepStrategyExtended =
  | 'best-quality'
  | 'highest-res'
  | 'newest'
  | 'oldest'
  | 'largest'
  | 'smallest';

export type DuplicateGroupMatchKind = 'exact-content' | 'perceptual' | 'size' | 'name';

export interface DuplicateCandidateDigest {
  id: string;
  itemKey: string;
  filename: string;
  subfolder?: string;
  sizeBytes?: number;
  width?: number;
  height?: number;
  lastModified?: number;
  format?: string;
  /** True SHA-256 hex digest of raw original file bytes. */
  rawHash?: string | null;
  /** Optional perceptual fingerprint extracted via sharp. */
  fingerprint?: VisualFingerprint | null;
}

export interface DuplicateGroupMember {
  id: string;
  filename: string;
  subfolder?: string;
  sizeBytes: number;
  width: number;
  height: number;
  lastModified: number;
  format: string;
  matchKind: DuplicateGroupMatchKind | 'master';
  similarity: number; // 0..100 relative to anchor/master
  dHashDistance: number | null; // 0..64 when perceptual comparison exists
  qualityScore: number;
  isRecommendedKeep: boolean;
}

export interface DuplicateIntelGroup {
  key: string;
  label: string;
  matchKind: DuplicateGroupMatchKind;
  hasExact: boolean;
  hasPerceptual: boolean;
  similarity: number; // Representative similarity % (100 for exact-content)
  reason: string;
  recommendedKeepId: string;
  reclaimableBytes: number;
  members: DuplicateGroupMember[];
}

export interface DuplicateIntelReport {
  mode: DuplicateIntelligenceMode;
  sensitivity: DuplicateSensitivity;
  keepStrategy: DuplicateKeepStrategyExtended;
  groups: DuplicateIntelGroup[];
  exactGroupCount: number;
  perceptualGroupCount: number;
  duplicateItemCount: number; // Extra copies beyond 1 per group
  totalGroupedItems: number;
  reclaimableBytes: number;
  hashedCount: number;
  fingerprintedCount: number;
}

export interface SensitivityThresholdSpec {
  id: DuplicateSensitivity;
  label: string;
  description: string;
  maxDHashDistance: number;
  minColorIntersection: number;
  minOverallSimilarity: number;
  minAspectSimilarity: number;
}

export const DUPLICATE_SENSITIVITY_SPECS: Record<DuplicateSensitivity, SensitivityThresholdSpec> = {
  strict: {
    id: 'strict',
    label: 'Strict',
    description: 'Near-identical resized or recompressed copies only',
    maxDHashDistance: 4,
    minColorIntersection: 0.85,
    minOverallSimilarity: 0.9,
    minAspectSimilarity: 0.9,
  },
  balanced: {
    id: 'balanced',
    label: 'Balanced',
    description: 'Resized, format-converted, or lightly edited copies',
    maxDHashDistance: 8,
    minColorIntersection: 0.72,
    minOverallSimilarity: 0.8,
    minAspectSimilarity: 0.82,
  },
  broad: {
    id: 'broad',
    label: 'Broad',
    description: 'Includes heavier compression, small crops, or tonal shifts',
    maxDHashDistance: 12,
    minColorIntersection: 0.62,
    minOverallSimilarity: 0.7,
    minAspectSimilarity: 0.72,
  },
};

export const DUPLICATE_MODE_OPTIONS: Array<{
  id: DuplicateIntelligenceMode;
  label: string;
  shortLabel: string;
}> = [
  { id: 'smart', label: 'Exact & Perceptual', shortLabel: 'Exact + Perceptual' },
  { id: 'exact-content', label: 'Exact Content (SHA-256)', shortLabel: 'Exact SHA-256' },
  { id: 'perceptual', label: 'Perceptual', shortLabel: 'Perceptual' },
  { id: 'size', label: 'File Size', shortLabel: 'File Size' },
  { id: 'name', label: 'Similar Name', shortLabel: 'Name' },
];

export function sanitizeDuplicateIntelligenceMode(value: unknown): DuplicateIntelligenceMode {
  if (
    value === 'smart' ||
    value === 'exact-content' ||
    value === 'perceptual' ||
    value === 'size' ||
    value === 'name'
  ) {
    return value;
  }
  return 'smart';
}

export function sanitizeDuplicateSensitivity(value: unknown): DuplicateSensitivity {
  if (value === 'strict' || value === 'balanced' || value === 'broad') {
    return value;
  }
  return 'balanced';
}

export function sanitizeDuplicateKeepStrategy(value: unknown): DuplicateKeepStrategyExtended {
  if (
    value === 'best-quality' ||
    value === 'highest-res' ||
    value === 'newest' ||
    value === 'oldest' ||
    value === 'largest' ||
    value === 'smallest'
  ) {
    return value;
  }
  return 'best-quality';
}

const SHA256_HEX_RE = /^[a-f0-9]{64}$/i;

export function normalizeRawHash(hash: string | null | undefined): string | null {
  if (!hash || typeof hash !== 'string') return null;
  const clean = hash.trim().toLowerCase();
  return SHA256_HEX_RE.test(clean) ? clean : null;
}

export function extractFileFormat(filename: string, explicitFormat?: string): string {
  const fromExplicit = (explicitFormat || '').trim().toLowerCase().replace(/^\./, '').replace(/^image\//, '');
  if (fromExplicit) {
    return fromExplicit === 'jpeg' ? 'jpg' : fromExplicit;
  }
  const clean = String(filename || '').trim().toLowerCase();
  const dotIdx = clean.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === clean.length - 1) return '';
  const ext = clean.slice(dotIdx + 1);
  return ext === 'jpeg' ? 'jpg' : ext;
}

function getFormatQualityBonus(format: string): number {
  switch (format) {
    case 'png':
    case 'tiff':
    case 'tif':
    case 'raw':
    case 'dng':
    case 'cr2':
    case 'nef':
    case 'arw':
    case 'bmp':
      return 3;
    case 'heic':
    case 'heif':
    case 'avif':
    case 'webp':
      return 2;
    case 'jpg':
    case 'jpeg':
      return 1;
    default:
      return 0;
  }
}

/**
 * Computes a deterministic numeric quality score for selecting the best master copy.
 * Prioritizes pixel resolution, then byte size, then lossless/modern format, then recency.
 */
export function scoreDuplicateItemQuality(item: Pick<DuplicateCandidateDigest, 'width' | 'height' | 'sizeBytes' | 'format' | 'filename' | 'lastModified'>): number {
  const width = Math.max(0, Number(item.width) || 0);
  const height = Math.max(0, Number(item.height) || 0);
  const pixels = width * height;
  const sizeBytes = Math.max(0, Number(item.sizeBytes) || 0);
  const formatBonus = getFormatQualityBonus(extractFileFormat(item.filename, item.format));
  const mtime = Math.max(0, Number(item.lastModified) || 0);

  // Use log scaling so resolution clearly dominates without overflowing precision
  const resComponent = pixels > 0 ? Math.log10(pixels + 1) * 100 : 0;
  const sizeComponent = sizeBytes > 0 ? Math.log10(sizeBytes + 1) * 12 : 0;
  const fmtComponent = formatBonus * 3.5;
  const timeComponent = mtime > 0 ? Math.min(2, mtime / 1e13) : 0;

  return Number((resComponent + sizeComponent + fmtComponent + timeComponent).toFixed(4));
}

export function compareByKeepStrategy(
  a: DuplicateCandidateDigest,
  b: DuplicateCandidateDigest,
  strategy: DuplicateKeepStrategyExtended
): number {
  const pixelsA = Math.max(0, Number(a.width) || 0) * Math.max(0, Number(a.height) || 0);
  const pixelsB = Math.max(0, Number(b.width) || 0) * Math.max(0, Number(b.height) || 0);
  const sizeA = Math.max(0, Number(a.sizeBytes) || 0);
  const sizeB = Math.max(0, Number(b.sizeBytes) || 0);
  const timeA = Math.max(0, Number(a.lastModified) || 0);
  const timeB = Math.max(0, Number(b.lastModified) || 0);

  switch (strategy) {
    case 'highest-res':
      if (pixelsB !== pixelsA) return pixelsB - pixelsA;
      if (sizeB !== sizeA) return sizeB - sizeA;
      return timeB - timeA;
    case 'newest':
      if (timeB !== timeA) return timeB - timeA;
      return sizeB - sizeA;
    case 'oldest':
      if (timeA !== timeB) return timeA - timeB;
      return sizeB - sizeA;
    case 'largest':
      if (sizeB !== sizeA) return sizeB - sizeA;
      return pixelsB - pixelsA;
    case 'smallest':
      if (sizeA !== sizeB) return sizeA - sizeB;
      return pixelsB - pixelsA;
    case 'best-quality':
    default: {
      const qa = scoreDuplicateItemQuality(a);
      const qb = scoreDuplicateItemQuality(b);
      if (qb !== qa) return qb - qa;
      if (sizeB !== sizeA) return sizeB - sizeA;
      return timeB - timeA;
    }
  }
}

export interface PerceptualPairAssessment {
  isMatch: boolean;
  similarity: number; // 0..100
  dHashDistance: number;
  colorScore: number;
  overall: number;
  reason: string;
}

/**
 * Evaluates whether two perceptual fingerprints represent near-duplicate visual content
 * under the requested sensitivity preset.
 */
export function assessPerceptualPair(
  a: VisualFingerprint,
  b: VisualFingerprint,
  sensitivity: DuplicateSensitivity = 'balanced'
): PerceptualPairAssessment {
  const spec = DUPLICATE_SENSITIVITY_SPECS[sensitivity] || DUPLICATE_SENSITIVITY_SPECS.balanced;
  const dHashDistance = hammingDistanceHex(a.dHashHex, b.dHashHex);
  const breakdown = computeFingerprintSimilarity(a, b, 'semantic');
  const ratioA = Math.max(0.1, a.stats.aspectRatio || 1);
  const ratioB = Math.max(0.1, b.stats.aspectRatio || 1);
  const aspectSim = Math.min(ratioA, ratioB) / Math.max(ratioA, ratioB);

  const exactVisual = dHashDistance === 0 && breakdown.colorScore >= 0.9 && aspectSim >= 0.92;
  const passesThreshold =
    exactVisual ||
    (dHashDistance <= spec.maxDHashDistance &&
      breakdown.colorScore >= spec.minColorIntersection &&
      breakdown.overall >= spec.minOverallSimilarity &&
      aspectSim >= spec.minAspectSimilarity);

  // Calibrate display similarity cleanly: 0-bit diff -> 98–100%, near diffs -> 75–97%
  const hashSim = Math.max(0, 1 - dHashDistance / 64);
  const rawScore = exactVisual
    ? Math.max(0.97, hashSim * 0.55 + breakdown.colorScore * 0.35 + aspectSim * 0.1)
    : hashSim * 0.45 + breakdown.colorScore * 0.35 + breakdown.styleScore * 0.12 + aspectSim * 0.08;
  const similarity = Math.max(0, Math.min(exactVisual ? 99 : 98, Math.round(rawScore * 100)));

  let reason = 'Visually similar layout & palette';
  if (exactVisual) {
    reason = 'Same visual content, different encoding or size';
  } else if (dHashDistance <= 4 && breakdown.colorScore >= 0.85) {
    reason = 'Near-identical structure & colors';
  } else if (dHashDistance <= 8) {
    reason = 'Similar framing with minor resize or compression';
  } else {
    reason = 'Matching composition with tonal or crop shift';
  }

  return {
    isMatch: passesThreshold,
    similarity,
    dHashDistance,
    colorScore: breakdown.colorScore,
    overall: breakdown.overall,
    reason,
  };
}

function finalizeGroup(params: {
  key: string;
  label: string;
  matchKind: DuplicateGroupMatchKind;
  hasExact: boolean;
  hasPerceptual: boolean;
  reason: string;
  items: DuplicateCandidateDigest[];
  keepStrategy: DuplicateKeepStrategyExtended;
  exactHashById?: Map<string, string>;
  anchorOverride?: DuplicateCandidateDigest;
  sensitivity: DuplicateSensitivity;
}): DuplicateIntelGroup {
  const {
    key,
    label,
    matchKind,
    hasExact,
    hasPerceptual,
    reason,
    items,
    keepStrategy,
    exactHashById,
    anchorOverride,
    sensitivity,
  } = params;

  const sorted = [...items].sort((a, b) => compareByKeepStrategy(a, b, keepStrategy));
  const keeper = anchorOverride || sorted[0];
  const keeperId = keeper.id;
  const keeperHash = exactHashById?.get(keeperId) || normalizeRawHash(keeper.rawHash);

  let minPerceptualSim = 100;
  const members: DuplicateGroupMember[] = sorted.map((it) => {
    const isKeep = it.id === keeperId;
    const itemHash = exactHashById?.get(it.id) || normalizeRawHash(it.rawHash);

    let memberMatchKind: DuplicateGroupMember['matchKind'] = 'master';
    let similarity = 100;
    let dHashDistance: number | null = 0;

    if (!isKeep) {
      if (matchKind === 'exact-content' || (keeperHash && itemHash && keeperHash === itemHash)) {
        memberMatchKind = 'exact-content';
        similarity = 100;
        dHashDistance = 0;
      } else if (matchKind === 'perceptual' || (keeper.fingerprint && it.fingerprint)) {
        memberMatchKind = 'perceptual';
        if (keeper.fingerprint && it.fingerprint) {
          const assessment = assessPerceptualPair(keeper.fingerprint, it.fingerprint, sensitivity);
          similarity = assessment.similarity;
          dHashDistance = assessment.dHashDistance;
          minPerceptualSim = Math.min(minPerceptualSim, similarity);
        } else {
          similarity = 80;
          dHashDistance = null;
        }
      } else if (matchKind === 'size') {
        memberMatchKind = 'size';
        similarity = 100;
        dHashDistance = null;
      } else {
        memberMatchKind = 'name';
        similarity = 90;
        dHashDistance = null;
      }
    }

    return {
      id: it.id,
      filename: it.filename,
      subfolder: it.subfolder,
      sizeBytes: Math.max(0, Number(it.sizeBytes) || 0),
      width: Math.max(0, Number(it.width) || 0),
      height: Math.max(0, Number(it.height) || 0),
      lastModified: Math.max(0, Number(it.lastModified) || 0),
      format: extractFileFormat(it.filename, it.format),
      matchKind: memberMatchKind,
      similarity,
      dHashDistance,
      qualityScore: scoreDuplicateItemQuality(it),
      isRecommendedKeep: isKeep,
    };
  });

  const keepBytes = members.find((m) => m.isRecommendedKeep)?.sizeBytes ?? 0;
  const totalBytes = members.reduce((sum, m) => sum + m.sizeBytes, 0);
  const reclaimableBytes = Math.max(0, totalBytes - keepBytes);

  return {
    key,
    label,
    matchKind,
    hasExact,
    hasPerceptual,
    similarity: hasPerceptual ? minPerceptualSim : 100,
    reason,
    recommendedKeepId: keeperId,
    reclaimableBytes,
    members,
  };
}

/**
 * Runs complete Duplicate Intelligence clustering across exact content (SHA-256),
 * perceptual fingerprints, file size, or normalized filename.
 */
export function buildDuplicateIntelligenceReport(
  candidates: DuplicateCandidateDigest[],
  options?: {
    mode?: DuplicateIntelligenceMode;
    sensitivity?: DuplicateSensitivity;
    keepStrategy?: DuplicateKeepStrategyExtended;
  }
): DuplicateIntelReport {
  const mode = options?.mode || 'smart';
  const sensitivity = options?.sensitivity || 'balanced';
  const keepStrategy = options?.keepStrategy || 'best-quality';

  const exactHashById = new Map<string, string>();
  let hashedCount = 0;
  let fingerprintedCount = 0;

  for (const c of candidates) {
    const h = normalizeRawHash(c.rawHash);
    if (h) {
      exactHashById.set(c.id, h);
      hashedCount += 1;
    }
    if (c.fingerprint && c.fingerprint.dHashHex) {
      fingerprintedCount += 1;
    }
  }

  const groups: DuplicateIntelGroup[] = [];

  if (mode === 'size') {
    const buckets = new Map<number, DuplicateCandidateDigest[]>();
    for (const c of candidates) {
      const sz = Math.max(0, Number(c.sizeBytes) || 0);
      if (sz <= 0) continue;
      const list = buckets.get(sz);
      if (list) list.push(c);
      else buckets.set(sz, [c]);
    }
    for (const [sz, list] of buckets.entries()) {
      if (list.length < 2) continue;
      groups.push(
        finalizeGroup({
          key: `size:${sz}`,
          label: `${sz.toLocaleString()} bytes`,
          matchKind: 'size',
          hasExact: false,
          hasPerceptual: false,
          reason: 'Identical file size in bytes',
          items: list,
          keepStrategy,
          sensitivity,
        })
      );
    }
  } else if (mode === 'name') {
    const buckets = new Map<string, DuplicateCandidateDigest[]>();
    for (const c of candidates) {
      const norm = normalizeDuplicateFilename(c.filename);
      if (!norm) continue;
      const list = buckets.get(norm);
      if (list) list.push(c);
      else buckets.set(norm, [c]);
    }
    for (const [norm, list] of buckets.entries()) {
      if (list.length < 2) continue;
      groups.push(
        finalizeGroup({
          key: `name:${norm}`,
          label: norm,
          matchKind: 'name',
          hasExact: false,
          hasPerceptual: false,
          reason: 'Same normalized filename stem & extension',
          items: list,
          keepStrategy,
          sensitivity,
        })
      );
    }
  } else {
    // 1) Exact SHA-256 content buckets
    const exactBuckets = new Map<string, DuplicateCandidateDigest[]>();
    const unhashed: DuplicateCandidateDigest[] = [];

    for (const c of candidates) {
      const h = exactHashById.get(c.id);
      if (h) {
        const list = exactBuckets.get(h);
        if (list) list.push(c);
        else exactBuckets.set(h, [c]);
      } else {
        unhashed.push(c);
      }
    }

    if (mode === 'exact-content') {
      for (const [hash, list] of exactBuckets.entries()) {
        if (list.length < 2) continue;
        const primaryName = normalizeDuplicateFilename(list[0].filename) || list[0].filename;
        groups.push(
          finalizeGroup({
            key: `sha256:${hash.slice(0, 16)}`,
            label: `${primaryName}`,
            matchKind: 'exact-content',
            hasExact: true,
            hasPerceptual: false,
            reason: `Identical file bytes (SHA-256 · ${hash.slice(0, 8)}…)`,
            items: list,
            keepStrategy,
            exactHashById,
            sensitivity,
          })
        );
      }
    } else if (mode === 'perceptual') {
      // Cluster purely by perceptual fingerprint, skipping byte-identical duplicates inside the same bucket
      // unless they match another visually similar item.
      const fpItems = candidates.filter((c) => c.fingerprint && c.fingerprint.dHashHex);
      const visited = new Set<string>();
      const sortedFp = [...fpItems].sort((a, b) => compareByKeepStrategy(a, b, keepStrategy));

      for (let i = 0; i < sortedFp.length; i++) {
        const anchor = sortedFp[i];
        if (visited.has(anchor.id) || !anchor.fingerprint) continue;
        const cluster: DuplicateCandidateDigest[] = [anchor];
        const reasons: string[] = [];

        for (let j = i + 1; j < sortedFp.length; j++) {
          const cand = sortedFp[j];
          if (visited.has(cand.id) || !cand.fingerprint) continue;
          const assessment = assessPerceptualPair(anchor.fingerprint, cand.fingerprint, sensitivity);
          if (assessment.isMatch) {
            cluster.push(cand);
            reasons.push(assessment.reason);
          }
        }

        if (cluster.length >= 2) {
          for (const m of cluster) visited.add(m.id);
          groups.push(
            finalizeGroup({
              key: `perceptual:${anchor.id}`,
              label: normalizeDuplicateFilename(anchor.filename) || anchor.filename,
              matchKind: 'perceptual',
              hasExact: false,
              hasPerceptual: true,
              reason: reasons[0] || 'Visually similar layout & palette',
              items: cluster,
              keepStrategy,
              exactHashById,
              sensitivity,
            })
          );
        }
      }
    } else {
      // 'smart': Exact SHA-256 buckets + anchor-verified perceptual merging across distinct hashes
      interface SuperNode {
        key: string;
        rep: DuplicateCandidateDigest;
        members: DuplicateCandidateDigest[];
        hasExact: boolean;
      }

      const nodes: SuperNode[] = [];
      for (const [hash, list] of exactBuckets.entries()) {
        const sorted = [...list].sort((a, b) => compareByKeepStrategy(a, b, keepStrategy));
        nodes.push({
          key: `h:${hash}`,
          rep: sorted[0],
          members: sorted,
          hasExact: sorted.length >= 2,
        });
      }
      for (const c of unhashed) {
        nodes.push({
          key: `u:${c.id}`,
          rep: c,
          members: [c],
          hasExact: false,
        });
      }

      nodes.sort((a, b) => compareByKeepStrategy(a.rep, b.rep, keepStrategy));
      const consumed = new Set<string>();

      for (let i = 0; i < nodes.length; i++) {
        const anchorNode = nodes[i];
        if (consumed.has(anchorNode.key)) continue;
        consumed.add(anchorNode.key);

        let mergedMembers = [...anchorNode.members];
        let hasExact = anchorNode.hasExact;
        let hasPerceptual = false;
        let bestReason = hasExact
          ? `Identical file bytes (SHA-256 · ${(normalizeRawHash(anchorNode.rep.rawHash) || '').slice(0, 8)}…)`
          : '';

        if (anchorNode.rep.fingerprint && anchorNode.rep.fingerprint.dHashHex) {
          for (let j = i + 1; j < nodes.length; j++) {
            const other = nodes[j];
            if (consumed.has(other.key)) continue;
            if (!other.rep.fingerprint || !other.rep.fingerprint.dHashHex) continue;

            const assessment = assessPerceptualPair(
              anchorNode.rep.fingerprint,
              other.rep.fingerprint,
              sensitivity
            );
            if (assessment.isMatch) {
              consumed.add(other.key);
              mergedMembers = mergedMembers.concat(other.members);
              hasPerceptual = true;
              if (other.hasExact) hasExact = true;
              bestReason = hasExact
                ? 'Exact copies + visually identical variant(s)'
                : assessment.reason;
            }
          }
        }

        if (mergedMembers.length >= 2) {
          const matchKind: DuplicateGroupMatchKind = hasExact && !hasPerceptual
            ? 'exact-content'
            : hasPerceptual
              ? 'perceptual'
              : 'exact-content';

          groups.push(
            finalizeGroup({
              key: hasExact && !hasPerceptual
                ? `exact:${anchorNode.key}`
                : `smart:${anchorNode.key}`,
              label: normalizeDuplicateFilename(anchorNode.rep.filename) || anchorNode.rep.filename,
              matchKind,
              hasExact,
              hasPerceptual,
              reason: bestReason || 'Identical file bytes (SHA-256)',
              items: mergedMembers,
              keepStrategy,
              exactHashById,
              sensitivity,
            })
          );
        }
      }
    }
  }

  groups.sort((a, b) => {
    if (a.hasExact !== b.hasExact) return a.hasExact ? -1 : 1;
    if (b.reclaimableBytes !== a.reclaimableBytes) return b.reclaimableBytes - a.reclaimableBytes;
    if (b.members.length !== a.members.length) return b.members.length - a.members.length;
    return a.label.localeCompare(b.label);
  });

  let exactGroupCount = 0;
  let perceptualGroupCount = 0;
  let duplicateItemCount = 0;
  let totalGroupedItems = 0;
  let reclaimableBytes = 0;

  for (const g of groups) {
    if (g.hasExact) exactGroupCount += 1;
    if (g.hasPerceptual) perceptualGroupCount += 1;
    duplicateItemCount += Math.max(0, g.members.length - 1);
    totalGroupedItems += g.members.length;
    reclaimableBytes += g.reclaimableBytes;
  }

  return {
    mode,
    sensitivity,
    keepStrategy,
    groups,
    exactGroupCount,
    perceptualGroupCount,
    duplicateItemCount,
    totalGroupedItems,
    reclaimableBytes,
    hashedCount,
    fingerprintedCount,
  };
}

/**
 * Returns the IDs of all non-recommended duplicate copies across groups.
 */
export function selectDuplicateIntelExtraIds(groups: DuplicateIntelGroup[]): Set<string> {
  const extraIds = new Set<string>();
  for (const group of groups) {
    for (const member of group.members) {
      if (!member.isRecommendedKeep) {
        extraIds.add(member.id);
      }
    }
  }
  return extraIds;
}
