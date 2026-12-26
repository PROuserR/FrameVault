/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Server-side Duplicate Intelligence scanner combining:
 * 1. Exact raw-byte SHA-256 content hashing (catches identical files even when renamed or moved)
 * 2. Perceptual visual fingerprinting via `sharp` (64-bit dHash, color histogram, tonal/aspect stats)
 *    cached cleanly inside SQLite `visual_search_index` so repeat scans are near-instant.
 *
 * 100% local & deterministic — requires zero external AI/LLM API calls.
 */

import { createHash } from 'node:crypto';
import { getSqliteStore, type SqliteStore } from './sqliteDb';
import { decodeSafeImageDataUrl, extractVisualFingerprintFromBuffer } from './visualSearchService';
import { isValidGalleryFolderFileId, sanitizeMetaKey, sanitizeScope } from './storageValidation';
import {
  buildDuplicateIntelligenceReport,
  normalizeRawHash,
  sanitizeDuplicateIntelligenceMode,
  sanitizeDuplicateKeepStrategy,
  sanitizeDuplicateSensitivity,
  type DuplicateCandidateDigest,
  type DuplicateIntelReport,
  type DuplicateIntelligenceMode,
  type DuplicateKeepStrategyExtended,
  type DuplicateSensitivity,
} from '@/utils/gallery/duplicateIntelligenceLogic';
import type { VisualFingerprint } from '@/utils/gallery/visualSearchLogic';

export const MAX_DUPLICATE_SCAN_ITEMS = 80;

export interface DuplicateScanItemInput {
  id: string;
  itemKey?: string;
  filename: string;
  subfolder?: string;
  sizeBytes?: number;
  width?: number;
  height?: number;
  lastModified?: number;
  format?: string;
  /** Optional client-computed SHA-256 of the raw original file bytes. */
  rawHash?: string;
  /** Optional compact image data URL used when not backed by SQLite galleryFileId. */
  dataUrl?: string;
  /** Optional SQLite gallery_folder_files id for direct raw-byte reading. */
  galleryFileId?: string;
}

export interface DuplicateScanParams {
  scope?: string;
  mode?: DuplicateIntelligenceMode;
  sensitivity?: DuplicateSensitivity;
  keepStrategy?: DuplicateKeepStrategyExtended;
  items: DuplicateScanItemInput[];
  store?: SqliteStore;
}

export interface DuplicateScanResult extends DuplicateIntelReport {
  scannedCount: number;
  cachedCount: number;
  computedCount: number;
  durationMs: number;
}

function sha256Hex(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

export async function executeDuplicateIntelligenceScan(
  params: DuplicateScanParams
): Promise<DuplicateScanResult> {
  const startedAt = Date.now();
  const store = params.store || getSqliteStore();
  const scope = sanitizeScope(params.scope || 'local');
  const mode = sanitizeDuplicateIntelligenceMode(params.mode);
  const sensitivity = sanitizeDuplicateSensitivity(params.sensitivity);
  const keepStrategy = sanitizeDuplicateKeepStrategy(params.keepStrategy);

  const safeItems = (params.items || [])
    .filter((it) => it && typeof it.id === 'string' && it.id.trim().length > 0)
    .slice(0, MAX_DUPLICATE_SCAN_ITEMS);

  const itemKeys = safeItems.map(
    (it) => sanitizeMetaKey(it.itemKey || `${scope}:${it.id}`) || `${scope}:${it.id}`
  );

  // Batch-read existing cached perceptual fingerprints from SQLite visual_search_index
  const existingRows = store.getVisualIndexEntries(itemKeys, scope);
  const existingByKey = new Map(existingRows.map((row) => [row.itemKey, row]));

  const digests: DuplicateCandidateDigest[] = [];
  const toUpsert = [];
  let cachedCount = 0;
  let computedCount = 0;

  for (let i = 0; i < safeItems.length; i++) {
    const item = safeItems[i];
    const itemKey = itemKeys[i];
    const filename = String(item.filename || item.id).slice(0, 260);
    const subfolder = typeof item.subfolder === 'string' ? item.subfolder.slice(0, 260) : undefined;
    const sizeBytes = Math.max(0, Number(item.sizeBytes) || 0);
    const width = Math.max(0, Number(item.width) || 0);
    const height = Math.max(0, Number(item.height) || 0);
    const lastModified = Math.max(0, Number(item.lastModified) || 0);
    const format = typeof item.format === 'string' ? item.format.slice(0, 24) : undefined;

    let rawHash: string | null = normalizeRawHash(item.rawHash);
    let fingerprint: VisualFingerprint | null = null;
    let resolvedSize = sizeBytes;

    // 1) Resolve exact buffer from SQLite gallery store if available (true raw bytes)
    let rawBuffer: Buffer | null = null;
    if (item.galleryFileId && isValidGalleryFolderFileId(item.galleryFileId)) {
      const found = store.getGalleryFolderFileBinary(item.galleryFileId);
      if (found && found.bytes && found.bytes.byteLength > 0 && found.mimeType.startsWith('image/')) {
        rawBuffer = Buffer.from(found.bytes);
        rawHash = sha256Hex(rawBuffer);
        if (resolvedSize === 0) resolvedSize = rawBuffer.byteLength;
      }
    }

    // 2) Otherwise decode client-supplied compact dataUrl (still preserves client rawHash if sent!)
    if (!rawBuffer && item.dataUrl) {
      const decoded = decodeSafeImageDataUrl(item.dataUrl);
      if (decoded) {
        rawBuffer = decoded.buffer;
        if (!rawHash) {
          rawHash = sha256Hex(rawBuffer);
        }
      }
    }

    // 3) Check cached SQLite fingerprint first to skip redundant sharp processing
    const existing = existingByKey.get(itemKey);
    if (rawBuffer && (mode === 'smart' || mode === 'perceptual')) {
      try {
        const extracted = await extractVisualFingerprintFromBuffer(rawBuffer);
        fingerprint = extracted.fingerprint;
        computedCount += 1;

        // Cache only if new or changed, while STRICTLY preserving any existing Gemini embeddings/tags/caption
        if (!existing || existing.contentHash !== extracted.contentHash || !existing.fingerprint.dHashHex) {
          toUpsert.push({
            itemKey,
            scope,
            filename,
            contentHash: extracted.contentHash,
            fingerprint: extracted.fingerprint,
            embeddingModel: existing?.embeddingModel || '',
            embedding: existing?.embedding || null,
            caption: existing?.caption || '',
            tags: existing?.tags || [],
            dominantColors: extracted.fingerprint.dominantColors,
          });
        }
      } catch {
        // Fallback cleanly to cached fingerprint if decoding fails on an unusual format
        if (existing?.fingerprint?.dHashHex) {
          fingerprint = existing.fingerprint;
          cachedCount += 1;
        }
      }
    } else if (existing?.fingerprint?.dHashHex) {
      fingerprint = existing.fingerprint;
      cachedCount += 1;
    }

    digests.push({
      id: item.id,
      itemKey,
      filename,
      subfolder,
      sizeBytes: resolvedSize,
      width,
      height,
      lastModified,
      format,
      rawHash,
      fingerprint,
    });
  }

  if (toUpsert.length > 0) {
    store.upsertVisualIndexEntries(toUpsert);
  }

  const report = buildDuplicateIntelligenceReport(digests, {
    mode,
    sensitivity,
    keepStrategy,
  });

  return {
    ...report,
    scannedCount: safeItems.length,
    cachedCount,
    computedCount,
    durationMs: Date.now() - startedAt,
  };
}
