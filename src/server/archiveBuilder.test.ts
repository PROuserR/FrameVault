import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import JSZip from 'jszip';
import {
  buildCompressedArchive,
  createStreamingArchiveResponseStream,
  saveStagedArchive,
  saveStagedArchiveFromEntries,
  openStagedArchiveReadStream,
  readStagedArchive,
  deleteStagedArchive,
  consumeStagedArchive,
} from './archiveBuilder.ts';

async function collectWebStream(stream: ReadableStream<Uint8Array>): Promise<Buffer> {
  const reader = stream.getReader();
  const chunks: Buffer[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

test('buildCompressedArchive creates valid multi-folder .zip archive, sanitizes traversal paths, and emits progress up to 100%', async () => {
  const entries = [
    { path: 'Gallery_One/photo_01.jpg', data: Buffer.from('JPEG_BYTES') },
    { path: 'Gallery_Two/photo_02.png', data: Buffer.from('PNG_BYTES') },
    { path: '../../traversal/ignored.txt', data: Buffer.from('SANITIZED_ENTRY') },
    { path: 'readme.txt', data: Buffer.from('ARCHIVE_README_CONTENT_REPEAT_REPEAT') },
  ];

  const reported: number[] = [];
  const result = await buildCompressedArchive(entries, 'zip', {
    onProgress: (pct) => reported.push(pct),
  });
  assert.equal(result.format, 'zip');
  assert.equal(result.contentType, 'application/zip');
  // ZIP PK\x03\x04 magic bytes
  assert.equal(result.buffer.subarray(0, 4).toString('hex'), '504b0304');
  assert.equal(reported[0], 0);
  assert.equal(reported[reported.length - 1], 100);

  const loaded = await JSZip.loadAsync(result.buffer);
  assert.ok(loaded.file('Gallery_One/photo_01.jpg'));
  assert.ok(loaded.file('Gallery_Two/photo_02.png'));
  assert.ok(loaded.file('traversal/ignored.txt'));
  assert.ok(loaded.file('readme.txt'));
  assert.equal(loaded.file('../../traversal/ignored.txt'), null);
  assert.equal(await loaded.file('Gallery_One/photo_01.jpg')!.async('string'), 'JPEG_BYTES');
});

test('createStreamingArchiveResponseStream streams valid ZIP output without blocking', async () => {
  const entries = [
    { path: 'folder/a.jpg', data: Buffer.from('STREAM_JPEG_A') },
    { path: 'folder/b.txt', data: Buffer.from('STREAM_TEXT_B') },
  ];
  const { stream, format, contentType } = await createStreamingArchiveResponseStream(entries, 'zip');
  assert.equal(format, 'zip');
  assert.equal(contentType, 'application/zip');

  const buf = await collectWebStream(stream);
  assert.equal(buf.subarray(0, 4).toString('hex'), '504b0304');
  const loaded = await JSZip.loadAsync(buf);
  assert.equal(await loaded.file('folder/a.jpg')!.async('string'), 'STREAM_JPEG_A');
  assert.equal(await loaded.file('folder/b.txt')!.async('string'), 'STREAM_TEXT_B');
});

test('saveStagedArchive and consumeStagedArchive transfer buffer once and reject invalid tokens', async () => {
  const payload = Buffer.from('ZIP_STAGED_BINARY_CONTENT');
  const meta = await saveStagedArchive(payload, {
    filename: 'Test Album.zip',
    format: 'zip',
    contentType: 'application/zip',
    fileCount: 3,
  });

  assert.equal(meta.totalBytes, payload.length);
  const consumed = await consumeStagedArchive(meta.token);
  assert.ok(consumed);
  assert.equal(consumed.meta.filename, 'Test Album.zip');
  assert.equal(consumed.buffer.toString('utf8'), 'ZIP_STAGED_BINARY_CONTENT');

  // Second read must return null (one-time cleanup)
  assert.equal(await consumeStagedArchive(meta.token), null);
  // Path traversal token must be rejected
  assert.equal(await consumeStagedArchive('../../etc/passwd'), null);
});

test('saveStagedArchiveFromEntries streams ZIP directly to disk with accurate SHA-256 and supports Range + consumeOnComplete', async () => {
  const staged = await saveStagedArchiveFromEntries(
    [
      { path: '001.jpg', data: Buffer.from('IMAGE_ONE_DATA') },
      { path: '002.txt', data: Buffer.from('TEXT_TWO_DATA') },
    ],
    {
      filename: 'DiskStreamed.zip',
      format: 'zip',
      contentType: 'application/zip',
      fileCount: 2,
    }
  );

  assert.ok(staged.totalBytes > 40);
  assert.match(staged.archiveSha256 || '', /^[0-9a-f]{64}$/);

  const part1 = await openStagedArchiveReadStream(staged.token, {
    start: 0,
    end: 15,
    consumeOnComplete: false,
  });
  assert.ok(part1);
  assert.equal(part1.byteLength, 16);
  const part1Buf = await collectWebStream(part1.stream);
  assert.equal(part1Buf.subarray(0, 4).toString('hex'), '504b0304');

  const fullConsume = await openStagedArchiveReadStream(staged.token, {
    consumeOnComplete: true,
  });
  assert.ok(fullConsume);
  const fullBuf = await collectWebStream(fullConsume.stream);
  assert.equal(fullBuf.byteLength, staged.totalBytes);
  const actualSha = crypto.createHash('sha256').update(fullBuf).digest('hex');
  assert.equal(actualSha, staged.archiveSha256);

  // Give async unlink on close a brief tick to finish
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(await readStagedArchive(staged.token), null);
});

test('readStagedArchive allows repeated non-destructive reads for Range resume until deleteStagedArchive', async () => {
  const payload = Buffer.from('0123456789ABCDEF_RESUMABLE_ARCHIVE');
  const meta = await saveStagedArchive(payload, {
    filename: 'Resumable.zip',
    format: 'zip',
    contentType: 'application/zip',
    fileCount: 2,
  });

  const firstRead = await readStagedArchive(meta.token);
  assert.ok(firstRead);
  assert.equal(firstRead.buffer.subarray(0, 10).toString('utf8'), '0123456789');

  const secondRead = await readStagedArchive(meta.token);
  assert.ok(secondRead);
  assert.equal(secondRead.buffer.subarray(10).toString('utf8'), 'ABCDEF_RESUMABLE_ARCHIVE');

  await deleteStagedArchive(meta.token);
  assert.equal(await readStagedArchive(meta.token), null);
});

