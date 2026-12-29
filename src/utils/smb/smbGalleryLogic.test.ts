import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COMMON_WIFI_SUBNET_PRESETS,
  buildMdnsPtrQueryPacket,
  buildNetbiosNodeStatusPacket,
  buildSmb2NegotiatePacket,
  buildSmbFileDownloadUrl,
  buildSmbThumbnailUrl,
  buildVirtualSmbDeviceDescriptor,
  buildWsDiscoveryProbeXml,
  classifyNetworkInterfaceKind,
  classifySmbDirectoryEntries,
  computeSweepCidrFromIpAndMask,
  formatSmbUncPath,
  isBlockedSmbHost,
  isHiddenOrSystemSmbPath,
  isSmbDirectoryEntry,
  isValidSmbPort,
  mapSmbEntriesToGalleryItems,
  normalizeSmbDirectoryEntryName,
  normalizeSmbShareName,
  normalizeSmbSubPath,
  SMB_MAX_SAVED_PROFILES,
  MAX_SMB_RANGE_CHUNK_BYTES,
  parseHttpByteRange,
  parseLanSubnetCidr,
  parseLinuxArpTable,
  parseMdnsResponsePacket,
  parseNetbiosNodeStatusResponse,
  parseSavedSmbPreferences,
  parseSmb2DialectName,
  parseSmb2NegotiateResponse,
  parseSmbConnectionInput,
  parseWsDiscoveryProbeMatch,
  sanitizeSavedSmbProfile,
  serializeSavedSmbPreferences,
  buildSmbFolderAutoLoadKey,
  shouldAutoLoadSmbFolder,
  shouldIgnoreSmbDirectoryEntry,
  upsertRecentSmbProfile,
} from '@/utils/smb/smbGalleryLogic';

test('parseSmbConnectionInput parses smb:// URIs, Windows UNC paths, and host:port strings', () => {
  assert.deepEqual(parseSmbConnectionInput('smb://alex@192.168.1.50:445/Photos/2026/Summer'), {
    host: '192.168.1.50',
    port: 445,
    username: 'alex',
    share: 'Photos',
    path: '2026/Summer',
  });

  assert.deepEqual(parseSmbConnectionInput('\\\\Studio-NAS.local\\Editorial\\RAW'), {
    host: 'Studio-NAS.local',
    port: 445,
    share: 'Editorial',
    path: 'RAW',
  });

  assert.deepEqual(parseSmbConnectionInput('10.0.4.18:4445'), {
    host: '10.0.4.18',
    port: 4445,
    share: '',
    path: '',
  });
});

test('isBlockedSmbHost blocks loopback, link-local metadata, and malformed hosts while permitting LAN targets', () => {
  assert.equal(isBlockedSmbHost('localhost'), true);
  assert.equal(isBlockedSmbHost('127.0.0.1'), true);
  assert.equal(isBlockedSmbHost('169.254.169.254'), true);
  assert.equal(isBlockedSmbHost('metadata.google.internal'), true);
  assert.equal(isBlockedSmbHost('::1'), true);
  assert.equal(isBlockedSmbHost('192.168.1.1;rm -rf'), true);

  assert.equal(isBlockedSmbHost('192.168.1.42'), false);
  assert.equal(isBlockedSmbHost('10.12.0.5'), false);
  assert.equal(isBlockedSmbHost('172.20.10.4'), false);
  assert.equal(isBlockedSmbHost('Studio-NAS.local'), false);
});

test('isValidSmbPort only accepts safe SMB ports', () => {
  assert.equal(isValidSmbPort(445), true);
  assert.equal(isValidSmbPort(139), true);
  assert.equal(isValidSmbPort(4445), true);
  assert.equal(isValidSmbPort(22), false);
  assert.equal(isValidSmbPort(80), false);
  assert.equal(isValidSmbPort(5432), false);
});

