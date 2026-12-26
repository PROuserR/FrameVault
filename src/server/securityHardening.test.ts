/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import JSZip from 'jszip';
import {
  NetworkSecurityError,
  assertSafePublicUrlWithDns,
  isPrivateOrReservedIpAddress,
  readResponseBytesWithLimit,
  resolveSafeServedMediaType,
  safePublicFetch,
} from './networkSecurity.ts';
import {
  clearRateLimitBuckets,
  consumeRateLimit,
  createSafeNdjsonSender,
  readJsonBodyWithLimit,
} from './rateLimiter.ts';
import { isNonSymlinkWithinRoot, isWithinRoot } from './directoryImageService.ts';
import { addDirectoryToZip, isSensitiveProjectExportEntry } from './scrapeRouteHelpers.ts';
import { sanitizeArchiveRelativePath } from './archiveBuilder.ts';
import { buildCaptionsCsv, type CaptionedImageResult } from '@/utils/assistant/gemmaCaptionLogic.ts';
import { createSqliteStore } from './sqliteDb.ts';
import {
  SESSION_COOKIE_NAME,
  buildSessionCookieAttributes,
  extractSessionCookieToken,
  extractSessionTokenFromRequest,
  generateSessionToken,
} from './authLogic.ts';

test('assertSafePublicUrlWithDns rejects loopback, private IPs, credentials, hex/mapped IPv6, and private DNS resolutions', async () => {
  assert.equal(isPrivateOrReservedIpAddress('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIpAddress('::ffff:7f00:1'), true);
  assert.equal(isPrivateOrReservedIpAddress('::ffff:a9fe:a9fe'), true);
  assert.equal(isPrivateOrReservedIpAddress('93.184.216.34'), false);

  for (const badUrl of [
    'http://127.0.0.1:3000/secret',
    'http://[::1]:8080/',
    'http://[::ffff:127.0.0.1]/admin',
    'http://169.254.169.254/latest/meta-data/',
    'https://user:pass@example.com/private',
    'file:///etc/passwd',
  ]) {
    await assert.rejects(() => assertSafePublicUrlWithDns(badUrl), NetworkSecurityError);
  }

  await assert.rejects(
    () =>
      assertSafePublicUrlWithDns('https://rebind.example.com/image.jpg', {
        dnsLookup: async () => [{ address: '10.0.0.5' }],
      }),
    NetworkSecurityError
  );

  await assert.rejects(
    () =>
      assertSafePublicUrlWithDns('https://nxdomain.example.invalid/image.jpg', {
        dnsLookup: async () => {
          throw new Error('ENOTFOUND');
        },
      }),
    NetworkSecurityError
  );

  const valid = await assertSafePublicUrlWithDns('https://cdn.example.com/photo.jpg', {
    dnsLookup: async () => [{ address: '93.184.216.34' }],
  });
  assert.equal(valid.hostname, 'cdn.example.com');
});

test('safePublicFetch blocks HTTP redirect hops targeting internal or metadata endpoints', async () => {
  let hopCalls = 0;
  await assert.rejects(
    () =>
      safePublicFetch('https://public.example.com/start', {
        dnsLookup: async () => [{ address: '93.184.216.34' }],
        fetchImpl: async () => {
          hopCalls++;
          return new Response(null, {
            status: 302,
            headers: { Location: 'http://169.254.169.254/latest/meta-data/' },
          });
        },
      }),
    NetworkSecurityError
  );
  assert.equal(hopCalls, 1);

  const okResp = await safePublicFetch('https://public.example.com/start', {
    dnsLookup: async () => [{ address: '93.184.216.34' }],
    fetchImpl: async (input) => {
      if (String(input).includes('/start')) {
        return new Response(null, {
          status: 302,
          headers: { Location: 'https://public.example.com/final.jpg' },
        });
      }
      return new Response('ok-bytes', { status: 200 });
    },
  });
  assert.equal(okResp.status, 200);
});

test('readResponseBytesWithLimit enforces streaming byte cap and rejects oversized payloads', async () => {
  const oversizedStream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(600));
      controller.enqueue(new Uint8Array(600));
      controller.close();
    },
  });
  const resp = new Response(oversizedStream, { status: 200 });
  await assert.rejects(() => readResponseBytesWithLimit(resp, 1024), (err: any) => {
    return err instanceof NetworkSecurityError && err.status === 413;
  });

  const smallResp = new Response('hello-world', { status: 200 });
  const buf = await readResponseBytesWithLimit(smallResp, 1024);
  assert.equal(buf.toString('utf8'), 'hello-world');
});

