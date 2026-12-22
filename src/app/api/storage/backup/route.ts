/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextRequest, NextResponse } from 'next/server';
import { SqliteAuthError, getSqliteStore } from '../../../../server/sqliteDb';
import {
  MAX_BACKUP_PAYLOAD_BYTES,
  type BackupRestoreMode,
} from '../../../../server/storageValidation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/storage/backup
 * - `?format=stats` returns lightweight SQLite row counts and database file size.
 * - default returns a downloadable non-secret JSON snapshot of workspace settings,
 *   gallery metadata, virtual albums, and album items.
 */
export async function GET(req: NextRequest) {
  try {
    const store = getSqliteStore();
    const format = req.nextUrl.searchParams.get('format');
    if (format === 'stats') {
      const stats = store.getStorageStats();
      return NextResponse.json({ stats }, { headers: { 'Cache-Control': 'no-store' } });
    }

    const backup = store.exportWorkspaceBackup();
    const dateStamp = new Date(backup.exportedAt).toISOString().slice(0, 10);
    const filename = `framevault-sqlite-backup-${dateStamp}.json`;

    return new NextResponse(JSON.stringify(backup, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    if (err instanceof SqliteAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: 'Could not export SQLite workspace backup.' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/storage/backup
 * Restores a validated JSON workspace backup into SQLite inside a single transaction.
 * Supports `{ mode: 'merge' | 'replace', backup: {...} }`.
 */
export async function POST(req: NextRequest) {
  try {
    const contentLength = Number(req.headers.get('content-length') || 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_BACKUP_PAYLOAD_BYTES) {
      return NextResponse.json(
        { error: 'Backup payload exceeds the 5 MB safety limit.' },
        { status: 413 }
      );
    }

    const rawText = await req.text();
    if (Buffer.byteLength(rawText, 'utf8') > MAX_BACKUP_PAYLOAD_BYTES) {
      return NextResponse.json(
        { error: 'Backup payload exceeds the 5 MB safety limit.' },
        { status: 413 }
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return NextResponse.json({ error: 'Invalid JSON backup file.' }, { status: 400 });
    }

    const envelope =
      parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    if (!envelope) {
      return NextResponse.json({ error: 'Backup payload must be a JSON object.' }, { status: 400 });
    }

    const mode: BackupRestoreMode = envelope.mode === 'replace' ? 'replace' : 'merge';
    const payload =
      envelope.backup && typeof envelope.backup === 'object' && !Array.isArray(envelope.backup)
        ? envelope.backup
        : envelope;

    const store = getSqliteStore();
    const result = store.importWorkspaceBackup(payload, mode);
    const stats = store.getStorageStats();
    return NextResponse.json(
      { result, stats },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    if (err instanceof SqliteAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: 'Could not restore SQLite workspace backup.' },
      { status: 500 }
    );
  }
}