test('parseLanSubnetCidr validates RFC1918 and CGNAT /22-/32 ranges cleanly', () => {
  assert.deepEqual(parseLanSubnetCidr('192.168.1.50/24'), {
    basePrefix: '192.168.1',
    cidr: '192.168.1.0/24',
  });
  assert.deepEqual(parseLanSubnetCidr('10.20.30.1'), {
    basePrefix: '10.20.30',
    cidr: '10.20.30.0/24',
  });
  assert.deepEqual(parseLanSubnetCidr('192.168.0.10/22'), {
    basePrefix: '192.168.0',
    cidr: '192.168.0.0/24',
  });
  assert.equal(parseLanSubnetCidr('169.254.169.0/24'), null);
  assert.equal(parseLanSubnetCidr('8.8.8.0/24'), null);
  assert.equal(parseLanSubnetCidr('192.168.0.0/16'), null);
});

test('classifyNetworkInterfaceKind and computeSweepCidrFromIpAndMask detect Wi-Fi vs virtual bridges', () => {
  assert.equal(classifyNetworkInterfaceKind('wlan0'), 'wifi');
  assert.equal(classifyNetworkInterfaceKind('wlp3s0'), 'wifi');
  assert.equal(classifyNetworkInterfaceKind('Wi-Fi'), 'wifi');
  assert.equal(classifyNetworkInterfaceKind('en0'), 'wifi');
  assert.equal(classifyNetworkInterfaceKind('eth0'), 'ethernet');
  assert.equal(classifyNetworkInterfaceKind('docker0'), 'virtual');
  assert.equal(classifyNetworkInterfaceKind('veth9a12b'), 'virtual');
  assert.equal(classifyNetworkInterfaceKind('tailscale0'), 'vpn');

  assert.deepEqual(computeSweepCidrFromIpAndMask('192.168.1.88', '255.255.255.0'), {
    interfaceCidr: '192.168.1.0/24',
    sweepCidr: '192.168.1.0/24',
    basePrefix: '192.168.1',
    prefixLength: 24,
  });
  assert.equal(computeSweepCidrFromIpAndMask('169.254.8.1', '255.255.255.255'), null);
  assert.ok(COMMON_WIFI_SUBNET_PRESETS.some((p) => p.cidr === '192.168.1.0/24'));
});

test('NetBIOS NBSTAT packet builder and response parser extract device name and workgroup', () => {
  const req = buildNetbiosNodeStatusPacket(0x1234);
  assert.equal(req.byteLength, 50);
  assert.equal(req[47], 0x21); // NBSTAT

  // Synthetic NBSTAT response: header(12) + answer name(0x00 root) + RR(10) + numNames(1) + 2*18 entries
  const rdataLen = 1 + 2 * 18;
  const resp = new Uint8Array(12 + 1 + 10 + rdataLen);
  const view = new DataView(resp.buffer);
  view.setUint16(0, 0x1234, false);
  view.setUint16(2, 0x8400, false); // Response
  view.setUint16(6, 1, false); // ANCOUNT = 1

  let off = 12;
  resp[off++] = 0x00; // Root name
  view.setUint16(off, 0x0021, false); // NBSTAT
  view.setUint16(off + 2, 0x0001, false);
  view.setUint16(off + 8, rdataLen, false);
  off += 10;

  resp[off++] = 2; // 2 NetBIOS names
  const writeNbEntry = (start: number, name: string, suffix: number, flags: number) => {
    const padded = name.padEnd(15, ' ');
    for (let i = 0; i < 15; i++) resp[start + i] = padded.charCodeAt(i);
    resp[start + 15] = suffix;
    view.setUint16(start + 16, flags, false);
  };
  writeNbEntry(off, 'STUDIO-PC', 0x20, 0x0400);
  writeNbEntry(off + 18, 'WORKGROUP', 0x00, 0x8400);

  const parsed = parseNetbiosNodeStatusResponse(resp);
  assert.ok(parsed);
  assert.equal(parsed.deviceName, 'STUDIO-PC');
  assert.equal(parsed.workgroup, 'WORKGROUP');
  assert.equal(parsed.hasFileServerService, true);
});

