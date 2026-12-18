import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SmbThumbnailCache,
  assertValidSmbTarget,
  cleanupExpiredSmbSessions,
  createOrUpdateSmbSession,
  deleteSmbSession,
  detectLocalLanInterfaces,
  formatFriendlySmbError,
  getLanDiscoveryContext,
  getSmbSession,
  openSmbFileStream,
  readAllSmbDirectoryEntries,
  readSmbFileRangePipelined,
  readSmbShareImage,
  walkSmbDirectoryTree,
  type SmbTreeDirectoryReader,
} from './smbService.ts';

test('assertValidSmbTarget enforces SMB host and port boundaries against SSRF', () => {
  assert.deepEqual(assertValidSmbTarget('192.168.1.40', 445), {
    host: '192.168.1.40',
    port: 445,
  });
  assert.throws(() => assertValidSmbTarget('127.0.0.1', 445), /Invalid or restricted SMB host/);
  assert.throws(() => assertValidSmbTarget('169.254.169.254', 445), /Invalid or restricted SMB host/);
  assert.throws(() => assertValidSmbTarget('192.168.1.40', 22), /Unsupported SMB port/);
});

test('SMB session vault stores credentials server-side by UUID and cleans up cleanly', () => {
  const id = createOrUpdateSmbSession({
    host: '192.168.1.40',
    port: 445,
    domain: '',
    username: 'studio',
    password: 'secret-value',
    share: 'Photos',
  });

  assert.match(id, /^[0-9a-f-]{36}$/i);
  const fetched = getSmbSession(id);
  assert.ok(fetched);
  assert.equal(fetched.host, '192.168.1.40');
  assert.equal(fetched.share, 'Photos');
  assert.equal(getSmbSession('not-a-uuid'), null);

  assert.equal(deleteSmbSession(id), true);
  assert.equal(getSmbSession(id), null);
  cleanupExpiredSmbSessions();
});

test('readSmbShareImage rejects expired sessions and non-image paths strictly', async () => {
  await assert.rejects(
    () =>
      readSmbShareImage({
        sessionId: '00000000-0000-4000-8000-000000000000',
        relativePath: 'photo.jpg',
      }),
    /expired or is invalid/
  );

  const id = createOrUpdateSmbSession({
    host: '192.168.1.40',
    port: 445,
    domain: '',
    username: 'guest',
    password: '',
    share: 'Photos',
  });

  try {
    await assert.rejects(
      () =>
        readSmbShareImage({
          sessionId: id,
          relativePath: '../secret.txt',
        }),
      /traversal|Unsupported/
    );
    await assert.rejects(
      () =>
        readSmbShareImage({
          sessionId: id,
          relativePath: 'config/.env',
        }),
      /Unsupported/
    );
  } finally {
    deleteSmbSession(id);
  }
});

test('detectLocalLanInterfaces and getLanDiscoveryContext prioritize physical Wi-Fi subnets and provide presets', () => {
  const ifaces = detectLocalLanInterfaces();
  assert.ok(Array.isArray(ifaces));

  const ctx = getLanDiscoveryContext([
    {
      name: 'wlan0',
      ip: '192.168.1.25',
      netmask: '255.255.255.0',
      interfaceCidr: '192.168.1.0/24',
      cidr: '192.168.1.0/24',
      basePrefix: '192.168.1',
      kind: 'wifi',
      isPhysicalWifiOrLan: true,
    },
  ]);
  assert.equal(ctx.hasPhysicalWifiOrLan, true);
  assert.equal(ctx.wifiInterfaceCount, 1);
  assert.deepEqual(ctx.recommendedSubnets, ['192.168.1.0/24']);
  assert.ok(ctx.protocols.includes('netbios'));
  assert.ok(ctx.protocols.includes('ws-discovery'));

  assert.match(
    formatFriendlySmbError({ code: 'STATUS_LOGON_FAILURE' }),
    /Authentication failed/
  );
  assert.match(
    formatFriendlySmbError({ code: 'STATUS_BAD_NETWORK_NAME' }),
    /SMB share not found/
  );
});

