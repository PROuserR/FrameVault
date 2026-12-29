/**
 * Shared types, protocol constants, and thumbnail LRU cache for the server-side SMB2/3 subsystem.
 */
import type {
  LanInterfaceKind,
  RawSmbDirectoryEntry,
  SmbDiscoveredDevice,
  SmbRemoteFileRecord,
  SmbRemoteFolderRecord,
  SmbRemoteImageRecord,
  WifiSubnetPreset,
} from '@/utils/smb/smbGalleryLogic.ts';

export interface LanInterfaceSummary {
  name: string;
  ip: string;
  netmask: string;
  interfaceCidr: string;
  cidr: string;
  basePrefix: string;
  kind: LanInterfaceKind;
  isPhysicalWifiOrLan: boolean;
}

export interface LanDiscoveryRuntimeContext {
  isCloudOrIsolatedHost: boolean;
  hasPhysicalWifiOrLan: boolean;
  wifiInterfaceCount: number;
  recommendedSubnets: string[];
  wifiPresets: readonly WifiSubnetPreset[];
  protocols: string[];
}

export interface SmbStoredSession {
  id: string;
  host: string;
  port: number;
  domain: string;
  username: string;
  password: string;
  share: string;
  createdAt: number;
  lastUsedAt: number;
}

export interface SmbDiscoveryResult {
  interfaces: LanInterfaceSummary[];
  runtimeContext: LanDiscoveryRuntimeContext;
  scannedSubnets: string[];
  scannedHostCount: number;
  protocolsUsed: string[];
  durationMs: number;
  devices: SmbDiscoveredDevice[];
}

export interface SmbBrowseResult {
  sessionId: string;
  host: string;
  port: number;
  share: string;
  subPath: string;
  scannedDirs: number;
  totalFolders: number;
  truncated: boolean;
  foldersTruncated: boolean;
  items: SmbRemoteImageRecord[];
  folders: SmbRemoteFolderRecord[];
  otherFiles: SmbRemoteFileRecord[];
}

export const SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes sliding idle expiration
export const MAX_SESSIONS = 64;
export const MAX_SMB_THUMB_SOURCE_BYTES = 128 * 1024 * 1024; // 128 MB source cap for Sharp thumbnail transcode
export const MAX_SMB_BUFFER_IMAGE_BYTES = 64 * 1024 * 1024; // 64 MB cap for buffered non-stream readSmbShareImage
export const MAX_SMB_STREAM_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB cap for zero-RAM streaming downloads
export const SMB_READ_CHUNK_BYTES = 65_536; // 64 KB (creditCharge = 1 for universal SMB2/3 compatibility)
export const SMB_READ_PIPELINE = 8; // Up to 512 KB in flight per RTT over single open handle
export const SMB_DIR_WALK_CONCURRENCY = 3; // Safe bounded parallelism across BFS folders
export const SMB_MAX_ENTRIES_PER_DIR = 200_000;
export const SMB_POOL_IDLE_MS = 45_000;
export const SMB_POOL_MAX_OPS = 4;
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// MS-SMB2 PacketType / access bit constants verified against @miguel-cagide/smb2
export const SMB2_CMD_CREATE = 5;
export const SMB2_CMD_CLOSE = 6;
export const SMB2_CMD_READ = 8;
export const SMB2_CMD_QUERY_DIRECTORY = 14;
export const SMB2_ACCESS_READ_LIST = 0x00100081; // ReadData/ListDirectory | ReadAttributes | Synchronize
export const SMB2_SHARE_ACCESS_ALL = 0x07; // Read | Write | Delete
export const SMB2_CREATE_DISP_OPEN = 1;
export const SMB2_FILE_ATTR_DIRECTORY = 0x10;
export const SMB2_FILE_ATTR_NORMAL = 0x80;
export const SMB2_STATUS_NO_MORE_FILES = 0x80000006;
export const SMB2_STATUS_NO_SUCH_FILE = 0xc000000f;
export const FILETIME_UNIX_EPOCH_MS = 11_644_473_600_000n;

export interface SmbCachedThumbnail {
  buffer: Buffer;
  contentType: string;
  etag: string;
  byteLength: number;
}

/** Bounded LRU cache for server-generated SMB WebP thumbnails. */
export class SmbThumbnailCache {
  private readonly map = new Map<string, SmbCachedThumbnail>();
  private totalBytes = 0;

  constructor(
    private readonly maxBytes = 64 * 1024 * 1024,
    private readonly maxEntries = 400
  ) {}

  get(key: string): SmbCachedThumbnail | undefined {
    const entry = this.map.get(key);
    if (!entry) return undefined;
    this.map.delete(key);
    this.map.set(key, entry);
    return entry;
  }

  set(key: string, entry: SmbCachedThumbnail): void {
    if (entry.byteLength > this.maxBytes) return;
    const prev = this.map.get(key);
    if (prev) {
      this.totalBytes -= prev.byteLength;
      this.map.delete(key);
    }
    this.map.set(key, entry);
    this.totalBytes += entry.byteLength;
    while (this.map.size > this.maxEntries || this.totalBytes > this.maxBytes) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey === undefined) break;
      const oldest = this.map.get(oldestKey);
      this.map.delete(oldestKey);
      if (oldest) this.totalBytes -= oldest.byteLength;
    }
  }

  deleteBySessionPrefix(sessionId: string): void {
    const prefix = `${sessionId}|`;
    for (const [key, entry] of this.map.entries()) {
      if (key.startsWith(prefix)) {
        this.totalBytes -= entry.byteLength;
        this.map.delete(key);
      }
    }
  }

  get size(): number {
    return this.map.size;
  }

  get bytes(): number {
    return this.totalBytes;
  }
}

export interface SmbTreeDirectoryReader {
  readDirectory: (dirPath?: string) => Promise<RawSmbDirectoryEntry[]>;
  request?: (
    header: Record<string, unknown>,
    body: Record<string, unknown>
  ) => Promise<{
    header?: { status?: number };
    body?: Record<string, unknown>;
    data?: RawSmbDirectoryEntry[];
  }>;
}

export function filetimeToUnixMs(raw: unknown): number {
  try {
    if (typeof raw === 'bigint' && raw > 0n) {
      const ms = Number(raw / 10_000n - FILETIME_UNIX_EPOCH_MS);
      if (Number.isFinite(ms) && ms > 0) return ms;
    }
    if (raw instanceof Date) return raw.getTime();
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw;
  } catch {
    // ignore conversion error
  }
  return Date.now();
}

export function getSmbStatusCode(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  return (err as { header?: { status?: number } }).header?.status;
}

export function isEmptySmbDirectoryError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; header?: { status?: number }; message?: string };
  const status = e.header?.status;
  if (status === SMB2_STATUS_NO_MORE_FILES || status === SMB2_STATUS_NO_SUCH_FILE) return true;
  const codeOrMsg = `${e.code || ''} ${e.message || ''}`;
  return /STATUS_NO_MORE_FILES|STATUS_NO_SUCH_FILE/i.test(codeOrMsg);
}

export const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
};

export interface SmbOpenFileMetadata {
  fileId: string;
  fileSize: number;
  lastModified: number;
}