test('mDNS PTR query builder & response decoder extract hostname, IPv4, port, and model', () => {
  const query = buildMdnsPtrQueryPacket('_smb._tcp.local');
  assert.ok(query.byteLength > 20);

  // Build synthetic mDNS response with A record + TXT record
  // Name: nas.local (03 'nas' 05 'local' 00)
  const name = [0x03, 0x6e, 0x61, 0x73, 0x05, 0x6c, 0x6f, 0x63, 0x61, 0x6c, 0x00];
  const txtData = Array.from(new TextEncoder().encode('model=MacMini'));
  const srvTarget = name;
  const resp = new Uint8Array(
    12 +
      (name.length + 10 + 4) +
      (name.length + 10 + 6 + srvTarget.length) +
      (name.length + 10 + 1 + txtData.length)
  );
  const view = new DataView(resp.buffer);
  view.setUint16(2, 0x8400, false); // DNS response
  view.setUint16(6, 3, false); // 3 answers

  let off = 12;
  // A record
  resp.set(name, off);
  off += name.length;
  view.setUint16(off, 1, false);
  view.setUint16(off + 8, 4, false);
  off += 10;
  resp.set([192, 168, 1, 77], off);
  off += 4;

  // SRV record
  resp.set(name, off);
  off += name.length;
  view.setUint16(off, 33, false);
  view.setUint16(off + 8, 6 + srvTarget.length, false);
  off += 10;
  view.setUint16(off + 4, 445, false);
  resp.set(srvTarget, off + 6);
  off += 6 + srvTarget.length;

  // TXT record
  resp.set(name, off);
  off += name.length;
  view.setUint16(off, 16, false);
  view.setUint16(off + 8, 1 + txtData.length, false);
  off += 10;
  resp[off++] = txtData.length;
  resp.set(txtData, off);

  const decoded = parseMdnsResponsePacket(resp, '192.168.1.77');
  assert.ok(decoded);
  assert.equal(decoded.ip, '192.168.1.77');
  assert.equal(decoded.hostname, 'nas.local');
  assert.equal(decoded.port, 445);
  assert.equal(decoded.modelHint, 'MacMini');
});

test('WS-Discovery parser and Linux ARP table parser extract valid private Wi-Fi devices safely', () => {
  const probeXml = buildWsDiscoveryProbeXml('1234-5678');
  assert.match(probeXml, /wsdp:Device/);

  const match = parseWsDiscoveryProbeMatch(
    '<soap:Envelope><soap:Body><wsd:ProbeMatches><wsd:ProbeMatch><pub:Computer>WORKSTATION-01/Workgroup</pub:Computer></wsd:ProbeMatch></wsd:ProbeMatches></soap:Body></soap:Envelope>',
    '192.168.1.55'
  );
  assert.deepEqual(match, { ip: '192.168.1.55', hostname: 'WORKSTATION-01' });

  const arpSample = [
    'IP address       HW type     Flags       HW address            Mask     Device',
    '192.168.1.1      0x1         0x2         aa:bb:cc:dd:ee:01     *        wlan0',
    '192.168.1.42     0x1         0x2         aa:bb:cc:dd:ee:42     *        wlan0',
    '169.254.169.254  0x1         0x2         aa:bb:cc:dd:ee:ff     *        eth0',
    '192.168.1.99     0x1         0x0         00:00:00:00:00:00     *        wlan0',
  ].join('\n');

  const parsedArp = parseLinuxArpTable(arpSample);
  assert.equal(parsedArp.length, 2);
  assert.equal(parsedArp[1].ip, '192.168.1.42');
  assert.equal(parsedArp[1].interfaceName, 'wlan0');
  assert.equal(parsedArp[1].interfaceKind, 'wifi');
});

test('normalizeSmbSubPath and normalizeSmbShareName reject path traversal and bad segments', () => {
  assert.equal(normalizeSmbSubPath('\\2026//Studio/Selects/'), '2026/Studio/Selects');
  assert.equal(normalizeSmbSubPath('/'), '');
  assert.throws(() => normalizeSmbSubPath('../../etc/passwd'), /traversal/);
  assert.throws(() => normalizeSmbSubPath('photos/../secrets'), /traversal/);

  assert.equal(normalizeSmbShareName('/Photos/'), 'Photos');
  assert.throws(() => normalizeSmbShareName('Photos/Sub'), /top-level/);
  assert.throws(() => normalizeSmbShareName('..'), /top-level/);
});

