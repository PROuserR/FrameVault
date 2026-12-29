/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pure TypeScript SMB2 protocol helpers, UNC/URI parsing, SSRF/path-traversal guards,
 * virtual NAS demo fixtures, and Online Gallery item mappers.
 * Zero Node-only or DOM dependencies so all functions run deterministically under `tsx --test`.
 */

import {
  buildFolderFileSignature,
  extractMediaFormat,
  extractSubfolderPath,
  getGalleryMediaKind,
  isSupportedGalleryMediaFile,
  type FolderGalleryItem,
  type GalleryMediaKind,
} from '@/utils/gallery/folderGalleryLogic';

export type LanInterfaceKind = 'wifi' | 'ethernet' | 'vpn' | 'virtual' | 'other';

export type SmbDiscoverySource =
  | 'tcp-445'
  | 'tcp-139'
  | 'mdns'
  | 'netbios'
  | 'ws-discovery'
  | 'arp'
  | 'manual'
  | 'virtual-demo';

export interface SmbDiscoveredDevice {
  id: string;
  ip: string;
  hostname: string;
  netbiosName?: string;
  netbiosWorkgroup?: string;
  modelHint?: string;
  interfaceName?: string;
  interfaceKind?: LanInterfaceKind;
  port: number;
  dialect: string;
  dialectCode: number;
  serverGuid?: string;
  signingEnabled: boolean;
  signingRequired: boolean;
  latencyMs: number;
  discoverySource: SmbDiscoverySource;
  discoveryMethods?: SmbDiscoverySource[];
  suggestedShares: string[];
}

export interface WifiSubnetPreset {
  cidr: string;
  label: string;
}

export const COMMON_WIFI_SUBNET_PRESETS: readonly WifiSubnetPreset[] = [
  { cidr: '192.168.1.0/24', label: '192.168.1.x · Home Wi-Fi' },
  { cidr: '192.168.0.0/24', label: '192.168.0.x · Standard Router' },
  { cidr: '192.168.50.0/24', label: '192.168.50.x · ASUS Wi-Fi' },
  { cidr: '10.0.0.0/24', label: '10.0.0.x · Apple / Xfinity' },
  { cidr: '192.168.68.0/24', label: '192.168.68.x · Mesh Wi-Fi' },
  { cidr: '172.20.10.0/24', label: '172.20.10.x · Phone Hotspot' },
] as const;

export interface SmbShareProbeResult {
  share: string;
  accessible: boolean;
  sampleImageCount: number;
  sampleFolderCount: number;
  error?: string;
}

export interface SmbRemoteImageRecord {
  relativePath: string;
  filename: string;
  subfolder: string;
  sizeBytes: number;
  lastModified: number;
  format: string;
  mediaKind?: GalleryMediaKind;
  width?: number;
  height?: number;
}

export interface SmbRemoteFileRecord {
  relativePath: string;
  filename: string;
  subfolder: string;
  sizeBytes: number;
  lastModified: number;
  ext: string;
}

export interface SmbRemoteFolderRecord {
  path: string;
  name: string;
  parentPath: string;
  directImageCount: number;
  directOtherFileCount: number;
  directSubfolderCount: number;
  directBytes: number;
  skipped?: boolean;
  truncated?: boolean;
  error?: string;
  coverPaths?: string[];
}

export const DEFAULT_SMB_MAX_IMAGES = 10_000;
export const HARD_CAP_SMB_MAX_IMAGES = 50_000;
export const DEFAULT_SMB_MAX_DIRS = 2_000;
export const HARD_CAP_SMB_MAX_DIRS = 10_000;
export const DEFAULT_SMB_MAX_OTHER_FILES = 5_000;
export const HARD_CAP_SMB_MAX_OTHER_FILES = 25_000;

export interface ParsedSmbInput {
  host: string;
  port: number;
  share: string;
  path: string;
  username?: string;
}

export interface Smb2NegotiateInfo {
  dialectCode: number;
  dialect: string;
  securityMode: number;
  signingEnabled: boolean;
  signingRequired: boolean;
  serverGuid: string;
  maxReadSize: number;
}

export const ALLOWED_SMB_PORTS = new Set<number>([139, 445, 1445, 4445]);

export const DEFAULT_COMMON_SMB_SHARES = [
  'Photos',
  'Pictures',
  'Images',
  'Media',
  'Camera',
  'Studio',
  'Public',
  'Shared',
  'Share',
  'Users',
  'home',
] as const;

export function isValidSmbPort(port: number): boolean {
  return Number.isInteger(port) && ALLOWED_SMB_PORTS.has(port);
}

/**
 * Validates SMB target hosts: blocks loopback (`127.x`, `localhost`, `::1`), unspecified (`0.0.0.0`, `::`),
 * link-local / cloud metadata IPs (`169.254.0.0/16`, `metadata.google.internal`), and shell characters,
 * while permitting private LAN IPs (`10.x`, `172.16-31.x`, `192.168.x`), CGNAT (`100.64-127.x`),
 * `.local` mDNS hostnames, and clean LAN hostnames.
 */
export function isBlockedSmbHost(rawHost: string): boolean {
  const host = (rawHost || '').trim().replace(/^\[|\]$/g, '').toLowerCase();
  if (!host || host.length > 253) return true;
  if (/[\s/\\?#@'"`;|&$<>()!]/.test(host)) return true;

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === 'metadata' ||
    host === 'metadata.google.internal' ||
    host === '0.0.0.0' ||
    host === '::' ||
    host === '::1'
  ) {
    return true;
  }

  // IPv6 link-local (fe80::/10) & loopback
  if (host.includes(':')) {
    if (host.startsWith('fe80:') || host.startsWith('::ffff:127.') || host.startsWith('::ffff:169.254.')) {
      return true;
    }
    return !/^[0-9a-f:]+$/.test(host);
  }

  // Dotted IPv4 check
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    const octets = host.split('.').map((n) => Number(n));
    if (octets.some((o) => !Number.isInteger(o) || o < 0 || o > 255)) return true;
    const [a, b] = octets;
    if (a === 127 || a === 0) return true; // Loopback / unspecified
    if (a === 169 && b === 254) return true; // Cloud metadata & link-local
    if (a >= 224) return true; // Multicast / reserved
    return false;
  }

  // Reject purely numeric hosts (e.g. decimal IP tricks like 2130706433)
  if (/^\d+$/.test(host)) return true;

  // RFC hostname validation (supports mDNS `Studio-NAS.local` or NetBIOS single labels)
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/.test(host)) {
    return true;
  }

  return false;
}

