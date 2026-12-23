/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSmbFolderZipFilename,
  collectSmbFolderDownloadEntries,
  formatDownloadErrorMessage,
  normalizeRelativeArchivePath,
  resolveSmbMediaSharePath,
  sanitizeContentDispositionFallback,
  sanitizeDownloadFilename,
} from '@/utils/smb/smbDownloadLogic';
import type { FolderGalleryItem } from '@/utils/gallery/folderGalleryLogic';
import type { SmbRemoteFileRecord } from '@/utils/smb/smbGalleryLogic';

function makeMediaItem(relativePath: string, sizeBytes = 100): FolderGalleryItem {
  const filename = relativePath.split('/').pop() || relativePath;
  const idx = relativePath.lastIndexOf('/');
  const subfolder = idx >= 0 ? relativePath.slice(0, idx) : 'Root';
  return {
    id: `smb:${relativePath}`,
    filename,
    relativePath,
    subfolder,
    previewUrl: `/api/smb/file?path=${encodeURIComponent(relativePath)}`,
    fileSignature: `${relativePath}:${sizeBytes}`,
    width: 1000,
    height: 800,
    sizeBytes,
    lastModified: 1700000000000,
    format: 'JPG',
    starred: false,
    rotationDeg: 0,
  };
}

function makeOtherFile(relativePath: string, sizeBytes = 50): SmbRemoteFileRecord {
  const filename = relativePath.split('/').pop() || relativePath;
  const idx = relativePath.lastIndexOf('/');
  return {
    relativePath,
    filename,
    subfolder: idx >= 0 ? relativePath.slice(0, idx) : 'Root',
    ext: filename.includes('.') ? filename.split('.').pop()!.toUpperCase() : '',
    sizeBytes,
    lastModified: 1700000000000,
  };
}

test('sanitizeDownloadFilename strips control chars, quotes, and path separators', () => {
  assert.equal(sanitizeDownloadFilename('a/b\\c:d*"e?.jpg'), 'a_b_c_d_e_.jpg');
  assert.equal(sanitizeDownloadFilename('  ../secret.png  '), '_secret.png');
  assert.equal(sanitizeDownloadFilename('line1\r\nline2.jpg'), 'line1line2.jpg');
  assert.equal(sanitizeDownloadFilename(''), 'download');
});

test('sanitizeContentDispositionFallback returns strictly ASCII-safe header text', () => {
  assert.equal(sanitizeContentDispositionFallback('café "shot"\r\n.jpg'), 'caf_ _shot_.jpg');
  assert.equal(sanitizeContentDispositionFallback('semi;colon\\test.png'), 'semi_colon_test.png');
});

test('normalizeRelativeArchivePath removes traversal segments and duplicate slashes', () => {
  assert.equal(normalizeRelativeArchivePath('/2026//../Trips\\photo.jpg'), '2026/Trips/photo.jpg');
  assert.equal(normalizeRelativeArchivePath('../../etc/passwd'), 'etc/passwd');
  assert.equal(normalizeRelativeArchivePath('././'), '');
});

test('collectSmbFolderDownloadEntries scopes strictly to target folder and includes nested other files', () => {
  const items = [
    makeMediaItem('2026/Light/a.jpg', 1000),
    makeMediaItem('2026/b.png', 2000),
    makeMediaItem('2026_backup/c.jpg', 3000),
    makeMediaItem('root.jpg', 500),
  ];
  const otherFiles = [
    makeOtherFile('2026/notes.txt', 250),
    makeOtherFile('2026/Light/spec.md', 120),
    makeOtherFile('2026_backup/ignore.txt', 90),
  ];

  const entries = collectSmbFolderDownloadEntries({
    folderPath: '2026',
    items,
    otherFiles,
  });

  assert.deepEqual(
    entries.map((e) => `${e.kind}:${e.archivePath}`),
    ['media:Light/a.jpg', 'media:b.png', 'other:notes.txt', 'other:Light/spec.md']
  );

  const rootEntries = collectSmbFolderDownloadEntries({
    folderPath: '',
    items,
    otherFiles,
  });
  assert.equal(rootEntries.length, 7);
});

test('collectSmbFolderDownloadEntries deduplicates colliding archive paths', () => {
  const items = [
    makeMediaItem('Trip/photo.jpg'),
    makeMediaItem('Trip/photo.jpg'),
  ];
  const entries = collectSmbFolderDownloadEntries({ folderPath: 'Trip', items });
  assert.deepEqual(entries.map((e) => e.archivePath), ['photo.jpg', 'photo (2).jpg']);
});

test('buildSmbFolderZipFilename uses folder leaf name or share name cleanly', () => {
  assert.equal(buildSmbFolderZipFilename('2026/Light & Glass', 'Photos', 4), 'Light_Glass_4_files.zip');
  assert.equal(buildSmbFolderZipFilename('', 'Family NAS', 12), 'Family_NAS_12_files.zip');
});

test('collectSmbFolderDownloadEntries handles share-prefixed relativePaths via subfolder', () => {
  const prefixedItem: FolderGalleryItem = {
    ...makeMediaItem('Curated_Atelier/2026/Light & Glass/prism.jpg', 1200),
    subfolder: '2026/Light & Glass',
  };
  const entries = collectSmbFolderDownloadEntries({
    folderPath: '2026',
    items: [prefixedItem],
  });
  assert.equal(entries.length, 1);
  assert.equal(entries[0].archivePath, 'Light & Glass/prism.jpg');
  assert.equal(entries[0].relativePath, 'Curated_Atelier/2026/Light & Glass/prism.jpg');
});

test('resolveSmbMediaSharePath extracts exact unprefixed path from previewUrl or strips share prefix', () => {
  assert.equal(
    resolveSmbMediaSharePath({
      previewUrl: '/api/smb/file?sessionId=abc&path=Photos%2F2026%2Fshot.jpg',
      relativePath: 'Photos/Photos/2026/shot.jpg',
      share: 'Photos',
    }),
    'Photos/2026/shot.jpg'
  );
  assert.equal(
    resolveSmbMediaSharePath({
      previewUrl: '',
      relativePath: 'Curated_Atelier/2026/prism.jpg',
      share: 'curated_atelier',
    }),
    '2026/prism.jpg'
  );
  assert.equal(
    resolveSmbMediaSharePath({
      previewUrl: '',
      relativePath: '2026/prism.jpg',
      share: 'Photos',
    }),
    '2026/prism.jpg'
  );
});

test('formatDownloadErrorMessage produces clean user-facing error text', () => {
  assert.equal(
    formatDownloadErrorMessage(401, 'SMB gallery session expired.'),
    'SMB gallery session expired. (HTTP 401)'
  );
  assert.equal(
    formatDownloadErrorMessage(404, '<!DOCTYPE html><html>404</html>', 'File missing.'),
    'File was not found on the SMB share.'
  );
  assert.equal(
    formatDownloadErrorMessage(502, '', 'Download failed.'),
    'Download failed. (HTTP 502)'
  );
});