test('SMB2 Negotiate packet builder and response parser decode dialects, security mode, and GUID', () => {
  const packet = buildSmb2NegotiatePacket();
  assert.equal(packet[4], 0xfe);
  assert.equal(packet[5], 0x53); // S
  assert.equal(packet[6], 0x4d); // M
  assert.equal(packet[7], 0x42); // B
  assert.equal(parseSmb2DialectName(0x0311), 'SMB 3.1.1');

  const resp = new Uint8Array(4 + 64 + 65);
  const view = new DataView(resp.buffer);
  resp[3] = 64 + 65;
  resp[4] = 0xfe;
  resp[5] = 0x53;
  resp[6] = 0x4d;
  resp[7] = 0x42;
  view.setUint16(4 + 4, 64, true);
  view.setUint32(4 + 8, 0, true);
  view.setUint16(4 + 12, 0x0000, true);

  const body = 4 + 64;
  view.setUint16(body + 0, 65, true);
  view.setUint16(body + 2, 0x01, true);
  view.setUint16(body + 4, 0x0311, true);
  view.setUint32(body + 32, 8 * 1024 * 1024, true);

  const parsed = parseSmb2NegotiateResponse(resp);
  assert.ok(parsed);
  assert.equal(parsed.dialect, 'SMB 3.1.1');
  assert.equal(parsed.dialectCode, 0x0311);
  assert.equal(parsed.signingEnabled, true);
  assert.equal(parsed.signingRequired, false);
  assert.equal(parsed.maxReadSize, 8 * 1024 * 1024);
});

test('mapSmbEntriesToGalleryItems creates credential-free proxy URLs and formatSmbUncPath renders UNC cleanly', () => {
  assert.equal(
    formatSmbUncPath('Studio-NAS.local', 'Photos', '2026/Atrium'),
    '\\\\Studio-NAS.local\\Photos\\2026\\Atrium'
  );

  const items = mapSmbEntriesToGalleryItems(
    [
      {
        relativePath: 'Portraits/painter.jpg',
        filename: 'painter.jpg',
        subfolder: 'Portraits',
        sizeBytes: 1_250_000,
        lastModified: 1730000000000,
        format: 'JPG',
      },
      {
        relativePath: 'notes.txt',
        filename: 'notes.txt',
        subfolder: 'Root',
        sizeBytes: 120,
        lastModified: 1730000000000,
        format: 'TXT',
      },
    ],
    {
      sessionId: '12345678-1234-4123-8123-123456789abc',
      share: 'Photos',
    }
  );

  assert.equal(items.length, 1);
  assert.equal(items[0].relativePath, 'Photos/Portraits/painter.jpg');
  assert.match(items[0].previewUrl, /^\/api\/smb\/file\?sessionId=12345678-/);
  assert.match(items[0].thumbnailUrl || '', /&thumb=1$/);
});

test('buildVirtualSmbDeviceDescriptor returns valid SMB 3.1.1 studio NAS descriptor and shares', () => {
  const device = buildVirtualSmbDeviceDescriptor();
  assert.equal(device.hostname, 'Studio-NAS.local');
  assert.equal(device.dialect, 'SMB 3.1.1');
  assert.equal(device.port, 445);
  assert.equal(device.interfaceKind, 'wifi');
  assert.deepEqual(device.suggestedShares, ['Curated_Atelier', 'Editorial_Selects']);
});