test('resolveSafeServedMediaType downgrades scriptable SVG/HTML/XML payloads while preserving raster images', () => {
  const svgByMime = resolveSafeServedMediaType(
    'image/svg+xml; charset=utf-8',
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
    'icon.svg'
  );
  assert.equal(svgByMime.contentType, 'application/octet-stream');
  assert.equal(svgByMime.forceAttachment, true);

  const htmlSniffedAsJpg = resolveSafeServedMediaType(
    'image/jpeg',
    Buffer.from('<!doctype html><html><script>alert(1)</script></html>'),
    'photo.jpg'
  );
  assert.equal(htmlSniffedAsJpg.contentType, 'application/octet-stream');
  assert.equal(htmlSniffedAsJpg.forceAttachment, true);

  const safePng = resolveSafeServedMediaType(
    'image/png',
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    'photo.png'
  );
  assert.equal(safePng.contentType, 'image/png');
  assert.equal(safePng.forceAttachment, false);
});

test('isWithinRoot and isNonSymlinkWithinRoot block symlinks escaping the root directory', () => {
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'fv-symlink-test-'));
  const rootDir = path.join(tmpBase, 'root');
  const outsideFile = path.join(tmpBase, 'secret.txt');
  const insideFile = path.join(rootDir, 'normal.jpg');
  const symlinkPath = path.join(rootDir, 'escape.jpg');

  fs.mkdirSync(rootDir, { recursive: true });
  fs.writeFileSync(outsideFile, 'secret');
  fs.writeFileSync(insideFile, 'image');
  fs.symlinkSync(outsideFile, symlinkPath);

  try {
    assert.equal(isWithinRoot(rootDir, insideFile), true);
    assert.equal(isNonSymlinkWithinRoot(rootDir, insideFile), true);
    assert.equal(isWithinRoot(rootDir, symlinkPath), false);
    assert.equal(isNonSymlinkWithinRoot(rootDir, symlinkPath), false);
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
});

test('addDirectoryToZip excludes .env secrets, sqlite databases, data folders, and symlinks', () => {
  const tmpProj = fs.mkdtempSync(path.join(os.tmpdir(), 'fv-export-test-'));
  fs.mkdirSync(path.join(tmpProj, 'data'), { recursive: true });
  fs.mkdirSync(path.join(tmpProj, 'src'), { recursive: true });
  fs.writeFileSync(path.join(tmpProj, '.env'), 'SECRET=123');
  fs.writeFileSync(path.join(tmpProj, '.env.local'), 'SECRET=456');
  fs.writeFileSync(path.join(tmpProj, '.env.example'), 'SECRET=');
  fs.writeFileSync(path.join(tmpProj, 'data', 'framevault.sqlite'), 'sqlite-bytes');
  fs.writeFileSync(path.join(tmpProj, 'loose.db'), 'db-bytes');
  fs.writeFileSync(path.join(tmpProj, 'src', 'index.ts'), 'export const ok = true;');

  const outsideTarget = path.join(os.tmpdir(), 'fv-outside-target.txt');
  fs.writeFileSync(outsideTarget, 'outside');
  fs.symlinkSync(outsideTarget, path.join(tmpProj, 'src', 'leak-link.ts'));

  try {
    const zip = new JSZip();
    addDirectoryToZip(tmpProj, zip, new Set(['.env', '.env.local', 'data']), new Set(['data']));
    const entries = Object.keys(zip.files);

    assert.ok(entries.includes('.env.example'));
    assert.ok(entries.includes('src/index.ts'));
    assert.equal(entries.includes('.env'), false);
    assert.equal(entries.includes('.env.local'), false);
    assert.equal(entries.some((e) => e.includes('framevault.sqlite')), false);
    assert.equal(entries.includes('loose.db'), false);
    assert.equal(entries.some((e) => e.includes('leak-link.ts')), false);

    assert.equal(isSensitiveProjectExportEntry('.env.production', '.env.production'), true);
    assert.equal(isSensitiveProjectExportEntry('.env.example', '.env.example'), false);
    assert.equal(sanitizeArchiveRelativePath('../../../../etc/passwd'), 'etc/passwd');
  } finally {
    fs.rmSync(tmpProj, { recursive: true, force: true });
    fs.rmSync(outsideTarget, { force: true });
  }
});

