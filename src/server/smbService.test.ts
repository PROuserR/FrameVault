import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertValidSmbTarget,
  cleanupExpiredSmbSessions,
  createOrUpdateSmbSession,
  deleteSmbSession,
  detectLocalLanInterfaces,
  formatFriendlySmbError,
  getLanDiscoveryContext,
  getSmbSession,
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