test('normalizeSmbDirectoryEntryName and classifySmbDirectoryEntries strip ./ prefixes from @miguel-cagide/smb2 while filtering real dotfiles', () => {
  assert.equal(normalizeSmbDirectoryEntryName('./Photos'), 'Photos');
  assert.equal(normalizeSmbDirectoryEntryName('./IMG_001.JPG'), 'IMG_001.JPG');
  assert.equal(normalizeSmbDirectoryEntryName('.\\.DS_Store'), '.DS_Store');
  assert.equal(normalizeSmbDirectoryEntryName('.'), '');
  assert.equal(normalizeSmbDirectoryEntryName('..'), '');
  assert.equal(normalizeSmbDirectoryEntryName('./..'), '');

  assert.equal(shouldIgnoreSmbDirectoryEntry('./Photos'), false);
  assert.equal(shouldIgnoreSmbDirectoryEntry('./IMG_001.JPG'), false);
  assert.equal(shouldIgnoreSmbDirectoryEntry('.DS_Store'), true);
  assert.equal(shouldIgnoreSmbDirectoryEntry('./._IMG_001.JPG'), true);
  assert.equal(shouldIgnoreSmbDirectoryEntry('./$RECYCLE.BIN'), true);
  assert.equal(shouldIgnoreSmbDirectoryEntry('./@eaDir'), true);
  assert.equal(shouldIgnoreSmbDirectoryEntry('./Thumbs.db'), true);

  assert.equal(isSmbDirectoryEntry({ type: 'Directory' }), true);
  assert.equal(isSmbDirectoryEntry({ type: 'File', fileAttributes: ['Directory'] }), true);
  assert.equal(isSmbDirectoryEntry({ type: 'File', fileAttributes: ['Archive'] }), false);

  const classified = classifySmbDirectoryEntries(
    [
      { filename: './SubAlbum', type: 'Directory' },
      { filename: './Vacation', type: 'File', fileAttributes: ['Directory'] },
      { filename: './.DS_Store', type: 'File' },
      { filename: './._cover.jpg', type: 'File' },
      { filename: './$RECYCLE.BIN', type: 'Directory' },
      { filename: './@eaDir', type: 'Directory' },
      { filename: './notes.txt', type: 'File', fileSize: 500 },
      { filename: './cover.JPG', type: 'File', fileSize: 204800, lastWriteTime: new Date(1730000000000) },
    ],
    '',
    50,
    1730000000000
  );

  assert.equal(classified.folderCount, 2);
  assert.equal(classified.imageCount, 1);
  assert.deepEqual(classified.childDirs, ['SubAlbum', 'Vacation']);
  assert.equal(classified.images.length, 1);
  assert.deepEqual(classified.images[0], {
    relativePath: 'cover.JPG',
    filename: 'cover.JPG',
    subfolder: 'Root',
    sizeBytes: 204800,
    lastModified: 1730000000000,
    format: 'JPG',
    mediaKind: 'image',
  });
});

test('isHiddenOrSystemSmbPath and SMB URL builders enforce safe paths and clean query params', () => {
  assert.equal(isHiddenOrSystemSmbPath('config/.env'), true);
  assert.equal(isHiddenOrSystemSmbPath('Photos/._cover.jpg'), true);
  assert.equal(isHiddenOrSystemSmbPath('Photos/.DS_Store'), true);
  assert.equal(isHiddenOrSystemSmbPath('$RECYCLE.BIN/file.dat'), true);
  assert.equal(isHiddenOrSystemSmbPath('Albums/@eaDir/thumb.jpg'), true);
  assert.equal(isHiddenOrSystemSmbPath('Photos/Thumbs.db'), true);
  assert.equal(isHiddenOrSystemSmbPath('Photos/2026/Studio Shot.JPG'), false);

  const sessionId = '12345678-1234-4123-8123-123456789abc';
  const dlUrl = buildSmbFileDownloadUrl(sessionId, 'Docs/Project Brief.pdf');
  assert.equal(
    dlUrl,
    `/api/smb/file?sessionId=${encodeURIComponent(sessionId)}&path=${encodeURIComponent('Docs/Project Brief.pdf')}&download=1`
  );
  const thumbUrl = buildSmbThumbnailUrl(sessionId, 'Albums/Set 1/cover.jpg');
  assert.equal(
    thumbUrl,
    `/api/smb/file?sessionId=${encodeURIComponent(sessionId)}&path=${encodeURIComponent('Albums/Set 1/cover.jpg')}&thumb=1`
  );
});