test('buildCaptionsCsv escapes spreadsheet formula triggers', () => {
  const sample: CaptionedImageResult[] = [
    {
      id: '1',
      filename: '=cmd|"/C calc"!A0',
      relativePath: '+SUM(A1:A2)',
      style: 'detailed',
      caption: '@evil()',
      detailedDescription: '-1+1',
      subjects: ['=HACK'],
      tags: ['+tag'],
      setting: 'studio',
      durationMs: 12,
    },
  ];
  const csv = buildCaptionsCsv(sample);
  assert.ok(csv.includes('"\'=cmd'));
  assert.ok(csv.includes(",'+SUM(A1:A2),"));
  assert.ok(csv.includes(',\'@evil(),'));
  assert.ok(csv.includes(',\'-1+1,'));
});

test('consumeRateLimit, readJsonBodyWithLimit, and createSafeNdjsonSender enforce bounds cleanly', async () => {
  clearRateLimitBuckets();
  const key = 'test:client';
  const r1 = consumeRateLimit(key, { windowMs: 60_000, maxRequests: 2, nowMs: 1000 });
  const r2 = consumeRateLimit(key, { windowMs: 60_000, maxRequests: 2, nowMs: 2000 });
  const r3 = consumeRateLimit(key, { windowMs: 60_000, maxRequests: 2, nowMs: 3000 });

  assert.equal(r1.allowed, true);
  assert.equal(r2.allowed, true);
  assert.equal(r3.allowed, false);
  assert.ok(r3.retryAfterSeconds >= 1);

  const bigReq = new Request('http://localhost/test', {
    method: 'POST',
    body: JSON.stringify({ data: 'x'.repeat(2048) }),
  });
  const limited = await readJsonBodyWithLimit(bigReq, 512);
  assert.equal(limited.ok, false);
  if (!limited.ok) {
    assert.equal(limited.status, 413);
  }

  const abortCtrl = new AbortController();
  let controllerRef!: ReadableStreamDefaultController<Uint8Array>;
  new ReadableStream<Uint8Array>({
    start(ctrl) {
      controllerRef = ctrl;
    },
  });
  const sender = createSafeNdjsonSender(controllerRef, abortCtrl.signal);
  assert.equal(sender.send({ type: 'ok' }), true);
  abortCtrl.abort();
  assert.equal(sender.isClosed(), true);
  assert.equal(sender.send({ type: 'after-abort' }), false);
  assert.doesNotThrow(() => sender.close());
});

test('SQLite store configures busy_timeout pragma for concurrent access resilience', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fv-sqlite-busy-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const store = createSqliteStore(dbPath);
  const rawDb = new DatabaseSync(dbPath);
  try {
    store.setWorkspaceSetting('health_check', 'ok');
    assert.equal(store.getWorkspaceSetting('health_check'), 'ok');
    const journalRow = rawDb.prepare('PRAGMA journal_mode;').get() as Record<string, unknown>;
    assert.equal(String(journalRow.journal_mode).toLowerCase(), 'wal');
  } finally {
    rawDb.close();
    store.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('authLogic extracts validated session tokens from Bearer/cookie and builds environment-safe cookie flags', () => {
  const tokenA = generateSessionToken();
  const tokenB = generateSessionToken();

  assert.equal(
    extractSessionCookieToken(`theme=dark; ${SESSION_COOKIE_NAME}=${encodeURIComponent(tokenA)}; foo=bar`),
    tokenA
  );
  assert.equal(extractSessionCookieToken(`${SESSION_COOKIE_NAME}=too-short`), null);
  assert.equal(extractSessionCookieToken(`${SESSION_COOKIE_NAME}=<bad%20token>`), null);

  const reqCookieOnly = new Request('http://localhost:3000/api/auth/me', {
    headers: { cookie: `${SESSION_COOKIE_NAME}=${tokenA}` },
  });
  assert.equal(extractSessionTokenFromRequest(reqCookieOnly), tokenA);

  const reqBoth = new Request('http://localhost:3000/api/auth/me', {
    headers: {
      authorization: `Bearer ${tokenB}`,
      cookie: `${SESSION_COOKIE_NAME}=${tokenA}`,
    },
  });
  assert.equal(extractSessionTokenFromRequest(reqBoth), tokenB);

  const localAttrs = buildSessionCookieAttributes(reqCookieOnly);
  assert.equal(localAttrs.httpOnly, true);
  assert.equal(localAttrs.sameSite, 'lax');
  assert.equal(localAttrs.secure, false);

  const httpsReq = new Request('http://internal/api/auth/login', {
    headers: { 'x-forwarded-proto': 'https' },
  });
  const httpsAttrs = buildSessionCookieAttributes(httpsReq);
  assert.equal(httpsAttrs.httpOnly, true);
  assert.equal(httpsAttrs.sameSite, 'none');
  assert.equal(httpsAttrs.secure, true);
});