/** Classifies an OS network adapter name into Wi-Fi, Ethernet, VPN, or virtual bridge. */
export function classifyNetworkInterfaceKind(rawName: string): LanInterfaceKind {
  const name = (rawName || '').trim().toLowerCase();
  if (!name) return 'other';

  if (
    /^(docker|veth|br-|virbr|vboxnet|vmnet|vethernet|wsl|cni|flannel|podman|kube|hyperv|bridge)/i.test(
      name
    )
  ) {
    return 'virtual';
  }
  if (/^(tun|tap|utun|wg|tailscale|zerotier|ppp|nordlynx|proton|mullvad)/i.test(name)) {
    return 'vpn';
  }
  if (
    /^(wl|wlan|wlp|wlx|wifi|wi-fi|ath|ra\d|airport|en0$)/i.test(name) ||
    name.includes('wi-fi') ||
    name.includes('wifi') ||
    name.includes('wireless') ||
    name.includes('wlan')
  ) {
    return 'wifi';
  }
  if (/^(eth|enp|eno|ens|enx|en\d|em\d|ethernet|lan)/i.test(name)) {
    return 'ethernet';
  }
  return 'other';
}

export function isPrivateLanIpv4(octets: number[]): boolean {
  if (octets.length !== 4 || octets.some((o) => !Number.isInteger(o) || o < 0 || o > 255)) {
    return false;
  }
  const [a, b] = octets;
  if (a === 127 || a === 0 || (a === 169 && b === 254) || a >= 224) return false;
  return (
    a === 10 ||
    (a === 192 && b === 168) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

/** Converts dotted IPv4 + optional netmask into interface CIDR and a safe `/24` LAN sweep block. */
export function computeSweepCidrFromIpAndMask(
  ip: string,
  netmask?: string
): { interfaceCidr: string; sweepCidr: string; basePrefix: string; prefixLength: number } | null {
  const parts = (ip || '').trim().split('.').map((n) => Number(n));
  if (!isPrivateLanIpv4(parts)) return null;

  let prefixLength = 24;
  if (netmask) {
    const maskParts = netmask.trim().split('.').map((n) => Number(n));
    if (maskParts.length === 4 && maskParts.every((o) => Number.isInteger(o) && o >= 0 && o <= 255)) {
      const bits = maskParts
        .map((o) => o.toString(2).padStart(8, '0'))
        .join('');
      if (/^1*0*$/.test(bits)) {
        prefixLength = bits.indexOf('0') === -1 ? 32 : bits.indexOf('0');
      }
    }
  }

  const basePrefix = `${parts[0]}.${parts[1]}.${parts[2]}`;
  const ipNum = ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
  const maskNum = prefixLength === 0 ? 0 : (0xffffffff << (32 - prefixLength)) >>> 0;
  const netNum = (ipNum & maskNum) >>> 0;
  const netIp = `${(netNum >>> 24) & 0xff}.${(netNum >>> 16) & 0xff}.${(netNum >>> 8) & 0xff}.${netNum & 0xff}`;

  return {
    interfaceCidr: `${netIp}/${prefixLength}`,
    sweepCidr: `${basePrefix}.0/24`,
    basePrefix,
    prefixLength,
  };
}

/** Validates an optional IPv4 LAN CIDR (`/22`–`/32` or bare LAN IP, swept safely over its `/24` host block). */
export function parseLanSubnetCidr(rawCidr: string): { basePrefix: string; cidr: string } | null {
  const trimmed = (rawCidr || '').trim();
  const match = trimmed.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:\/(\d{1,2}))?$/);
  if (!match) return null;

  const octets = [Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4])];
  if (!isPrivateLanIpv4(octets)) return null;

  const prefixLen = match[5] ? Number(match[5]) : 24;
  if (!Number.isInteger(prefixLen) || prefixLen < 22 || prefixLen > 32) return null;

  const [a, b, c] = octets;
  return {
    basePrefix: `${a}.${b}.${c}`,
    cidr: `${a}.${b}.${c}.0/24`,
  };
}

/**
 * Normalizes SMB relative subpaths and rejects traversal (`..`) or null bytes.
 */