test('classifySmbDirectoryEntries tracks non-image files, exact byte totals, and truncation flags', () => {
  const classified = classifySmbDirectoryEntries(
    [
      { filename: './img1.jpg', type: 'File', fileSize: 1000, lastWriteTime: 1730000000000 },
      { filename: './img2.png', type: 'File', fileSize: 2000, lastWriteTime: 1730000000000 },
      { filename: './manual.pdf', type: 'File', fileSize: 5000, lastWriteTime: 1730000001000 },
      { filename: './archive.zip', type: 'File', fileSize: 9000, lastWriteTime: 1730000002000 },
      { filename: './SubFolder', type: 'Directory' },
    ],
    'Library/2026',
    1,
    1730000000000,
    1
  );

  assert.equal(classified.imageCount, 2);
  assert.equal(classified.images.length, 1);
  assert.equal(classified.truncated, true);
  assert.equal(classified.otherFileCount, 2);
  assert.equal(classified.otherFiles.length, 1);
  assert.equal(classified.otherFilesTruncated, true);
  assert.equal(classified.directImageBytes, 3000);
  assert.equal(classified.totalFileBytes, 17000);
  assert.equal(classified.folderCount, 1);
  assert.deepEqual(classified.childDirs, ['Library/2026/SubFolder']);
  assert.deepEqual(classified.otherFiles[0], {
    relativePath: 'Library/2026/archive.zip',
    filename: 'archive.zip',
    subfolder: 'Library/2026',
    sizeBytes: 9000,
    lastModified: 1730000002000,
    ext: 'ZIP',
  });
});

test('saved SMB settings helpers persist non-secret fields, drop passwords, and guard against bad values', () => {
  const sanitized = sanitizeSavedSmbProfile({
    host: 'My-NAS.local',
    port: 22, // invalid SMB port -> defaults to 445
    share: '/Photos/',
    subPath: '../../secret', // traversal -> cleared
    username: 'alex',
    password: 'super-secret-password', // must NEVER be kept
    domain: 'HOME',
    recursive: false,
  });

  assert.deepEqual(sanitized, {
    host: 'My-NAS.local',
    port: 445,
    share: 'Photos',
    subPath: '',
    username: 'alex',
    domain: 'HOME',
    recursive: false,
  });
  assert.equal('password' in (sanitized || {}), false);

  assert.equal(
    sanitizeSavedSmbProfile({ host: '127.0.0.1', port: 445, share: 'Photos' }, { requireHost: true }),
    null
  );

  // Round-trip serialization strictly strips injected password keys and preserves recency order
  const serialized = serializeSavedSmbPreferences({
    host: '192.168.1.50',
    port: 445,
    share: 'Editorial',
    subPath: '2026/Raw',
    username: 'studio',
    domain: 'WORKGROUP',
    recursive: true,
    subnetCidr: '192.168.1.44/24',
    directProbeHost: 'Studio-Box.local',
    includePort139: true,
    // Inject a password field via cast to confirm stripping
    ...({ password: 'never-store-this' } as Record<string, unknown>),
    recentProfiles: [
      {
        host: '192.168.1.50',
        port: 445,
        share: 'Editorial',
        subPath: '2026/Raw',
        username: 'studio',
        domain: 'WORKGROUP',
        recursive: true,
      },
      {
        host: '192.168.1.60',
        port: 445,
        share: 'Archive',
        subPath: '',
        username: 'guest',
        domain: '',
        recursive: false,
      },
    ],
  });

  assert.equal(serialized.includes('never-store-this'), false);
  const parsed = parseSavedSmbPreferences(serialized);
  assert.ok(parsed);
  assert.equal(parsed.host, '192.168.1.50');
  assert.equal(parsed.share, 'Editorial');
  assert.equal(parsed.subPath, '2026/Raw');
  assert.equal(parsed.subnetCidr, '192.168.1.0/24');
  assert.equal(parsed.directProbeHost, 'Studio-Box.local');
  assert.equal(parsed.includePort139, true);
  assert.deepEqual(
    parsed.recentProfiles.map((p) => p.host),
    ['192.168.1.50', '192.168.1.60']
  );

  // Corrupted JSON returns null cleanly
  assert.equal(parseSavedSmbPreferences('{bad json'), null);
  assert.equal(parseSavedSmbPreferences(null), null);

  // Deduplication promotes existing entry to index 0 and caps at SMB_MAX_SAVED_PROFILES
  let recents: ReturnType<typeof upsertRecentSmbProfile> = [];
  for (let i = 1; i <= SMB_MAX_SAVED_PROFILES + 2; i++) {
    recents = upsertRecentSmbProfile(recents, {
      host: `192.168.1.${10 + i}`,
      port: 445,
      share: `Share${i}`,
      subPath: '',
      username: 'user',
      domain: '',
      recursive: true,
    });
  }
  assert.equal(recents.length, SMB_MAX_SAVED_PROFILES);
  assert.equal(recents[0].host, `192.168.1.${10 + SMB_MAX_SAVED_PROFILES + 2}`);

  recents = upsertRecentSmbProfile(recents, {
    host: `192.168.1.${10 + 4}`,
    port: 445,
    share: 'share4',
    subPath: '',
    username: 'USER',
    domain: '',
    recursive: true,
  });
  assert.equal(recents.length, SMB_MAX_SAVED_PROFILES);
  assert.equal(recents[0].host, '192.168.1.14');
});

