'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { fetchApiJson } from '@/utils/core/safeFetchJson';
import { getGalleryMediaKind, type FolderGalleryItem } from '@/utils/gallery/folderGalleryLogic';
import { buildGalleryMetaKey } from '@/utils/gallery/galleryMetadataStore';
import {
  DEFAULT_VISUAL_SEARCH_MIN_SCORE,
  type VisualSearchEngine,
  type VisualSearchIndexStats,
  type VisualSearchMatch,
  type VisualSearchMode,
} from '@/utils/gallery/visualSearchLogic';

export interface VisualSearchApiResponse {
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

const MAX_CLIENT_THUMB_EDGE = 384;
const SQLITE_GALLERY_URL_RE = /^\/api\/storage\/gallery-files\/([a-zA-Z0-9_-]{8,80})$/;

export function extractGalleryFileIdFromUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  const match = url.trim().match(SQLITE_GALLERY_URL_RE);
  return match ? match[1] : undefined;
}

/**
 * Downscales an image URL or File in browser canvas to a compact JPEG data URL
 * so visual search payloads stay tiny and fast.
 */
export async function imageSourceToCompactDataUrl(
  src: string | File,
  maxEdge = MAX_CLIENT_THUMB_EDGE
): Promise<string | null> {
  if (typeof window === 'undefined') return null;

  let objectUrl: string | null = null;
  try {
    const loadSrc =
      typeof src === 'string'
        ? src
        : (objectUrl = URL.createObjectURL(src));

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to load image for visual search'));
      el.src = loadSrc;
    });

    const natW = img.naturalWidth || img.width || 1;
    const natH = img.naturalHeight || img.height || 1;
    const scale = Math.min(1, maxEdge / Math.max(natW, natH));
    const w = Math.max(1, Math.round(natW * scale));
    const h = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.8);
  } catch {
    return null;
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

export interface PreparedVisualSearchItem {
  id: string;
  itemKey: string;
  filename: string;
  dataUrl?: string;
  galleryFileId?: string;
  tags?: string[];
}

export async function prepareGalleryItemsForVisualSearch(
  items: FolderGalleryItem[],
  maxItems = 48
): Promise<PreparedVisualSearchItem[]> {
  const imageItems = items
    .filter((it) => getGalleryMediaKind(it) === 'image')
    .slice(0, maxItems);

  const prepared: PreparedVisualSearchItem[] = [];
  for (const it of imageItems) {
    const itemKey = buildGalleryMetaKey('local', it);
    const galleryFileId = extractGalleryFileIdFromUrl(it.previewUrl);
    if (galleryFileId) {
      prepared.push({
        id: it.id,
        itemKey,
        filename: it.filename,
        galleryFileId,
        tags: it.tags,
      });
      continue;
    }

    const src = it.thumbnailUrl || it.previewUrl;
    const dataUrl = await imageSourceToCompactDataUrl(src);
    prepared.push({
      id: it.id,
      itemKey,
      filename: it.filename,
      ...(dataUrl ? { dataUrl } : {}),
      tags: it.tags,
    });
  }
  return prepared;
}

export async function fetchVisualIndexStats(scope = 'local'): Promise<VisualSearchIndexStats | null> {
  const res = await fetchApiJson<VisualSearchIndexStats>(
    `/api/ai/visual-search?scope=${encodeURIComponent(scope)}`
  );
  return res.ok ? res.data : null;
}

export async function clearVisualSearchIndex(scope = 'local'): Promise<VisualSearchIndexStats | null> {
  const res = await fetchApiJson<VisualSearchIndexStats & { deleted: number }>(
    `/api/ai/visual-search?scope=${encodeURIComponent(scope)}`,
    { method: 'DELETE' }
  );
  return res.ok ? res.data : null;
}

export async function runVisualSearchRequest(params: {
  action?: 'search' | 'similar' | 'index';
  scope?: string;
  query?: string;
  mode: VisualSearchMode;
  engine: VisualSearchEngine;
  useAiRerank?: boolean;
  minScore?: number;
  referenceItemId?: string;
  referenceGalleryFileId?: string;
  referenceImageDataUrl?: string;
  items: PreparedVisualSearchItem[];
  signal?: AbortSignal;
}): Promise<{ ok: true; data: VisualSearchApiResponse } | { ok: false; error: string }> {
  const res = await fetchApiJson<VisualSearchApiResponse>('/api/ai/visual-search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: params.signal,
    body: JSON.stringify({
      action: params.action || 'search',
      scope: params.scope || 'local',
      query: params.query || '',
      mode: params.mode,
      engine: params.engine,
      useAiRerank: params.useAiRerank !== false,
      minScore: Math.max(DEFAULT_VISUAL_SEARCH_MIN_SCORE, params.minScore ?? DEFAULT_VISUAL_SEARCH_MIN_SCORE),
      referenceItemId: params.referenceItemId,
      referenceGalleryFileId: params.referenceGalleryFileId,
      referenceImageDataUrl: params.referenceImageDataUrl,
      items: params.items,
    }),
  });
  if (!res.ok) {
    return { ok: false, error: res.error || 'Visual search failed. Please retry.' };
  }
  return { ok: true, data: res.data };
}
