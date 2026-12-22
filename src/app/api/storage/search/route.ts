/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextRequest, NextResponse } from 'next/server';
import { SqliteAuthError, getSqliteStore } from '../../../../server/sqliteDb';
import { MAX_SEARCH_LIMIT, sanitizeSearchQuery } from '../../../../server/storageValidation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/storage/search?q=<term>&limit=<n>
 * Fast parameterized SQLite search across virtual albums, tags, and saved file metadata.
 */
export async function GET(req: NextRequest) {
  try {
    const q = sanitizeSearchQuery(req.nextUrl.searchParams.get('q') || '');
    if (!q) {
      return NextResponse.json({ results: [], query: '' }, { headers: { 'Cache-Control': 'no-store' } });
    }
    const rawLimit = Number(req.nextUrl.searchParams.get('limit') || 20);
    const limit = Number.isFinite(rawLimit)
      ? Math.max(1, Math.min(MAX_SEARCH_LIMIT, Math.round(rawLimit)))
      : 20;

    const store = getSqliteStore();
    const results = store.searchWorkspaceStorage(q, limit);
    return NextResponse.json(
      { query: q, results },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    if (err instanceof SqliteAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: 'Global search failed.' },
      { status: 500 }
    );
  }
}