test('classifySmbDirectoryEntries and mapSmbEntriesToGalleryItems support video/audio while keeping non-media separate', () => {
  const classified = classifySmbDirectoryEntries(
    [
      { filename: './photo.jpg', type: 'File', fileSize: 1000, lastWriteTime: 1730000000000 },
      { filename: './clip.mp4', type: 'File', fileSize: 25000, lastWriteTime: 1730000001000 },
      { filename: './movie.webm', type: 'File', fileSize: 30000, lastWriteTime: 1730000002000 },
      { filename: './song.mp3', type: 'File', fileSize: 8000, lastWriteTime: 1730000003000 },
      { filename: './manual.pdf', type: 'File', fileSize: 4000, lastWriteTime: 1730000004000 },
      { filename: './bundle.zip', type: 'File', fileSize: 9000, lastWriteTime: 1730000005000 },
    ],
    'Media',
    50,
    1730000000000
  );

  assert.equal(classified.imageCount, 4);
  assert.equal(classified.otherFileCount, 2);
  assert.deepEqual(
    classified.otherFiles.map((f) => f.filename),
    ['bundle.zip', 'manual.pdf']
  );
  assert.deepEqual(
    classified.images.map((i) => ({ name: i.filename, kind: i.mediaKind, format: i.format })),
    [
      { name: 'clip.mp4', kind: 'video', format: 'MP4' },
      { name: 'movie.webm', kind: 'video', format: 'WEBM' },
      { name: 'photo.jpg', kind: 'image', format: 'JPG' },
      { name: 'song.mp3', kind: 'audio', format: 'MP3' },
    ]
  );

  const items = mapSmbEntriesToGalleryItems(classified.images, {
    sessionId: '12345678-1234-4123-8123-123456789abc',
    share: 'MediaShare',
  });
  const byName = new Map(items.map((item) => [item.filename, item]));
  assert.equal(byName.get('photo.jpg')?.mediaKind, 'image');
  assert.match(byName.get('photo.jpg')?.thumbnailUrl || '', /&thumb=1$/);
  assert.equal(byName.get('clip.mp4')?.mediaKind, 'video');
  assert.equal(byName.get('clip.mp4')?.thumbnailUrl, undefined);
  assert.equal(byName.get('movie.webm')?.thumbnailUrl, undefined);
  assert.equal(byName.get('song.mp3')?.mediaKind, 'audio');
  assert.equal(byName.get('song.mp3')?.thumbnailUrl, undefined);
});