export function normalizeSmbSubPath(rawPath: string): string {
  const cleaned = (rawPath || '').replace(/\0/g, '').trim().replace(/\\/g, '/');
  if (!cleaned || cleaned === '/') return '';

  const segments = cleaned.split('/').filter(Boolean);
  for (const seg of segments) {
    if (seg === '.' || seg === '..') {
      throw new Error('Invalid SMB path: directory traversal segments are not allowed.');
    }
    if (/[\0<>:"|?*]/.test(seg)) {
      throw new Error(`Invalid SMB path segment: ${seg}`);
    }
  }
  return segments.join('/');
}

/** Validates an SMB share name (e.g. `Photos`, `Client_Selects`). */
export function normalizeSmbShareName(rawShare: string): string {
  const share = (rawShare || '').replace(/\0/g, '').trim().replace(/^[\\/]+|[\\/]+$/g, '');
  if (!share) return '';
  if (share.includes('/') || share.includes('\\') || share === '..' || share === '.') {
    throw new Error('Share name must be a single top-level SMB share identifier.');
  }
  if (/[\0<>:"|?*]/.test(share)) {
    throw new Error(`Invalid SMB share name: ${share}`);
  }
  return share;
}

/** Lowercase set of OS/NAS metadata files and directories excluded from SMB photo galleries. */
export const DEFAULT_IGNORED_SMB_ENTRY_NAMES = new Set<string>([
  '.',
  '..',
  '@eadir',
  '$recycle.bin',
  'system volume information',
  '#recycle',
  '.trashes',
  '.temporaryitems',
  '.spotlight-v100',
  '.trash-1000',
  '.@__thumb',
  'thumbs.db',
  'desktop.ini',
  'node_modules',
  '.git',
]);

export interface RawSmbDirectoryEntry {
  filename?: string;
  type?: string;
  fileAttributes?: string[];
  // eslint-disable-next-line @typescript-eslint/no-wrapper-object-types
  fileSize?: bigint | number | BigInt;
  lastWriteTime?: Date | number;
}

/**
 * Strips leading `./`, `.\`, or `/` prefixes injected by `@miguel-cagide/smb2`'s
 * `QueryDirectory` parser (`util.toUnixFilePath`) so real folders and files are not
 * mistaken for hidden dotfiles while preserving genuine dot-prefixed names like `.DS_Store`.
 */
export function normalizeSmbDirectoryEntryName(rawFilename: string): string {
  let name = (rawFilename || '').replace(/\0/g, '').replace(/\\/g, '/');
  while (name.startsWith('./') || name.startsWith('/')) {
    if (name.startsWith('./')) {
      name = name.slice(2);
    } else {
      name = name.slice(1);
    }
  }
  name = name.replace(/\/+$/, '');
  if (!name || name === '.' || name === '..' || name.startsWith('../')) {
    return '';
  }
  return name;
}

/**
 * Returns true if a normalized SMB directory entry is `.`/`..`, a genuine hidden dotfile
 * (`.DS_Store`, `._resourcefork.jpg`), or known OS/NAS system metadata (`$RECYCLE.BIN`, `@eaDir`).
 */
export function shouldIgnoreSmbDirectoryEntry(rawOrCleanName: string): boolean {
  const cleanName = normalizeSmbDirectoryEntryName(rawOrCleanName);
  if (!cleanName) return true;
  if (cleanName.startsWith('.')) return true;
  return DEFAULT_IGNORED_SMB_ENTRY_NAMES.has(cleanName.toLowerCase());
}

/** Determines whether an SMB `QueryDirectory` entry represents a directory. */
export function isSmbDirectoryEntry(entry: Pick<RawSmbDirectoryEntry, 'type' | 'fileAttributes'>): boolean {
  if (entry.type === 'Directory') return true;
  return Array.isArray(entry.fileAttributes) && entry.fileAttributes.includes('Directory');
}

/** Returns true if any segment of a normalized relative SMB path is hidden (`.env`, `.git`) or system metadata. */
export function isHiddenOrSystemSmbPath(relativePath: string): boolean {
  const cleaned = (relativePath || '').replace(/\0/g, '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!cleaned) return true;
  const segments = cleaned.split('/').filter(Boolean);
  for (const seg of segments) {
    if (seg === '.' || seg === '..' || seg.startsWith('.')) return true;
    if (DEFAULT_IGNORED_SMB_ENTRY_NAMES.has(seg.toLowerCase())) return true;
  }
  return false;
}

export interface ClassifiedSmbDirectoryResult {
  images: SmbRemoteImageRecord[];
  otherFiles: SmbRemoteFileRecord[];
  childDirs: string[];
  folderCount: number;
  imageCount: number;
  otherFileCount: number;
  directImageBytes: number;
  totalFileBytes: number;
  truncated: boolean;
  otherFilesTruncated: boolean;
}

/**
 * Classifies raw SMB `QueryDirectory` entries for a single directory cleanly, stripping `./`
 * prefixes, ignoring dotfiles/NAS metadata, sorting naturally, and collecting image files,
 * non-image regular files, exact counts/bytes, and child folders.
 */
export function classifySmbDirectoryEntries(
  entries: RawSmbDirectoryEntry[],
  currentRelPath = '',
  maxRemaining = Number.POSITIVE_INFINITY,
  nowMs = Date.now(),
  maxRemainingOtherFiles = Number.POSITIVE_INFINITY
): ClassifiedSmbDirectoryResult {
  const normalizedEntries: Array<{ cleanName: string; entry: RawSmbDirectoryEntry }> = [];
  for (const entry of entries || []) {
    if (!entry?.filename) continue;
    const cleanName = normalizeSmbDirectoryEntryName(entry.filename);
    if (shouldIgnoreSmbDirectoryEntry(cleanName)) continue;
    normalizedEntries.push({ cleanName, entry });
  }

  normalizedEntries.sort((a, b) =>
    a.cleanName.localeCompare(b.cleanName, undefined, { numeric: true, sensitivity: 'base' })
  );

  const images: SmbRemoteImageRecord[] = [];
  const otherFiles: SmbRemoteFileRecord[] = [];
  const childDirs: string[] = [];
  let folderCount = 0;
  let imageCount = 0;
  let otherFileCount = 0;
  let directImageBytes = 0;
  let totalFileBytes = 0;
  let truncated = false;
  let otherFilesTruncated = false;

  const cleanRelBase = (currentRelPath || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');

  for (const { cleanName, entry } of normalizedEntries) {
    const relEntryPath = cleanRelBase ? `${cleanRelBase}/${cleanName}` : cleanName;

    if (isSmbDirectoryEntry(entry)) {
      folderCount++;
      childDirs.push(relEntryPath);
      continue;
    }

    const sizeBytes = Math.max(0, Number(entry.fileSize || 0));
    totalFileBytes += sizeBytes;
    const slashIdx = relEntryPath.lastIndexOf('/');
    const subfolder = slashIdx > 0 ? relEntryPath.slice(0, slashIdx) : 'Root';
    const rawTime = entry.lastWriteTime;
    const lastModified =
      rawTime instanceof Date
        ? rawTime.getTime()
        : typeof rawTime === 'number' && Number.isFinite(rawTime)
          ? rawTime
          : nowMs;

    if (!isSupportedGalleryMediaFile({ name: cleanName })) {
      otherFileCount++;
      if (otherFiles.length >= maxRemainingOtherFiles) {
        otherFilesTruncated = true;
        continue;
      }
      const dotIdx = cleanName.lastIndexOf('.');
      const ext =
        dotIdx > 0 && dotIdx < cleanName.length - 1
          ? cleanName.slice(dotIdx + 1).toUpperCase().slice(0, 8)
          : 'FILE';
      otherFiles.push({
        relativePath: relEntryPath,
        filename: cleanName,
        subfolder,
        sizeBytes,
        lastModified,
        ext,
      });
      continue;
    }

    const mediaKind = getGalleryMediaKind({ name: cleanName });
    imageCount++;
    directImageBytes += sizeBytes;

    if (images.length >= maxRemaining) {
      truncated = true;
      continue;
    }

    images.push({
      relativePath: relEntryPath,
      filename: cleanName,
      subfolder,
      sizeBytes,
      lastModified,
      format: extractMediaFormat(cleanName),
      mediaKind,
    });
  }

  return {
    images,
    otherFiles,
    childDirs,
    folderCount,
    imageCount,
    otherFileCount,
    directImageBytes,
    totalFileBytes,
    truncated,
    otherFilesTruncated,
  };
}

/**
 * Parses SMB URIs (`smb://user@nas.local:445/Photos/Sub`), UNC paths (`\\192.168.1.40\Photos\Sub`),
 * `//nas/share`, or bare `host[:port]` inputs.
 */
export function parseSmbConnectionInput(rawInput: string): ParsedSmbInput {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) {
    return { host: '', port: 445, share: '', path: '' };
  }

  let working = trimmed;
  let username: string | undefined;

  if (/^smb:\/\//i.test(working)) {
    working = working.slice(6);
  } else if (working.startsWith('\\\\') || working.startsWith('//')) {
    working = working.slice(2);
  }

  working = working.replace(/\\/g, '/').replace(/^\/+/, '');

  const slashIdx = working.indexOf('/');
  const authority = slashIdx === -1 ? working : working.slice(0, slashIdx);
  const remainder = slashIdx === -1 ? '' : working.slice(slashIdx + 1);

  let hostPort = authority;
  const atIdx = authority.lastIndexOf('@');
  if (atIdx !== -1) {
    const rawUser = authority.slice(0, atIdx).trim();
    username = rawUser || undefined;
    hostPort = authority.slice(atIdx + 1);
  }

  let host = hostPort;
  let port = 445;

  // Handle IPv6 `[host]:port` or `host:port`
  const bracketMatch = hostPort.match(/^\[([^\]]+)\](?::(\d+))?$/);
  if (bracketMatch) {
    host = bracketMatch[1];
    if (bracketMatch[2]) {
      const parsedPort = Number(bracketMatch[2]);
      if (Number.isInteger(parsedPort)) port = parsedPort;
    }
  } else {
    const colonParts = hostPort.split(':');
    if (colonParts.length === 2 && /^\d+$/.test(colonParts[1])) {
      host = colonParts[0];
      const parsedPort = Number(colonParts[1]);
      if (Number.isInteger(parsedPort)) port = parsedPort;
    }
  }

  const relParts = remainder.split('/').filter(Boolean);
  const share = relParts.length > 0 ? relParts[0] : '';
  const path = relParts.length > 1 ? relParts.slice(1).join('/') : '';

  return {
    host: host.trim(),
    port,
    share: share.trim(),
    path: path.trim(),
    ...(username ? { username } : {}),
  };
}

export function formatSmbUncPath(host: string, share: string, subPath = ''): string {
  const cleanHost = (host || '').trim();
  const cleanShare = (share || '').trim().replace(/^[\\/]+|[\\/]+$/g, '');
  const cleanSub = (subPath || '').trim().replace(/^[\\/]+|[\\/]+$/g, '').replace(/\//g, '\\');
  if (!cleanHost) return '';
  if (!cleanShare) return `\\\\${cleanHost}`;
  return cleanSub ? `\\\\${cleanHost}\\${cleanShare}\\${cleanSub}` : `\\\\${cleanHost}\\${cleanShare}`;
}

export function parseSmb2DialectName(dialectCode: number): string {
  switch (dialectCode) {
    case 0x0202:
      return 'SMB 2.0.2';
    case 0x0210:
      return 'SMB 2.1';
    case 0x0300:
      return 'SMB 3.0';
    case 0x0302:
      return 'SMB 3.0.2';
    case 0x0311:
      return 'SMB 3.1.1';
    case 0x02ff:
      return 'SMB 2.x';
    default:
      return `SMB (0x${dialectCode.toString(16).padStart(4, '0')})`;
  }
}

/**
 * Builds an authentic NetBIOS-framed SMB2 NEGOTIATE request packet (dialects 2.0.2 -> 3.1.1)
 * for probing live LAN SMB hosts on TCP port 445.
 */
export function buildSmb2NegotiatePacket(): Uint8Array {
  const dialects = [0x0202, 0x0210, 0x0300, 0x0302, 0x0311];
  const headerLen = 64;
  const negBodyFixed = 36;
  const smbLen = headerLen + negBodyFixed + dialects.length * 2;
  const buf = new Uint8Array(4 + smbLen);
  const view = new DataView(buf.buffer);

  // 4-byte NetBIOS Direct TCP transport length prefix (big-endian 24-bit length)
  view.setUint8(0, 0x00);
  view.setUint8(1, (smbLen >> 16) & 0xff);
  view.setUint8(2, (smbLen >> 8) & 0xff);
  view.setUint8(3, smbLen & 0xff);

  const h = 4;
  // ProtocolId: 0xFE 'S' 'M' 'B'
  buf[h + 0] = 0xfe;
  buf[h + 1] = 0x53;
  buf[h + 2] = 0x4d;
  buf[h + 3] = 0x42;
  // StructureSize = 64
  view.setUint16(h + 4, 64, true);
  // CreditCharge = 1, CreditRequest = 1
  view.setUint16(h + 6, 1, true);
  view.setUint16(h + 14, 1, true);
  // Command = 0x0000 (SMB2 NEGOTIATE) -> already 0

  // SMB2 NEGOTIATE Request Body at h + 64
  const b = h + headerLen;
  // StructureSize = 36
  view.setUint16(b + 0, 36, true);
  // DialectCount = 5
  view.setUint16(b + 2, dialects.length, true);
  // SecurityMode = 1 (Signing enabled)
  view.setUint16(b + 4, 0x01, true);
  // Capabilities = 0 (offset b+8)
  // ClientGuid = deterministic discovery probe GUID (16 bytes at b+12)
  buf.set(
    [0x46, 0x52, 0x41, 0x4d, 0x45, 0x56, 0x41, 0x55, 0x4c, 0x54, 0x53, 0x4d, 0x42, 0x32, 0x00, 0x01],
    b + 12
  );
  // Dialects list at b + 36
  dialects.forEach((d, idx) => {
    view.setUint16(b + 36 + idx * 2, d, true);
  });

  return buf;
}

/**
 * Parses an incoming NetBIOS-framed SMB2 NEGOTIATE Response buffer from port 445.
 * Returns null if the buffer is not a valid SMB2/SMB3 negotiate response.
 */
export function parseSmb2NegotiateResponse(raw: Uint8Array): Smb2NegotiateInfo | null {
  if (!raw || raw.byteLength < 4 + 64 + 64) return null;

  // Locate SMB2 magic (0xFE 'S' 'M' 'B') at offset 4 (with NetBIOS header) or offset 0
  let headerOffset = -1;
  if (raw[4] === 0xfe && raw[5] === 0x53 && raw[6] === 0x4d && raw[7] === 0x42) {
    headerOffset = 4;
  } else if (raw[0] === 0xfe && raw[1] === 0x53 && raw[2] === 0x4d && raw[3] === 0x42) {
    headerOffset = 0;
  }
  if (headerOffset === -1 || raw.byteLength < headerOffset + 64 + 64) return null;

  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const command = view.getUint16(headerOffset + 12, true);
  const status = view.getUint32(headerOffset + 8, true);
  if (command !== 0x0000 || status !== 0) return null;

  const bodyOffset = headerOffset + 64;
  const structSize = view.getUint16(bodyOffset + 0, true);
  if (structSize !== 65) return null; // MS-SMB2 Section 2.2.4: Response StructureSize MUST be 65

  const securityMode = view.getUint16(bodyOffset + 2, true);
  const dialectCode = view.getUint16(bodyOffset + 4, true);
  const maxReadSize = view.getUint32(bodyOffset + 32, true);

  // Format ServerGuid (16 bytes at bodyOffset + 8, MS little-endian GUID first 3 parts)
  const g = raw.subarray(bodyOffset + 8, bodyOffset + 24);
  const hex = (byte: number) => byte.toString(16).padStart(2, '0');
  const serverGuid = [
    `${hex(g[3])}${hex(g[2])}${hex(g[1])}${hex(g[0])}`,
    `${hex(g[5])}${hex(g[4])}`,
    `${hex(g[7])}${hex(g[6])}`,
    `${hex(g[8])}${hex(g[9])}`,
    `${hex(g[10])}${hex(g[11])}${hex(g[12])}${hex(g[13])}${hex(g[14])}${hex(g[15])}`,
  ].join('-');

  return {
    dialectCode,
    dialect: parseSmb2DialectName(dialectCode),
    securityMode,
    signingEnabled: (securityMode & 0x01) !== 0,
    signingRequired: (securityMode & 0x02) !== 0,
    serverGuid,
    maxReadSize,
  };
}

export const MAX_SMB_RANGE_CHUNK_BYTES = 16 * 1024 * 1024; // 16 MB max window for open-ended Range requests

export type ParsedByteRangeResult =
  | { kind: 'none' }
  | { kind: 'invalid' }
  | { kind: 'range'; start: number; end: number; contentLength: number };

/**
 * Strictly parses a single HTTP `Range: bytes=start-end` header for seekable media streaming.
 * Multi-range requests, malformed values, negative offsets, or out-of-bounds spans return `invalid`.
 * Open-ended ranges (`bytes=start-`) are capped cleanly at `maxOpenEndedChunkBytes` so seeking
 * releases SMB file handles promptly and bounds per-request stream lifetime.
 */
export function parseHttpByteRange(
  rangeHeader: string | null | undefined,
  fileSize: number,
  maxOpenEndedChunkBytes = MAX_SMB_RANGE_CHUNK_BYTES
): ParsedByteRangeResult {
  if (!rangeHeader || !rangeHeader.trim()) return { kind: 'none' };
  if (!Number.isFinite(fileSize) || fileSize <= 0) return { kind: 'invalid' };

  const trimmed = rangeHeader.trim();
  if (!/^bytes=/i.test(trimmed)) return { kind: 'invalid' };
  const spec = trimmed.slice(6).trim();
  if (!spec || spec.includes(',')) return { kind: 'invalid' };

  const match = spec.match(/^(\d*)-(\d*)$/);
  if (!match) return { kind: 'invalid' };

  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return { kind: 'invalid' };

  const safeCap = Math.max(64 * 1024, Math.floor(maxOpenEndedChunkBytes));
  let start = 0;
  let end = fileSize - 1;

  if (!rawStart && rawEnd) {
    // Suffix byte-range: bytes=-500 (last 500 bytes)
    const suffixLen = Number(rawEnd);
    if (!Number.isSafeInteger(suffixLen) || suffixLen <= 0) return { kind: 'invalid' };
    start = Math.max(0, fileSize - suffixLen);
    end = fileSize - 1;
  } else {
    start = Number(rawStart);
    if (!Number.isSafeInteger(start) || start < 0 || start >= fileSize) {
      return { kind: 'invalid' };
    }
    if (rawEnd) {
      const parsedEnd = Number(rawEnd);
      if (!Number.isSafeInteger(parsedEnd) || parsedEnd < start) {
        return { kind: 'invalid' };
      }
      end = Math.min(fileSize - 1, parsedEnd);
    } else {
      end = Math.min(fileSize - 1, start + safeCap - 1);
    }
  }

  return {
    kind: 'range',
    start,
    end,
    contentLength: end - start + 1,
  };
}

/**
 * Converts SMB file records returned from `/api/smb/browse` into Folder Gallery items
 * whose `previewUrl` streams full-resolution images/video/audio over the opaque server SMB session ID
 * (zero credentials in URLs). Only image entries request `&thumb=1`.
 */
export function mapSmbEntriesToGalleryItems(
  entries: SmbRemoteImageRecord[],
  options: {
    sessionId: string;
    share: string;
  }
): FolderGalleryItem[] {
  const { sessionId, share } = options;
  return entries
    .filter((entry) => isSupportedGalleryMediaFile({ name: entry.filename }))
    .map((entry, idx) => {
      const cleanRel = entry.relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
      const mediaKind = entry.mediaKind || getGalleryMediaKind({ name: entry.filename });
      const fullUrl = `/api/smb/file?sessionId=${encodeURIComponent(sessionId)}&path=${encodeURIComponent(cleanRel)}`;
      const thumbUrl = mediaKind === 'image' ? `${fullUrl}&thumb=1` : undefined;
      const subfolder =
        entry.subfolder || extractSubfolderPath(`${share}/${cleanRel}`);
      const sig = buildFolderFileSignature(
        `smb://${share}/${cleanRel}`,
        entry.sizeBytes,
        entry.lastModified
      );

      return {
        id: `smb_${sessionId.slice(0, 8)}_${idx}_${entry.filename.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
        filename: entry.filename,
        relativePath: `${share}/${cleanRel}`,
        subfolder: subfolder || 'Root',
        previewUrl: fullUrl,
        ...(thumbUrl ? { thumbnailUrl: thumbUrl } : {}),
        fileSignature: sig,
        width: entry.width || 0,
        height: entry.height || 0,
        sizeBytes: entry.sizeBytes || 0,
        lastModified: entry.lastModified || Date.now(),
        format: entry.format || extractMediaFormat(entry.filename),
        mediaKind,
        starred: false,
        rotationDeg: 0,
      };
    });
}

/** Builds a credential-free SMB file download URL served strictly as an attachment. */
export function buildSmbFileDownloadUrl(sessionId: string, relativePath: string): string {
  const cleanRel = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  return `/api/smb/file?sessionId=${encodeURIComponent(sessionId)}&path=${encodeURIComponent(cleanRel)}&download=1`;
}

/** Builds a credential-free SMB thumbnail URL for folder mosaic previews. */
export function buildSmbThumbnailUrl(sessionId: string, relativePath: string): string {
  const cleanRel = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  return `/api/smb/file?sessionId=${encodeURIComponent(sessionId)}&path=${encodeURIComponent(cleanRel)}&thumb=1`;
}

export interface VirtualSmbDemoBundle {
  device: SmbDiscoveredDevice;
  shares: SmbShareProbeResult[];
  itemsByShare: Record<string, FolderGalleryItem[]>;
}

/**
 * Pure descriptor for the virtual NAS host; image items are hydrated on the client
 * in `smbDemoFixture.ts` using bundled exhibition assets.
 */
export function buildVirtualSmbDeviceDescriptor(): SmbDiscoveredDevice {
  return {
    id: 'virtual-studio-nas',
    ip: '192.168.1.42',
    hostname: 'Studio-NAS.local',
    netbiosName: 'STUDIO-NAS',
    netbiosWorkgroup: 'WORKGROUP',
    modelHint: 'Synology DS923+ · Wi-Fi 6 Bridge',
    interfaceName: 'Wi-Fi',
    interfaceKind: 'wifi',
    port: 445,
    dialect: 'SMB 3.1.1',
    dialectCode: 0x0311,
    serverGuid: '4f72616e-6765-4e41-5330-313932313638',
    signingEnabled: true,
    signingRequired: false,
    latencyMs: 6,
    discoverySource: 'virtual-demo',
    discoveryMethods: ['mdns', 'netbios', 'tcp-445'],
    suggestedShares: ['Curated_Atelier', 'Editorial_Selects'],
  };
}

export interface NetbiosNameEntry {
  name: string;
  suffix: number;
  isGroup: boolean;
  isActive: boolean;
}

export interface NetbiosNodeStatusInfo {
  deviceName?: string;
  workgroup?: string;
  hasFileServerService: boolean;
  names: NetbiosNameEntry[];
}

/**
 * Builds an RFC 1002 NetBIOS Name Service (UDP 137) wildcard `*` NBSTAT request packet.
 */
export function buildNetbiosNodeStatusPacket(transactionId = 0x4656): Uint8Array {
  // Encoded `*` (0x2A followed by 15 x 0x00) in Half-ASCII = 'CK' + 30 x 'A'
  const wildcardEncoded = 'CKAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
  const packet = new Uint8Array(50);
  const view = new DataView(packet.buffer);
  view.setUint16(0, transactionId & 0xffff, false);
  view.setUint16(2, 0x0000, false); // Standard query
  view.setUint16(4, 1, false); // Questions: 1
  // Answer / Authority / Additional = 0

  // Question Name: length 32 + 32 ASCII bytes + terminating 0x00
  packet[12] = 32;
  for (let i = 0; i < 32; i++) {
    packet[13 + i] = wildcardEncoded.charCodeAt(i);
  }
  packet[45] = 0x00;
  view.setUint16(46, 0x0021, false); // QTYPE = NBSTAT (33)
  view.setUint16(48, 0x0001, false); // QCLASS = IN (1)
  return packet;
}

function readDnsNameSafely(
  buf: Uint8Array,
  startOffset: number
): { name: string; nextOffset: number } | null {
  const labels: string[] = [];
  let offset = startOffset;
  let jumped = false;
  let nextOffset = startOffset;
  const visited = new Set<number>();

  while (offset < buf.byteLength) {
    if (visited.has(offset)) return null;
    visited.add(offset);

    const len = buf[offset];
    if (len === 0) {
      if (!jumped) nextOffset = offset + 1;
      return { name: labels.join('.'), nextOffset };
    }
    if ((len & 0xc0) === 0xc0) {
      if (offset + 1 >= buf.byteLength) return null;
      const ptr = ((len & 0x3f) << 8) | buf[offset + 1];
      if (!jumped) nextOffset = offset + 2;
      offset = ptr;
      jumped = true;
      continue;
    }
    if ((len & 0xc0) !== 0 || offset + 1 + len > buf.byteLength || labels.length > 32) {
      return null;
    }
    let seg = '';
    for (let i = 0; i < len; i++) {
      seg += String.fromCharCode(buf[offset + 1 + i]);
    }
    labels.push(seg);
    offset += 1 + len;
    if (!jumped) nextOffset = offset;
  }

  return null;
}

/**
 * Parses an incoming NetBIOS NBSTAT (UDP 137) Node Status response to extract machine name & workgroup.
 */
export function parseNetbiosNodeStatusResponse(raw: Uint8Array): NetbiosNodeStatusInfo | null {
  if (!raw || raw.byteLength < 14) return null;
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const flags = view.getUint16(2, false);
  const anCount = view.getUint16(6, false);
  if ((flags & 0x8000) === 0 || anCount < 1) return null;

  let offset = 12;
  const qdCount = view.getUint16(4, false);
  for (let i = 0; i < qdCount; i++) {
    const qName = readDnsNameSafely(raw, offset);
    if (!qName || qName.nextOffset + 4 > raw.byteLength) return null;
    offset = qName.nextOffset + 4;
  }

  for (let a = 0; a < anCount; a++) {
    const rName = readDnsNameSafely(raw, offset);
    if (!rName || rName.nextOffset + 10 > raw.byteLength) return null;
    offset = rName.nextOffset;

    const rType = view.getUint16(offset, false);
    const rdLength = view.getUint16(offset + 8, false);
    offset += 10;
    if (offset + rdLength > raw.byteLength) return null;

    if (rType === 0x0021 && rdLength >= 1) {
      const numNames = raw[offset];
      const namesOffset = offset + 1;
      const entries: NetbiosNameEntry[] = [];
      let deviceName: string | undefined;
      let workgroup: string | undefined;
      let hasFileServerService = false;

      for (let i = 0; i < numNames; i++) {
        const entryStart = namesOffset + i * 18;
        if (entryStart + 18 > offset + rdLength) break;

        let rawName = '';
        for (let j = 0; j < 15; j++) {
          const ch = raw[entryStart + j];
          if (ch >= 0x20 && ch <= 0x7e) rawName += String.fromCharCode(ch);
        }
        const cleanName = rawName.trim();
        const suffix = raw[entryStart + 15];
        const nameFlags = view.getUint16(entryStart + 16, false);
        const isGroup = (nameFlags & 0x8000) !== 0;
        const isActive = (nameFlags & 0x0400) !== 0;

        if (!cleanName || cleanName.startsWith('__MSBROWSE__')) continue;
        entries.push({ name: cleanName, suffix, isGroup, isActive });

        if (!isGroup && suffix === 0x20) {
          hasFileServerService = true;
          if (!deviceName) deviceName = cleanName;
        } else if (!isGroup && suffix === 0x00 && !deviceName) {
          deviceName = cleanName;
        } else if (isGroup && suffix === 0x00 && !workgroup) {
          workgroup = cleanName;
        }
      }

      if (entries.length > 0) {
        return { deviceName, workgroup, hasFileServerService, names: entries };
      }
    }

    offset += rdLength;
  }

  return null;
}

export interface MdnsDiscoveredRecord {
  ip: string;
  hostname?: string;
  serviceInstance?: string;
  port?: number;
  modelHint?: string;
}

/**
 * Builds a standard DNS/mDNS PTR query packet for e.g. `_smb._tcp.local`.
 */
export function buildMdnsPtrQueryPacket(serviceName = '_smb._tcp.local'): Uint8Array {
  const labels = serviceName
    .split('.')
    .map((s) => s.trim())
    .filter(Boolean);
  const nameBytes: number[] = [];
  for (const label of labels) {
    const encoded = new TextEncoder().encode(label);
    nameBytes.push(encoded.length & 0xff, ...encoded);
  }
  nameBytes.push(0x00);

  const packet = new Uint8Array(12 + nameBytes.length + 4);
  const view = new DataView(packet.buffer);
  view.setUint16(4, 1, false); // Questions = 1
  packet.set(nameBytes, 12);
  view.setUint16(12 + nameBytes.length, 0x000c, false); // QTYPE = PTR
  view.setUint16(12 + nameBytes.length + 2, 0x0001, false); // QCLASS = IN
  return packet;
}

/**
 * Parses an mDNS multicast response packet (PTR, SRV, A, TXT) safely with DNS pointer decompression.
 */
export function parseMdnsResponsePacket(
  raw: Uint8Array,
  senderIp: string
): MdnsDiscoveredRecord | null {
  if (!raw || raw.byteLength < 12) return null;
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const flags = view.getUint16(2, false);
  if ((flags & 0x8000) === 0) return null; // Not a DNS response

  const qdCount = view.getUint16(4, false);
  const anCount = view.getUint16(6, false);
  const nsCount = view.getUint16(8, false);
  const arCount = view.getUint16(10, false);

  let offset = 12;
  for (let i = 0; i < qdCount; i++) {
    const q = readDnsNameSafely(raw, offset);
    if (!q || q.nextOffset + 4 > raw.byteLength) return null;
    offset = q.nextOffset + 4;
  }

  let hostname: string | undefined;
  let serviceInstance: string | undefined;
  let port: number | undefined;
  let modelHint: string | undefined;
  let resolvedIp: string | undefined;

  const totalRr = Math.min(48, anCount + nsCount + arCount);
  for (let i = 0; i < totalRr && offset < raw.byteLength; i++) {
    const rrName = readDnsNameSafely(raw, offset);
    if (!rrName || rrName.nextOffset + 10 > raw.byteLength) break;
    offset = rrName.nextOffset;

    const rType = view.getUint16(offset, false);
    const rdLength = view.getUint16(offset + 8, false);
    const rDataStart = offset + 10;
    if (rDataStart + rdLength > raw.byteLength) break;

    if (rType === 12) {
      // PTR record
      const target = readDnsNameSafely(raw, rDataStart);
      if (target?.name && target.name.toLowerCase().includes('_smb._tcp.local')) {
        serviceInstance = target.name.replace(/\._smb\.?.*$/i, '');
        if (!hostname && serviceInstance && /^[A-Za-z0-9-]+$/.test(serviceInstance)) {
          hostname = `${serviceInstance}.local`;
        }
      }
    } else if (rType === 33 && rdLength >= 7) {
      // SRV record: priority(2), weight(2), port(2), target
      const srvPort = view.getUint16(rDataStart + 4, false);
      const target = readDnsNameSafely(raw, rDataStart + 6);
      if (isValidSmbPort(srvPort)) port = srvPort;
      if (target?.name) hostname = target.name;
    } else if (rType === 1 && rdLength === 4) {
      // A record (IPv4)
      const octets = [raw[rDataStart], raw[rDataStart + 1], raw[rDataStart + 2], raw[rDataStart + 3]];
      if (isPrivateLanIpv4(octets)) {
        resolvedIp = octets.join('.');
      }
    } else if (rType === 16 && rdLength > 0) {
      // TXT record: length-prefixed strings
      let tOff = rDataStart;
      const tEnd = rDataStart + rdLength;
      while (tOff < tEnd) {
        const tLen = raw[tOff++];
        if (tOff + tLen > tEnd) break;
        let entry = '';
        for (let k = 0; k < tLen; k++) {
          const ch = raw[tOff + k];
          if (ch >= 0x20 && ch <= 0x7e) entry += String.fromCharCode(ch);
        }
        if (entry.toLowerCase().startsWith('model=')) {
          modelHint = entry.slice(6).trim() || modelHint;
        }
        tOff += tLen;
      }
    }

    offset = rDataStart + rdLength;
  }

  const finalIp = resolvedIp || senderIp;
  if (!finalIp || isBlockedSmbHost(finalIp)) return null;
  if (!hostname && !serviceInstance && !resolvedIp) return null;

  return {
    ip: finalIp,
    ...(hostname ? { hostname } : {}),
    ...(serviceInstance ? { serviceInstance } : {}),
    ...(port ? { port } : {}),
    ...(modelHint ? { modelHint } : {}),
  };
}

/** Builds a compact WS-Discovery SOAP UDP probe (port 3702) for Windows & NAS LAN shares. */
export function buildWsDiscoveryProbeXml(messageUuid: string): string {
  const safeId = messageUuid.replace(/[^a-zA-Z0-9-]/g, '');
  return (
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope" ' +
    'xmlns:wsa="http://schemas.xmlsoap.org/ws/2004/08/addressing" ' +
    'xmlns:wsd="http://schemas.xmlsoap.org/ws/2005/04/discovery" ' +
    'xmlns:wsdp="http://schemas.xmlsoap.org/ws/2006/02/devprof">' +
    '<soap:Header>' +
    '<wsa:Action>http://schemas.xmlsoap.org/ws/2005/04/discovery/Probe</wsa:Action>' +
    `<wsa:MessageID>urn:uuid:${safeId}</wsa:MessageID>` +
    '<wsa:To>urn:schemas-xmlsoap-org:ws:2005:04:discovery</wsa:To>' +
    '</soap:Header>' +
    '<soap:Body><wsd:Probe><wsd:Types>wsdp:Device</wsd:Types></wsd:Probe></soap:Body>' +
    '</soap:Envelope>'
  );
}

/** Extracts safe device name/model hints from a WS-Discovery ProbeMatch UDP response. */
export function parseWsDiscoveryProbeMatch(
  xmlText: string,
  senderIp: string
): { ip: string; hostname?: string; modelHint?: string } | null {
  if (!senderIp || isBlockedSmbHost(senderIp) || !xmlText) return null;
  if (!/ProbeMatches|Hello/i.test(xmlText)) return null;

  const computerMatch = xmlText.match(/<(?:\w+:)?Computer>([^<]{1,64})<\/(?:\w+:)?Computer>/i);
  const friendlyMatch = xmlText.match(
    /<(?:\w+:)?FriendlyName>([^<]{1,64})<\/(?:\w+:)?FriendlyName>/i
  );
  const rawName = (computerMatch?.[1] || friendlyMatch?.[1] || '').trim();
  const cleanHost = rawName ? rawName.split(/[/\\]/)[0].trim() : undefined;

  return {
    ip: senderIp,
    ...(cleanHost && !isBlockedSmbHost(cleanHost) ? { hostname: cleanHost } : {}),
    ...(friendlyMatch?.[1] ? { modelHint: friendlyMatch[1].trim() } : {}),
  };
}

export interface ArpNeighborEntry {
  ip: string;
  interfaceName: string;
  interfaceKind: LanInterfaceKind;
  mac: string;
}

/** Parses `/proc/net/arp` safely into active private LAN neighbor entries. */
export function parseLinuxArpTable(rawText: string): ArpNeighborEntry[] {
  const results: ArpNeighborEntry[] = [];
  const seen = new Set<string>();
  const lines = (rawText || '').split(/\r?\n/);

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].trim().split(/\s+/);
    if (cols.length < 6) continue;
    const [ip, , flags, mac, , iface] = cols;
    if (flags === '0x0' || mac === '00:00:00:00:00:00') continue;
    const octets = ip.split('.').map((n) => Number(n));
    if (!isPrivateLanIpv4(octets) || seen.has(ip)) continue;
    seen.add(ip);
    results.push({
      ip,
      interfaceName: iface,
      interfaceKind: classifyNetworkInterfaceKind(iface),
      mac,
    });
  }

  return results;
}

export const SMB_SAVED_SETTINGS_STORAGE_KEY = 'framevault:smb-settings:v1';
export const SMB_MAX_SAVED_PROFILES = 5;

export interface SavedSmbConnectionProfile {
  host: string;
  port: number;
  share: string;
  subPath: string;
  username: string;
  domain: string;
  recursive: boolean;
}

export interface SavedSmbPreferences extends SavedSmbConnectionProfile {
  subnetCidr: string;
  directProbeHost: string;
  includePort139: boolean;
  recentProfiles: SavedSmbConnectionProfile[];
}

function clampString(val: unknown, maxLen: number): string {
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}

/**
 * Strictly whitelists non-secret SMB connection settings.
 * Passwords or unexpected credential keys are always dropped.
 */
export function sanitizeSavedSmbProfile(
  raw: unknown,
  options: { requireHost?: boolean } = {}
): SavedSmbConnectionProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const rawHost = clampString(obj.host, 253);
  if (options.requireHost && !rawHost) return null;
  const host = rawHost && !isBlockedSmbHost(rawHost) ? rawHost : '';
  if (options.requireHost && !host) return null;

  const numPort = Number(obj.port);
  const port = isValidSmbPort(numPort) ? numPort : 445;

  const share = clampString(obj.share, 128).replace(/^[/\\]+|[/\\]+$/g, '');
  let subPath = clampString(obj.subPath, 512).replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  try {
    subPath = subPath ? normalizeSmbSubPath(subPath) : '';
  } catch {
    subPath = '';
  }

  return {
    host,
    port,
    share,
    subPath,
    username: clampString(obj.username, 128),
    domain: clampString(obj.domain, 128),
    recursive: typeof obj.recursive === 'boolean' ? obj.recursive : true,
  };
}

export function upsertRecentSmbProfile(
  existing: SavedSmbConnectionProfile[],
  candidate: SavedSmbConnectionProfile,
  maxItems = SMB_MAX_SAVED_PROFILES
): SavedSmbConnectionProfile[] {
  const clean = sanitizeSavedSmbProfile(candidate, { requireHost: true });
  if (!clean) return existing.slice(0, maxItems);

  const keyOf = (p: SavedSmbConnectionProfile) =>
    `${p.host.toLowerCase()}|${p.port}|${p.share.toLowerCase()}|${p.subPath.toLowerCase()}|${p.username.toLowerCase()}|${p.domain.toLowerCase()}`;

  const nextKey = keyOf(clean);
  const out: SavedSmbConnectionProfile[] = [clean];
  for (const item of existing) {
    const valid = sanitizeSavedSmbProfile(item, { requireHost: true });
    if (!valid) continue;
    if (keyOf(valid) === nextKey) continue;
    out.push(valid);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function serializeSavedSmbPreferences(input: SavedSmbPreferences): string {
  const base = sanitizeSavedSmbProfile(input) || {
    host: '',
    port: 445,
    share: '',
    subPath: '',
    username: '',
    domain: '',
    recursive: true,
  };

  const rawSubnet = clampString(input.subnetCidr, 32);
  const parsedSubnet = rawSubnet ? parseLanSubnetCidr(rawSubnet) : null;
  const rawProbe = clampString(input.directProbeHost, 253);
  const directProbeHost = rawProbe && !isBlockedSmbHost(rawProbe) ? rawProbe : '';

  const dedupedRecents: SavedSmbConnectionProfile[] = [];
  if (Array.isArray(input.recentProfiles)) {
    for (let i = input.recentProfiles.length - 1; i >= 0; i--) {
      const merged = upsertRecentSmbProfile(
        dedupedRecents,
        input.recentProfiles[i],
        SMB_MAX_SAVED_PROFILES
      );
      dedupedRecents.length = 0;
      dedupedRecents.push(...merged);
    }
  }

  const payload: SavedSmbPreferences = {
    ...base,
    subnetCidr: parsedSubnet ? parsedSubnet.cidr : rawSubnet === '' ? '' : '192.168.1.0/24',
    directProbeHost,
    includePort139: Boolean(input.includePort139),
    recentProfiles: dedupedRecents,
  };

  return JSON.stringify(payload);
}

export function parseSavedSmbPreferences(
  rawJson: string | null | undefined
): SavedSmbPreferences | null {
  if (!rawJson || typeof rawJson !== 'string') return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const obj = parsed as Record<string, unknown>;

  const base = sanitizeSavedSmbProfile(obj);
  if (!base) return null;

  const rawSubnet = clampString(obj.subnetCidr, 32);
  const parsedSubnet = rawSubnet ? parseLanSubnetCidr(rawSubnet) : null;
  const rawProbe = clampString(obj.directProbeHost, 253);
  const directProbeHost = rawProbe && !isBlockedSmbHost(rawProbe) ? rawProbe : '';

  const recentProfiles: SavedSmbConnectionProfile[] = [];
  if (Array.isArray(obj.recentProfiles)) {
    // Process in reverse so original order is preserved with upsert prepending
    for (let i = obj.recentProfiles.length - 1; i >= 0; i--) {
      const valid = sanitizeSavedSmbProfile(obj.recentProfiles[i], { requireHost: true });
      if (!valid) continue;
      const merged = upsertRecentSmbProfile(recentProfiles, valid, SMB_MAX_SAVED_PROFILES);
      recentProfiles.length = 0;
      recentProfiles.push(...merged);
    }
  }

  return {
    ...base,
    subnetCidr: parsedSubnet ? parsedSubnet.cidr : '',
    directProbeHost,
    includePort139: Boolean(obj.includePort139),
    recentProfiles,
  };
}

/**
 * Builds a stable per-session deduplication key for auto-loading a folder in the SMB Gallery.
 */
export function buildSmbFolderAutoLoadKey(sessionId: string, folderPath: string): string {
  const cleanPath = (folderPath || '')
    .replace(/\\/g, '/')
    .split('/')
    .map((seg) => seg.trim())
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .join('/');
  return `${sessionId}::${cleanPath}`;
}

export interface ShouldAutoLoadSmbFolderInput {
  sessionId: string;
  isVirtualDemo: boolean;
  browseMode: 'folders' | 'flat';
  folderPath: string;
  folderTruncated?: boolean;
  folderSkipped?: boolean;
  isLoadingFolder: boolean;
  attemptedKeys: ReadonlySet<string>;
}

/**
 * Determines whether opening a folder in the SMB Gallery should automatically fetch
 * all remaining entries for that folder without requiring a manual button click.
 */
export function shouldAutoLoadSmbFolder(input: ShouldAutoLoadSmbFolderInput): boolean {
  if (!input.sessionId || input.isVirtualDemo) return false;
  if (input.browseMode !== 'folders') return false;
  if (!input.folderTruncated || input.folderSkipped) return false;
  if (input.isLoadingFolder) return false;
  const key = buildSmbFolderAutoLoadKey(input.sessionId, input.folderPath);
  return !input.attemptedKeys.has(key);
}
