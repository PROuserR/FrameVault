'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { fetchApiJson } from '@/utils/core/safeFetchJson';
import { getGalleryMediaKind, type FolderGalleryItem } from '@/utils/gallery/folderGalleryLogic';
import { resolveFolderItemBlob } from '@/utils/gallery/folderThumbnailCache';
import { buildGalleryMetaKey } from '@/utils/gallery/galleryMetadataStore';
import {
  extractGalleryFileIdFromUrl,
  imageSourceToCompactDataUrl,
} from '@/utils/gallery/visualSearchClient';
import type {
  DuplicateIntelReport,
  DuplicateIntelligenceMode,
  DuplicateKeepStrategyExtended,
  DuplicateSensitivity,
} from '@/utils/gallery/duplicateIntelligenceLogic';

export interface DuplicateScanApiResponse extends DuplicateIntelReport {
  scannedCount: number;
  cachedCount: number;
  computedCount: number;
  durationMs: number;
}

export interface PreparedDuplicateCandidate {
  id: string;
  itemKey: string;
  filename: string;
  subfolder?: string;
  sizeBytes: number;
  width: number;
  height: number;
  lastModified: number;
  format?: string;
  rawHash?: string;
  dataUrl?: string;
  galleryFileId?: string;
}

const DIRECT_BLOB_DATAURL_MAX_BYTES = 3.5 * 1024 * 1024;
const SUPPORTED_INLINE_MIME = /^image\/(?:jpeg|jpg|png|webp|gif|avif|bmp)$/i;

async function computeArrayBufferSha256Hex(buf: ArrayBuffer): Promise<string | undefined> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return undefined;
  try {
    const digest = await crypto.subtle.digest('SHA-256', buf);
    const bytes = new Uint8Array(digest);
    let hex = '';
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
    return hex;
  } catch {
    return undefined;
  }
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Prepares gallery image items for server-side Duplicate Intelligence scanning.
 * Fast path (zero canvas readback!):
 * - SQLite-backed gallery files send only `galleryFileId` so the server hashes & fingerprints raw bytes directly.
 * - Local/sample blobs <= 3.5 MB send raw base64 directly (100x faster than canvas `toDataURL` on software GPUs!)
 *   along with the true raw-byte SHA-256 digest.
 * - Larger files compute raw SHA-256 directly from the Blob and fall back to a compact 384px JPEG preview.
 */
export async function prepareItemsForDuplicateScan(
  items: FolderGalleryItem[],
  maxItems = 80,
  signal?: AbortSignal
): Promise<PreparedDuplicateCandidate[]> {
  const imageItems = items
    .filter((it) => getGalleryMediaKind(it) === 'image')
    .slice(0, maxItems);

  const prepared: PreparedDuplicateCandidate[] = new Array(imageItems.length);
  const concurrency = 4;

  for (let start = 0; start < imageItems.length; start += concurrency) {
    if (signal?.aborted) break;
    const slice = imageItems.slice(start, start + concurrency);
    await Promise.all(
      slice.map(async (it, offset) => {
        if (signal?.aborted) return;
        const itemKey = buildGalleryMetaKey('local', it);
        const galleryFileId = extractGalleryFileIdFromUrl(it.previewUrl);

        if (galleryFileId) {
          prepared[start + offset] = {
            id: it.id,
            itemKey,
            filename: it.filename,
            subfolder: it.subfolder,
            sizeBytes: it.sizeBytes || 0,
            width: it.width || 0,
            height: it.height || 0,
            lastModified: it.lastModified || 0,
            galleryFileId,
          };
          return;
        }

        let rawHash: string | undefined;
        let dataUrl: string | undefined;

        try {
          const rawBlob = await resolveFolderItemBlob(it.id, it.previewUrl);
          if (rawBlob && rawBlob.size > 0) {
            const buf = await rawBlob.arrayBuffer();
            rawHash = await computeArrayBufferSha256Hex(buf);

            const mime = (rawBlob.type || '').toLowerCase();
            if (rawBlob.size <= DIRECT_BLOB_DATAURL_MAX_BYTES && SUPPORTED_INLINE_MIME.test(mime)) {
              const normalizedMime = mime === 'image/jpg' ? 'image/jpeg' : mime;
              dataUrl = `data:${normalizedMime};base64,${arrayBufferToBase64(buf)}`;
            }
          }
        } catch {
          // Safe fallback below
        }

        if (!dataUrl && !signal?.aborted) {
          const src = it.thumbnailUrl || it.previewUrl;
          dataUrl = (await imageSourceToCompactDataUrl(src, 384)) || undefined;
        }

        prepared[start + offset] = {
          id: it.id,
          itemKey,
          filename: it.filename,
          subfolder: it.subfolder,
          sizeBytes: it.sizeBytes || 0,
          width: it.width || 0,
          height: it.height || 0,
          lastModified: it.lastModified || 0,
          ...(rawHash ? { rawHash } : {}),
          ...(dataUrl ? { dataUrl } : {}),
        };
      })
    );
  }

  return prepared.filter(Boolean);
}

export async function runDuplicateIntelligenceScan(params: {
  scope?: string;
  mode: DuplicateIntelligenceMode;
  sensitivity: DuplicateSensitivity;
  keepStrategy: DuplicateKeepStrategyExtended;
  items: PreparedDuplicateCandidate[];
  signal?: AbortSignal;
}): Promise<{ ok: true; data: DuplicateScanApiResponse } | { ok: false; error: string }> {
  const res = await fetchApiJson<DuplicateScanApiResponse>('/api/storage/duplicates', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: params.signal,
    body: JSON.stringify({
      scope: params.scope || 'local',
      mode: params.mode,
      sensitivity: params.sensitivity,
      keepStrategy: params.keepStrategy,
      items: params.items,
    }),
  });

  if (res.ok === false) {
    return { ok: false, error: res.error || 'Duplicate scan failed. Please retry.' };
  }
  return { ok: true, data: res.data };
}