test('walkSmbDirectoryTree discovers root and nested subfolder images from ./-prefixed SMB entries', async () => {
  const mockFs: Record<string, Array<{ filename: string; type: 'Directory' | 'File'; fileSize?: number }>> = {
    '': [
      { filename: './hero.jpg', type: 'File', fileSize: 1200 },
      { filename: './Vacation', type: 'Directory' },
      { filename: './EmptyDir', type: 'Directory' },
      { filename: './RestrictedDir', type: 'Directory' },
      { filename: './.DS_Store', type: 'File', fileSize: 64 },
      { filename: './._hero.jpg', type: 'File', fileSize: 4096 },
      { filename: './$RECYCLE.BIN', type: 'Directory' },
    ],
    Vacation: [
      { filename: './sunset.png', type: 'File', fileSize: 3400 },
      { filename: './Day 1', type: 'Directory' },
    ],
    'Vacation\\Day 1': [
      { filename: './macro.webp', type: 'File', fileSize: 5600 },
    ],
  };

  const mockTree: SmbTreeDirectoryReader = {
    async readDirectory(dirPath = '') {
      if (dirPath === 'EmptyDir') {
        throw Object.assign(new Error('No more files'), { header: { status: 0x80000006 } });
      }
      if (dirPath === 'RestrictedDir') {
        throw Object.assign(new Error('Access denied'), { code: 'STATUS_ACCESS_DENIED' });
      }
      return mockFs[dirPath] || [];
    },
  };

  const recursiveRes = await walkSmbDirectoryTree(mockTree, '', { recursive: true, maxImages: 50 });
  assert.equal(recursiveRes.truncated, false);
  assert.equal(recursiveRes.scannedDirs, 5);
  assert.deepEqual(
    recursiveRes.items.map((item) => ({
      relativePath: item.relativePath,
      filename: item.filename,
      subfolder: item.subfolder,
    })),
    [
      { relativePath: 'hero.jpg', filename: 'hero.jpg', subfolder: 'Root' },
      { relativePath: 'Vacation/sunset.png', filename: 'sunset.png', subfolder: 'Vacation' },
      { relativePath: 'Vacation/Day 1/macro.webp', filename: 'macro.webp', subfolder: 'Vacation/Day 1' },
    ]
  );

  const nonRecursiveRes = await walkSmbDirectoryTree(mockTree, '', {
    recursive: false,
    maxImages: 50,
  });
  assert.equal(nonRecursiveRes.scannedDirs, 1);
  assert.deepEqual(
    nonRecursiveRes.items.map((i) => i.relativePath),
    ['hero.jpg']
  );

  const subPathRes = await walkSmbDirectoryTree(mockTree, 'Vacation', {
    recursive: true,
    maxImages: 50,
  });
  assert.deepEqual(
    subPathRes.items.map((i) => i.relativePath),
    ['Vacation/sunset.png', 'Vacation/Day 1/macro.webp']
  );
});

