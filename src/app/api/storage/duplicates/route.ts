import { NextRequest, NextResponse } from 'next/server';
import {
  MAX_DUPLICATE_SCAN_ITEMS,
  executeDuplicateIntelligenceScan,
  type DuplicateScanItemInput,
} from '@/server/duplicateIntelligenceService';
import {
  consumeRateLimit,
  extractClientRateLimitKey,
  readJsonBodyWithLimit,
} from '@/server/rateLimiter';
import { isValidGalleryFolderFileId, sanitizeScope } from '@/server/storageValidation';
import {
  sanitizeDuplicateIntelligenceMode,
  sanitizeDuplicateKeepStrategy,
  sanitizeDuplicateSensitivity,
} from '@/utils/gallery/duplicateIntelligenceLogic';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_REQUEST_BYTES = 24 * 1024 * 1024;

/**
 * POST /api/storage/duplicates
 * Runs offline Duplicate Intelligence scan using exact raw-byte SHA-256 hashing
 * and sharp perceptual fingerprinting (cached in SQLite `visual_search_index`).
 */
export async function POST(req: NextRequest) {
  const rl = consumeRateLimit(extractClientRateLimitKey(req, 'duplicate-scan'), {
    windowMs: 60_000,
    maxRequests: 45,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many duplicate scan requests. Please wait ${rl.retryAfterSeconds}s and try again.` },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const bodyResult = await readJsonBodyWithLimit<Record<string, unknown>>(req, MAX_REQUEST_BYTES);
  if (bodyResult.ok === false) {
    return NextResponse.json({ error: bodyResult.error }, { status: bodyResult.status });
  }

  try {
    const body = bodyResult.data || {};
    const scope = sanitizeScope(typeof body.scope === 'string' ? body.scope : 'local');
    const mode = sanitizeDuplicateIntelligenceMode(body.mode);
    const sensitivity = sanitizeDuplicateSensitivity(body.sensitivity);
    const keepStrategy = sanitizeDuplicateKeepStrategy(body.keepStrategy);

    const rawItems = Array.isArray(body.items) ? body.items : [];
    const items: DuplicateScanItemInput[] = rawItems
      .slice(0, MAX_DUPLICATE_SCAN_ITEMS)
      .filter(
        (it): it is Record<string, unknown> =>
          Boolean(it && typeof it === 'object' && typeof (it as Record<string, unknown>).id === 'string')
      )
      .map((it) => ({
        id: String(it.id).slice(0, 180),
        itemKey: typeof it.itemKey === 'string' ? it.itemKey.slice(0, 240) : undefined,
        filename: String(it.filename || it.id).slice(0, 260),
        subfolder: typeof it.subfolder === 'string' ? it.subfolder.slice(0, 260) : undefined,
        sizeBytes: typeof it.sizeBytes === 'number' && Number.isFinite(it.sizeBytes) ? Math.max(0, it.sizeBytes) : 0,
        width: typeof it.width === 'number' && Number.isFinite(it.width) ? Math.max(0, it.width) : 0,
        height: typeof it.height === 'number' && Number.isFinite(it.height) ? Math.max(0, it.height) : 0,
        lastModified:
          typeof it.lastModified === 'number' && Number.isFinite(it.lastModified)
            ? Math.max(0, it.lastModified)
            : 0,
        format: typeof it.format === 'string' ? it.format.slice(0, 24) : undefined,
        rawHash: typeof it.rawHash === 'string' ? it.rawHash.slice(0, 128) : undefined,
        dataUrl:
          typeof it.dataUrl === 'string' && it.dataUrl.startsWith('data:image/') && it.dataUrl.length <= 5_500_000
            ? it.dataUrl
            : undefined,
        galleryFileId:
          typeof it.galleryFileId === 'string' && isValidGalleryFolderFileId(it.galleryFileId)
            ? it.galleryFileId
            : undefined,
      }));

    if (items.length === 0) {
      return NextResponse.json(
        { error: 'No gallery images were provided for duplicate scanning.' },
        { status: 400 }
      );
    }

    const result = await executeDuplicateIntelligenceScan({
      scope,
      mode,
      sensitivity,
      keepStrategy,
      items,
    });

    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Duplicate scan failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