test('parseHttpByteRange validates exact, open-ended, suffix, and invalid Range headers', () => {
  const fileSize = 50 * 1024 * 1024; // 50 MB

  assert.deepEqual(parseHttpByteRange(null, fileSize), { kind: 'none' });
  assert.deepEqual(parseHttpByteRange('   ', fileSize), { kind: 'none' });

  // Exact span
  assert.deepEqual(parseHttpByteRange('bytes=0-1023', fileSize), {
    kind: 'range',
    start: 0,
    end: 1023,
    contentLength: 1024,
  });

  // Open-ended range capped at MAX_SMB_RANGE_CHUNK_BYTES (16 MB)
  assert.deepEqual(parseHttpByteRange('bytes=0-', fileSize), {
    kind: 'range',
    start: 0,
    end: MAX_SMB_RANGE_CHUNK_BYTES - 1,
    contentLength: MAX_SMB_RANGE_CHUNK_BYTES,
  });

  // End clamped to EOF
  assert.deepEqual(parseHttpByteRange(`bytes=${fileSize - 10}-999999999`, fileSize), {
    kind: 'range',
    start: fileSize - 10,
    end: fileSize - 1,
    contentLength: 10,
  });

  // Suffix range
  assert.deepEqual(parseHttpByteRange('bytes=-512', fileSize), {
    kind: 'range',
    start: fileSize - 512,
    end: fileSize - 1,
    contentLength: 512,
  });

  // Invalid / multi-range / out-of-bounds / zero-byte file
  assert.deepEqual(parseHttpByteRange('bytes=0-10, 20-30', fileSize), { kind: 'invalid' });
  assert.deepEqual(parseHttpByteRange('bytes=-', fileSize), { kind: 'invalid' });
  assert.deepEqual(parseHttpByteRange('items=0-10', fileSize), { kind: 'invalid' });
  assert.deepEqual(parseHttpByteRange('bytes=100-50', fileSize), { kind: 'invalid' });
  assert.deepEqual(parseHttpByteRange(`bytes=${fileSize}-`, fileSize), { kind: 'invalid' });
  assert.deepEqual(parseHttpByteRange('bytes=-0', fileSize), { kind: 'invalid' });
  assert.deepEqual(parseHttpByteRange('bytes=0-10', 0), { kind: 'invalid' });
});

test('shouldAutoLoadSmbFolder triggers once per truncated folder per session and skips ineligible states', () => {
  const attempted = new Set<string>();
  const key = buildSmbFolderAutoLoadKey('sess-1', '\\Photos\\2026\\');
  assert.equal(key, 'sess-1::Photos/2026');

  // Truncated live folder -> auto-loads
  assert.equal(
    shouldAutoLoadSmbFolder({
      sessionId: 'sess-1',
      isVirtualDemo: false,
      browseMode: 'folders',
      folderPath: 'Photos/2026',
      folderTruncated: true,
      folderSkipped: false,
      isLoadingFolder: false,
      attemptedKeys: attempted,
    }),
    true
  );

  // Already attempted -> does not loop
  attempted.add(key);
  assert.equal(
    shouldAutoLoadSmbFolder({
      sessionId: 'sess-1',
      isVirtualDemo: false,
      browseMode: 'folders',
      folderPath: 'Photos/2026',
      folderTruncated: true,
      folderSkipped: false,
      isLoadingFolder: false,
      attemptedKeys: attempted,
    }),
    false
  );

  // New session -> eligible again
  assert.equal(
    shouldAutoLoadSmbFolder({
      sessionId: 'sess-2',
      isVirtualDemo: false,
      browseMode: 'folders',
      folderPath: 'Photos/2026',
      folderTruncated: true,
      folderSkipped: false,
      isLoadingFolder: false,
      attemptedKeys: attempted,
    }),
    true
  );

  // Skipped / non-truncated / demo / flat mode / busy / disconnected -> false
  for (const overrides of [
    { sessionId: '' },
    { isVirtualDemo: true },
    { browseMode: 'flat' as const },
    { folderTruncated: false },
    { folderSkipped: true },
    { isLoadingFolder: true },
  ]) {
    assert.equal(
      shouldAutoLoadSmbFolder({
        sessionId: 'sess-3',
        isVirtualDemo: false,
        browseMode: 'folders',
        folderPath: 'Albums',
        folderTruncated: true,
        folderSkipped: false,
        isLoadingFolder: false,
        attemptedKeys: attempted,
        ...overrides,
      }),
      false
    );
  }
});