test('walkSmbDirectoryTree uses BFS to discover ALL 8 folders, empty/restricted folders, otherFiles, and coverPaths even when maxImages is exceeded early', async () => {
  const mockFs: Record<
    string,
    Array<{ filename: string; type: 'Directory' | 'File'; fileSize?: number }>
  > = {
    '': [
      { filename: './Folder1', type: 'Directory' },
      { filename: './Folder2', type: 'Directory' },
      { filename: './Folder3', type: 'Directory' },
      { filename: './Folder4', type: 'Directory' },
      { filename: './Folder5', type: 'Directory' },
      { filename: './Folder6', type: 'Directory' },
      { filename: './Folder7_DocsOnly', type: 'Directory' },
      { filename: './Folder8_Empty', type: 'Directory' },
      { filename: './Folder9_Locked', type: 'Directory' },
    ],
    Folder1: [
      { filename: './f1_1.jpg', type: 'File', fileSize: 100 },
      { filename: './f1_2.jpg', type: 'File', fileSize: 100 },
      { filename: './f1_3.jpg', type: 'File', fileSize: 100 },
    ],
    Folder2: [
      { filename: './f2_1.jpg', type: 'File', fileSize: 100 },
      { filename: './f2_2.jpg', type: 'File', fileSize: 100 },
      { filename: './f2_3.jpg', type: 'File', fileSize: 100 },
    ],
    Folder3: [{ filename: './f3_1.jpg', type: 'File', fileSize: 200 }],
    Folder4: [
      { filename: './f4_1.jpg', type: 'File', fileSize: 200 },
      { filename: './Sub4', type: 'Directory' },
    ],
    'Folder4\\Sub4': [{ filename: './s4_1.webp', type: 'File', fileSize: 300 }],
    Folder5: [{ filename: './f5_1.png', type: 'File', fileSize: 200 }],
    Folder6: [{ filename: './f6_1.jpg', type: 'File', fileSize: 200 }],
    Folder7_DocsOnly: [{ filename: './catalog.pdf', type: 'File', fileSize: 4096 }],
    Folder8_Empty: [],
  };

  const mockTree: SmbTreeDirectoryReader = {
    async readDirectory(dirPath = '') {
      if (dirPath === 'Folder9_Locked') {
        throw Object.assign(new Error('Access denied'), { code: 'STATUS_ACCESS_DENIED' });
      }
      return mockFs[dirPath] || [];
    },
  };

  const res = await walkSmbDirectoryTree(mockTree, '', {
    recursive: true,
    maxImages: 4,
    includeOtherFiles: true,
  });

  // Every single folder (including Folder3..Folder9 & Sub4) must be returned!
  const folderPaths = res.folders.map((f) => f.path).sort();
  assert.deepEqual(folderPaths, [
    'Folder1',
    'Folder2',
    'Folder3',
    'Folder4',
    'Folder4/Sub4',
    'Folder5',
    'Folder6',
    'Folder7_DocsOnly',
    'Folder8_Empty',
    'Folder9_Locked',
  ]);
  assert.equal(res.totalFolders, 10);
  assert.equal(res.truncated, true);
  assert.equal(res.foldersTruncated, false);
  assert.equal(res.items.length, 4);

  const folder6 = res.folders.find((f) => f.path === 'Folder6');
  assert.ok(folder6);
  assert.equal(folder6.directImageCount, 1);
  assert.equal(folder6.truncated, true);
  assert.deepEqual(folder6.coverPaths, ['Folder6/f6_1.jpg']);

  const docsFolder = res.folders.find((f) => f.path === 'Folder7_DocsOnly');
  assert.ok(docsFolder);
  assert.equal(docsFolder.directImageCount, 0);
  assert.equal(docsFolder.directOtherFileCount, 1);
  assert.equal(docsFolder.directBytes, 4096);

  const lockedFolder = res.folders.find((f) => f.path === 'Folder9_Locked');
  assert.ok(lockedFolder);
  assert.equal(lockedFolder.skipped, true);

  assert.equal(res.otherFiles.length, 1);
  assert.equal(res.otherFiles[0].relativePath, 'Folder7_DocsOnly/catalog.pdf');
});

test('readAllSmbDirectoryEntries loops across multiple QueryDirectory pages, deduplicates, and always closes handle', async () => {
  let closed = false;
  let queryStep = 0;

  const pages = [
    [
      { filename: '.', type: 'Directory' as const },
      { filename: '..', type: 'Directory' as const },
      { filename: 'a.jpg', type: 'File' as const, fileSize: 10 },
      { filename: 'b.jpg', type: 'File' as const, fileSize: 20 },
    ],
    [
      // Duplicate of b.jpg should be ignored
      { filename: 'b.jpg', type: 'File' as const, fileSize: 20 },
      { filename: 'c.jpg', type: 'File' as const, fileSize: 30 },
    ],
    [{ filename: 'd.jpg', type: 'File' as const, fileSize: 40 }],
  ];

  const mockPagedTree: SmbTreeDirectoryReader = {
    async readDirectory() {
      throw new Error('Should use paginated tree.request');
    },
    async request(header) {
      const cmd = Number(header.type);
      if (cmd === 5) {
        return { body: { fileId: 'dir-handle-1' } };
      }
      if (cmd === 14) {
        if (queryStep < pages.length) {
          return { data: pages[queryStep++] };
        }
        throw Object.assign(new Error('No more files'), { header: { status: 0x80000006 } });
      }
      if (cmd === 6) {
        closed = true;
        return {};
      }
      return {};
    },
  };

  const res = await readAllSmbDirectoryEntries(mockPagedTree, 'HugeFolder');
  assert.equal(closed, true);
  assert.equal(res.truncated, false);
  assert.deepEqual(
    res.entries.map((e) => e.filename),
    ['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg']
  );

  // Verify repeated-page guard terminates cleanly and still closes handle
  closed = false;
  const loopingTree: SmbTreeDirectoryReader = {
    async readDirectory() {
      return [];
    },
    async request(header) {
      const cmd = Number(header.type);
      if (cmd === 5) return { body: { fileId: 'dir-handle-2' } };
      if (cmd === 14) return { data: [{ filename: 'same.jpg', type: 'File' as const }] };
      if (cmd === 6) {
        closed = true;
        return {};
      }
      return {};
    },
  };
  const loopRes = await readAllSmbDirectoryEntries(loopingTree, 'BuggyNas');
  assert.equal(closed, true);
  assert.deepEqual(
    loopRes.entries.map((e) => e.filename),
    ['same.jpg']
  );
});

