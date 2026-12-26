/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextResponse } from 'next/server';
import { SANDBOX_MEDIA_CSP, resolveSafeServedMediaType } from '@/server/networkSecurity';
import { getSqliteStore } from '@/server/sqliteDb';
import { isValidPixelBlastCardId } from '@/server/storageValidation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/storage/pixel-blast-cards/[id]
 * Serves raw binary image bytes stored in local SQLite for persistent Pixel Blast deck cards.
 */
export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const decoded = decodeURIComponent(id || '');
    if (!isValidPixelBlastCardId(decoded)) {
      return NextResponse.json({ error: 'Invalid card ID.' }, { status: 400 });
    }

    const store = getSqliteStore();
    const record = store.getPixelBlastCardBinary(decoded);
    if (!record) {
      return NextResponse.json({ error: 'Card image not found.' }, { status: 404 });
    }

    const safeFilename = record.filename.replace(/["\\\r\n]/g, '_').slice(0, 120) || 'image.jpg';
    const buffer = Buffer.from(record.bytes);
    const safeMedia = resolveSafeServedMediaType(record.mimeType, buffer, safeFilename);
    const disposition = safeMedia.forceAttachment ? 'attachment' : 'inline';

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': safeMedia.forceAttachment ? safeMedia.contentType : record.mimeType,
        'Content-Length': String(buffer.byteLength),
        'Content-Disposition': `${disposition}; filename="${safeFilename}"`,
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': SANDBOX_MEDIA_CSP,
        'Cache-Control': 'private, max-age=86400',
      },
    });
  } catch (err) {
    console.error('[storage/pixel-blast-cards/[id]] GET failed:', err);
    return NextResponse.json({ error: 'Unable to load card image.' }, { status: 500 });
  }
}
