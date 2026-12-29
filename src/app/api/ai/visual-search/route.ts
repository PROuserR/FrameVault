import { NextRequest, NextResponse } from 'next/server';
import {
  MAX_VISUAL_SEARCH_ITEMS,
  VISUAL_EMBEDDING_MODEL,
  executeVisualSearch,
  type VisualSearchItemInput,
} from '@/server/visualSearchService';
import { isGeminiApiKeyConfigured, mapGeminiOnlineError } from '@/server/geminiOnlineService';
import { getSqliteStore } from '@/server/sqliteDb';
import {
  consumeRateLimit,
  extractClientRateLimitKey,
  readJsonBodyWithLimit,
} from '@/server/rateLimiter';
import {
  DEFAULT_VISUAL_SEARCH_MIN_SCORE,
  sanitizeVisualSearchEngine,
  sanitizeVisualSearchMode,
} from '@/utils/gallery/visualSearchLogic';
import { isValidGalleryFolderFileId, sanitizeScope } from '@/server/storageValidation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_REQUEST_BYTES = 24 * 1024 * 1024;

/**
 * GET /api/ai/visual-search
 * Returns persisted SQLite visual index statistics and online AI readiness.
 */
export async function GET(req: NextRequest) {
  try {
    const scope = sanitizeScope(req.nextUrl.searchParams.get('scope') || 'local');
    const store = getSqliteStore();
    const stats = store.getVisualIndexStats(scope);
    return NextResponse.json({
      ...stats,
      embeddingModel: stats.embeddingModel || VISUAL_EMBEDDING_MODEL,
      geminiConfigured: isGeminiApiKeyConfigured(),
    });
  } catch (err) {
    const mapped = mapGeminiOnlineError(err);
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
  }
}

/**
 * POST /api/ai/visual-search
 * Indexes gallery items into SQLite and executes natural-language semantic search,
 * visual style matching, subject/character search, or reference-image similarity search.
 */
export async function POST(req: NextRequest) {
  const rl = consumeRateLimit(extractClientRateLimitKey(req, 'visual-search'), {
    windowMs: 60_000,
    maxRequests: 40,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many visual search requests. Please wait ${rl.retryAfterSeconds}s and try again.` },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const bodyResult = await readJsonBodyWithLimit<Record<string, unknown>>(req, MAX_REQUEST_BYTES);
  if (bodyResult.ok === false) {
    return NextResponse.json({ error: bodyResult.error }, { status: bodyResult.status });
  }

  try {
    const body = bodyResult.data || {};
    const rawAction = String(body.action || 'search');
    const action: 'index' | 'search' | 'similar' =
      rawAction === 'index' ? 'index' : rawAction === 'similar' ? 'similar' : 'search';
    const scope = sanitizeScope(typeof body.scope === 'string' ? body.scope : 'local');
    const mode = sanitizeVisualSearchMode(body.mode);
    const engine = sanitizeVisualSearchEngine(body.engine);

    const rawItems = Array.isArray(body.items) ? body.items : [];
    const items: VisualSearchItemInput[] = rawItems
      .slice(0, MAX_VISUAL_SEARCH_ITEMS)
      .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object' && typeof (it as Record<string, unknown>).id === 'string'))
      .map((it) => ({
        id: String(it.id).slice(0, 180),
        itemKey: typeof it.itemKey === 'string' ? it.itemKey.slice(0, 240) : undefined,
        filename: typeof it.filename === 'string' ? it.filename.slice(0, 260) : undefined,
        dataUrl:
          typeof it.dataUrl === 'string' && it.dataUrl.startsWith('data:image/') && it.dataUrl.length <= 5_500_000
            ? it.dataUrl
            : undefined,
        galleryFileId:
          typeof it.galleryFileId === 'string' && isValidGalleryFolderFileId(it.galleryFileId)
            ? it.galleryFileId
            : undefined,
        tags: Array.isArray(it.tags) ? it.tags.filter((t): t is string => typeof t === 'string').slice(0, 20) : undefined,
        caption: typeof it.caption === 'string' ? it.caption.slice(0, 1000) : undefined,
      }));

    if (items.length === 0) {
      return NextResponse.json(
        { error: 'No gallery images were provided for visual search.' },
        { status: 400 }
      );
    }

    const referenceGalleryFileId =
      typeof body.referenceGalleryFileId === 'string' && isValidGalleryFolderFileId(body.referenceGalleryFileId)
        ? body.referenceGalleryFileId
        : undefined;
    const referenceImageDataUrl =
      typeof body.referenceImageDataUrl === 'string' &&
      body.referenceImageDataUrl.startsWith('data:image/') &&
      body.referenceImageDataUrl.length <= 5_500_000
        ? body.referenceImageDataUrl
        : undefined;

    const outcome = await executeVisualSearch({
      action,
      scope,
      query: typeof body.query === 'string' ? body.query : undefined,
      referenceImageDataUrl,
      referenceGalleryFileId,
      referenceItemId: typeof body.referenceItemId === 'string' ? body.referenceItemId.slice(0, 180) : undefined,
      items,
      mode,
      engine,
      useAiRerank: body.useAiRerank !== false,
      minScore:
        typeof body.minScore === 'number' && Number.isFinite(body.minScore)
          ? Math.max(DEFAULT_VISUAL_SEARCH_MIN_SCORE, Math.min(100, body.minScore))
          : DEFAULT_VISUAL_SEARCH_MIN_SCORE,
      limit: typeof body.limit === 'number' ? body.limit : undefined,
    });

    return NextResponse.json(outcome);
  } catch (err) {
    const mapped = mapGeminiOnlineError(err);
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
  }
}

/**
 * DELETE /api/ai/visual-search
 * Clears persisted visual similarity index entries from SQLite.
 */
export async function DELETE(req: NextRequest) {
  try {
    const scopeParam = req.nextUrl.searchParams.get('scope');
    const scope = scopeParam ? sanitizeScope(scopeParam) : undefined;
    const store = getSqliteStore();
    const deleted = store.clearVisualIndex(scope);
    const stats = store.getVisualIndexStats(scope || 'local');
    return NextResponse.json({
      deleted,
      ...stats,
      geminiConfigured: isGeminiApiKeyConfigured(),
    });
  } catch (err) {
    const mapped = mapGeminiOnlineError(err);
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
  }
}