test('SmbThumbnailCache enforces LRU eviction, byte budget, and session prefix cleanup', () => {
  const cache = new SmbThumbnailCache(10, 3);
  const mk = (len: number, tag: string) => ({
    buffer: Buffer.alloc(len),
    contentType: 'image/webp',
    etag: tag,
    byteLength: len,
  });

  cache.set('s1|a', mk(4, 'a'));
  cache.set('s1|b', mk(4, 'b'));
  // Touch s1|a so s1|b becomes LRU
  assert.equal(cache.get('s1|a')?.etag, 'a');
  // Adding 4 bytes forces byte budget eviction (12 > 10), evicting s1|b
  cache.set('s2|c', mk(4, 'c'));
  assert.equal(cache.get('s1|b'), undefined);
  assert.equal(cache.get('s1|a')?.etag, 'a');
  assert.equal(cache.get('s2|c')?.etag, 'c');
  assert.equal(cache.bytes, 8);

  // Entry larger than maxBytes is ignored
  cache.set('s2|huge', mk(20, 'huge'));
  assert.equal(cache.get('s2|huge'), undefined);

  cache.deleteBySessionPrefix('s1');
  assert.equal(cache.size, 1);
  assert.equal(cache.get('s2|c')?.etag, 'c');
});

test('readSmbFileRangePipelined preserves strict byte ordering across pipeline windows and short reads', async () => {
  const totalSize = 10_500;
  const source = Buffer.allocUnsafe(totalSize);
  for (let i = 0; i < totalSize; i++) source[i] = i % 251;

  const mockReadTree = {
    async request(_h: Record<string, unknown>, body: Record<string, unknown>) {
      const offset = Number((body.offset as Buffer).readBigUInt64LE(0));
      const requested = (body.length as Buffer).readUInt32LE(0);
      // Force short reads (~1500 bytes max) and variable async latency to verify ordering
      const actual = Math.min(requested, 1500, Math.max(0, totalSize - offset));
      await new Promise((r) => setTimeout(r, offset % 2 === 0 ? 4 : 1));
      return { body: { buffer: source.subarray(offset, offset + actual) } };
    },
  };

  const reassembled = Buffer.alloc(totalSize);
  let maxEnd = 0;
  await readSmbFileRangePipelined(mockReadTree, 'fh-1', totalSize, {
    chunkSize: 4096,
    pipelineWidth: 2,
    onChunk(chunk, offset) {
      assert.equal(offset, maxEnd, 'chunks must arrive in strict sequential order');
      chunk.copy(reassembled, offset);
      maxEnd += chunk.byteLength;
    },
  });

  assert.equal(maxEnd, totalSize);
  assert.equal(reassembled.equals(source), true);
});

test('openSmbFileStream rejects expired sessions, traversal, hidden dotfiles, and non-image inline requests', async () => {
  await assert.rejects(
    () =>
      openSmbFileStream({
        sessionId: '00000000-0000-4000-8000-000000000000',
        relativePath: 'photo.jpg',
      }),
    /expired or is invalid/
  );

  const id = createOrUpdateSmbSession({
    host: '192.168.1.40',
    port: 445,
    domain: '',
    username: 'guest',
    password: '',
    share: 'Photos',
  });

  try {
    await assert.rejects(
      () => openSmbFileStream({ sessionId: id, relativePath: '../etc/passwd' }),
      /traversal|Unsupported/
    );
    await assert.rejects(
      () => openSmbFileStream({ sessionId: id, relativePath: 'secrets/.env', allowNonImageDownload: true }),
      /Unsupported/
    );
    await assert.rejects(
      () => openSmbFileStream({ sessionId: id, relativePath: 'docs/report.pdf', allowNonImageDownload: false }),
      /Unsupported/
    );
  } finally {
    deleteSmbSession(id);
  }
});
