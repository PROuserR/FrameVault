/**
 * @module smbService
 * Server-side SMB2/SMB3 LAN device discovery (TCP 445 Negotiate + mDNS `_smb._tcp.local`),
 * common share probing, authenticated directory image discovery, and ephemeral session streaming.
 */
import os from 'os';
import fs from 'fs/promises';
import net from 'net';
import dgram from 'dgram';
import dns from 'dns';
import crypto from 'crypto';
import path from 'path';
import sharp from 'sharp';
import pLimit from 'p-limit';
import smb2 from '@miguel-cagide/smb2';
import {
  COMMON_WIFI_SUBNET_PRESETS,
  DEFAULT_COMMON_SMB_SHARES,
  DEFAULT_SMB_MAX_DIRS,
  DEFAULT_SMB_MAX_IMAGES,
  DEFAULT_SMB_MAX_OTHER_FILES,
  HARD_CAP_SMB_MAX_DIRS,
  HARD_CAP_SMB_MAX_IMAGES,
  HARD_CAP_SMB_MAX_OTHER_FILES,
  buildMdnsPtrQueryPacket,
  buildNetbiosNodeStatusPacket,
  buildSmb2NegotiatePacket,
  buildWsDiscoveryProbeXml,
  classifyNetworkInterfaceKind,
  classifySmbDirectoryEntries,
  computeSweepCidrFromIpAndMask,
  isBlockedSmbHost,
  isHiddenOrSystemSmbPath,
  isValidSmbPort,
  normalizeSmbShareName,
  normalizeSmbSubPath,
  parseHttpByteRange,
  parseLanSubnetCidr,
  parseLinuxArpTable,
  parseMdnsResponsePacket,
  parseNetbiosNodeStatusResponse,
  parseSmb2NegotiateResponse,
  parseWsDiscoveryProbeMatch,
  type ArpNeighborEntry,
  type LanInterfaceKind,
  type MdnsDiscoveredRecord,
  type NetbiosNodeStatusInfo,
  type RawSmbDirectoryEntry,
  type SmbDiscoveredDevice,
  type SmbDiscoverySource,
  type SmbRemoteFileRecord,
  type SmbRemoteFolderRecord,
  type SmbRemoteImageRecord,
  type SmbShareProbeResult,
  type WifiSubnetPreset,
} from '@/utils/smb/smbGalleryLogic.ts';
import {
  getGalleryMediaKind,
  getMediaMimeTypeByFilename,
  isSupportedGalleryImageFile,
  isSupportedGalleryMediaFile,
} from '@/utils/gallery/folderGalleryLogic.ts';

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

const SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes sliding idle expiration
const MAX_SESSIONS = 64;
const MAX_SMB_THUMB_SOURCE_BYTES = 128 * 1024 * 1024; // 128 MB source cap for Sharp thumbnail transcode
const MAX_SMB_BUFFER_IMAGE_BYTES = 64 * 1024 * 1024; // 64 MB cap for buffered non-stream readSmbShareImage
const MAX_SMB_STREAM_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB cap for zero-RAM streaming downloads
const SMB_READ_CHUNK_BYTES = 65_536; // 64 KB (creditCharge = 1 for universal SMB2/3 compatibility)
const SMB_READ_PIPELINE = 8; // Up to 512 KB in flight per RTT over single open handle
const SMB_DIR_WALK_CONCURRENCY = 3; // Safe bounded parallelism across BFS folders
const SMB_MAX_ENTRIES_PER_DIR = 200_000;
const SMB_POOL_IDLE_MS = 45_000;
const SMB_POOL_MAX_OPS = 4;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// MS-SMB2 PacketType / access bit constants verified against @miguel-cagide/smb2
const SMB2_CMD_CREATE = 5;
const SMB2_CMD_CLOSE = 6;
const SMB2_CMD_READ = 8;
const SMB2_CMD_QUERY_DIRECTORY = 14;
const SMB2_ACCESS_READ_LIST = 0x00100081; // ReadData/ListDirectory | ReadAttributes | Synchronize
const SMB2_SHARE_ACCESS_ALL = 0x07; // Read | Write | Delete
const SMB2_CREATE_DISP_OPEN = 1;
const SMB2_FILE_ATTR_DIRECTORY = 0x10;
const SMB2_FILE_ATTR_NORMAL = 0x80;
const SMB2_STATUS_NO_MORE_FILES = 0x80000006;
const SMB2_STATUS_NO_SUCH_FILE = 0xc000000f;
const FILETIME_UNIX_EPOCH_MS = 11_644_473_600_000n;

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

function getSmbStatusCode(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  return (err as { header?: { status?: number } }).header?.status;
}

function isEmptySmbDirectoryError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; header?: { status?: number }; message?: string };
  const status = e.header?.status;
  if (status === SMB2_STATUS_NO_MORE_FILES || status === SMB2_STATUS_NO_SUCH_FILE) return true;
  const codeOrMsg = `${e.code || ''} ${e.message || ''}`;
  return /STATUS_NO_MORE_FILES|STATUS_NO_SUCH_FILE/i.test(codeOrMsg);
}

function filetimeToUnixMs(raw: unknown): number {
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

/**
 * Reads ALL entries of an SMB directory by looping `QueryDirectory` until `STATUS_NO_MORE_FILES`
 * (fixes `@miguel-cagide/smb2`'s single-page 64KB cap that silently drops files in large folders).
 * Falls back cleanly to `tree.readDirectory()` for unit-test mock readers.
 */
export async function readAllSmbDirectoryEntries(
  tree: SmbTreeDirectoryReader,
  smbDirArg = ''
): Promise<{ entries: RawSmbDirectoryEntry[]; truncated: boolean }> {
  if (typeof tree.request !== 'function') {
    try {
      const entries = (await tree.readDirectory(smbDirArg)) as RawSmbDirectoryEntry[];
      return { entries: Array.isArray(entries) ? entries : [], truncated: false };
    } catch (dirErr) {
      if (isEmptySmbDirectoryError(dirErr)) return { entries: [], truncated: false };
      throw dirErr;
    }
  }

  const normalizedWinPath = smbDirArg.replace(/\//g, '\\').replace(/^\\+|\\+$/g, '');
  const pathBuf = Buffer.from(normalizedWinPath, 'ucs2');
  const openRes = await tree.request(
    { type: SMB2_CMD_CREATE },
    {
      buffer: pathBuf,
      desiredAccess: SMB2_ACCESS_READ_LIST,
      fileAttributes: SMB2_FILE_ATTR_DIRECTORY,
      shareAccess: SMB2_SHARE_ACCESS_ALL,
      createDisposition: SMB2_CREATE_DISP_OPEN,
      createOptions: 0,
      nameOffset: 0x0078,
      createContextsOffset: 0x007a + pathBuf.length,
    }
  );
  const fileId = openRes.body?.fileId;
  if (!fileId) {
    return { entries: [], truncated: false };
  }

  const patternBuf = Buffer.from('*', 'ucs2');
  const allEntries: RawSmbDirectoryEntry[] = [];
  const seenKeys = new Set<string>();
  let truncated = false;

  try {
    while (allEntries.length < SMB_MAX_ENTRIES_PER_DIR) {
      let pageEntries: RawSmbDirectoryEntry[] = [];
      try {
        const qRes = await tree.request(
          { type: SMB2_CMD_QUERY_DIRECTORY },
          {
            fileId,
            flags: 0,
            fileIndex: 0,
            outputBufferLength: 0x00010000,
            buffer: patternBuf,
          }
        );
        pageEntries = Array.isArray(qRes.data) ? qRes.data : [];
      } catch (qErr) {
        if (isEmptySmbDirectoryError(qErr) || getSmbStatusCode(qErr) === SMB2_STATUS_NO_MORE_FILES) {
          break;
        }
        throw qErr;
      }

      if (pageEntries.length === 0) break;

      let addedThisPage = 0;
      for (const entry of pageEntries) {
        const rawName = entry?.filename || '';
        if (!rawName || rawName === '.' || rawName === '..') continue;
        const fileIdHint = (entry as { fileId?: string })?.fileId || '';
        const dedupeKey = `${fileIdHint}|${rawName}`;
        if (seenKeys.has(dedupeKey)) continue;
        seenKeys.add(dedupeKey);
        allEntries.push(entry);
        addedThisPage++;
        if (allEntries.length >= SMB_MAX_ENTRIES_PER_DIR) {
          truncated = true;
          break;
        }
      }

      // Guard against non-compliant servers repeating the same page indefinitely
      if (addedThisPage === 0) break;
    }
  } finally {
    try {
      await tree.request({ type: SMB2_CMD_CLOSE }, { fileId });
    } catch {
      // ignore close failure
    }
  }

  return { entries: allEntries, truncated };
}

interface PooledSmbHandle {
  sessionId: string;
  client: InstanceType<typeof smb2.Client>;
  session: Awaited<ReturnType<InstanceType<typeof smb2.Client>['authenticate']>>;
  tree: Awaited<ReturnType<Awaited<ReturnType<InstanceType<typeof smb2.Client>['authenticate']>>['connectTree']>>;
  limit: ReturnType<typeof pLimit>;
  activeOps: number;
  closed: boolean;
  idleTimer: ReturnType<typeof setTimeout> | null;
}

type GlobalSmbSessionStore = typeof globalThis & {
  __framevaultSmbSessions?: Map<string, SmbStoredSession>;
  __framevaultSmbPool?: Map<string, PooledSmbHandle>;
  __framevaultSmbConnecting?: Map<string, Promise<PooledSmbHandle>>;
  __framevaultSmbThumbCache?: SmbThumbnailCache;
};

function getSessionStore(): Map<string, SmbStoredSession> {
  const g = globalThis as GlobalSmbSessionStore;
  if (!g.__framevaultSmbSessions) {
    g.__framevaultSmbSessions = new Map();
  }
  return g.__framevaultSmbSessions;
}

function getPoolStore(): Map<string, PooledSmbHandle> {
  const g = globalThis as GlobalSmbSessionStore;
  if (!g.__framevaultSmbPool) {
    g.__framevaultSmbPool = new Map();
  }
  return g.__framevaultSmbPool;
}

function getConnectingStore(): Map<string, Promise<PooledSmbHandle>> {
  const g = globalThis as GlobalSmbSessionStore;
  if (!g.__framevaultSmbConnecting) {
    g.__framevaultSmbConnecting = new Map();
  }
  return g.__framevaultSmbConnecting;
}

function getThumbnailCache(): SmbThumbnailCache {
  const g = globalThis as GlobalSmbSessionStore;
  if (!g.__framevaultSmbThumbCache) {
    g.__framevaultSmbThumbCache = new SmbThumbnailCache();
  }
  return g.__framevaultSmbThumbCache;
}

function disposePooledSmbConnection(sessionId: string): void {
  const pool = getPoolStore();
  const handle = pool.get(sessionId);
  if (!handle) return;
  pool.delete(sessionId);
  handle.closed = true;
  if (handle.idleTimer) {
    clearTimeout(handle.idleTimer);
    handle.idleTimer = null;
  }
  void handle.tree.disconnect().catch(() => {});
  void handle.client.close().catch(() => {});
}

export function cleanupExpiredSmbSessions(now = Date.now()): void {
  const store = getSessionStore();
  const thumbCache = getThumbnailCache();
  for (const [id, session] of store.entries()) {
    if (now - session.lastUsedAt > SESSION_TTL_MS) {
      store.delete(id);
      disposePooledSmbConnection(id);
      thumbCache.deleteBySessionPrefix(id);
    }
  }
  while (store.size > MAX_SESSIONS) {
    const oldest = store.keys().next().value;
    if (!oldest) break;
    store.delete(oldest);
    disposePooledSmbConnection(oldest);
    thumbCache.deleteBySessionPrefix(oldest);
  }
}

export function createOrUpdateSmbSession(params: {
  sessionId?: string;
  host: string;
  port: number;
  domain: string;
  username: string;
  password: string;
  share: string;
}): string {
  cleanupExpiredSmbSessions();
  const store = getSessionStore();
  const now = Date.now();
  const id =
    params.sessionId && UUID_RE.test(params.sessionId)
      ? params.sessionId
      : crypto.randomUUID();

  const existing = store.get(id);
  if (
    existing &&
    (existing.host !== params.host ||
      existing.port !== params.port ||
      existing.share !== params.share ||
      existing.username !== params.username ||
      existing.password !== params.password)
  ) {
    disposePooledSmbConnection(id);
    getThumbnailCache().deleteBySessionPrefix(id);
  }

  // Refresh LRU recency cleanly
  store.delete(id);
  store.set(id, {
    id,
    host: params.host,
    port: params.port,
    domain: params.domain,
    username: params.username,
    password: params.password,
    share: params.share,
    createdAt: now,
    lastUsedAt: now,
  });
  cleanupExpiredSmbSessions(now);
  return id;
}

export function getSmbSession(sessionId: string): SmbStoredSession | null {
  if (!sessionId || !UUID_RE.test(sessionId)) return null;
  cleanupExpiredSmbSessions();
  const store = getSessionStore();
  const found = store.get(sessionId);
  if (!found) return null;
  found.lastUsedAt = Date.now();
  store.delete(sessionId);
  store.set(sessionId, found);
  return found;
}

export function deleteSmbSession(sessionId: string): boolean {
  if (!sessionId || !UUID_RE.test(sessionId)) return false;
  disposePooledSmbConnection(sessionId);
  getThumbnailCache().deleteBySessionPrefix(sessionId);
  return getSessionStore().delete(sessionId);
}

/** Validates SMB host & port and throws descriptive client-safe error on SSRF/bad input. */
export function assertValidSmbTarget(host: string, port = 445): { host: string; port: number } {
  const cleanHost = (host || '').trim().replace(/^\[|\]$/g, '');
  if (!cleanHost || isBlockedSmbHost(cleanHost)) {
    throw new Error(
      'Invalid or restricted SMB host address. Provide a valid LAN IP (e.g. 192.168.1.50) or device hostname (e.g. Studio-NAS.local).'
    );
  }
  const numericPort = Number(port || 445);
  if (!isValidSmbPort(numericPort)) {
    throw new Error('Unsupported SMB port. Allowed SMB ports are 445, 139, 1445, or 4445.');
  }
  return { host: cleanHost, port: numericPort };
}

const KIND_PRIORITY: Record<LanInterfaceKind, number> = {
  wifi: 0,
  ethernet: 1,
  other: 2,
  vpn: 3,
  virtual: 4,
};

/** Detects active non-internal LAN IPv4 interfaces on this host, prioritizing Wi-Fi adapters. */
export function detectLocalLanInterfaces(): LanInterfaceSummary[] {
  const rawIfaces = os.networkInterfaces();
  const results: LanInterfaceSummary[] = [];
  const seenKey = new Set<string>();

  for (const [name, list] of Object.entries(rawIfaces)) {
    if (!list) continue;
    const kind = classifyNetworkInterfaceKind(name);
    for (const addr of list) {
      if (addr.internal || addr.family !== 'IPv4') continue;
      const computed = computeSweepCidrFromIpAndMask(addr.address, addr.netmask);
      if (!computed) continue;
      const dedupeKey = `${name}:${computed.sweepCidr}`;
      if (seenKey.has(dedupeKey)) continue;
      seenKey.add(dedupeKey);
      results.push({
        name,
        ip: addr.address,
        netmask: addr.netmask || '255.255.255.0',
        interfaceCidr: computed.interfaceCidr,
        cidr: computed.sweepCidr,
        basePrefix: computed.basePrefix,
        kind,
        isPhysicalWifiOrLan: kind === 'wifi' || kind === 'ethernet',
      });
    }
  }

  return results.sort((a, b) => {
    const pDiff = KIND_PRIORITY[a.kind] - KIND_PRIORITY[b.kind];
    if (pDiff !== 0) return pDiff;
    return a.name.localeCompare(b.name, undefined, { numeric: true });
  });
}

/** Summarizes runtime LAN/Wi-Fi visibility for UI & API callers. */
export function getLanDiscoveryContext(
  interfaces: LanInterfaceSummary[] = detectLocalLanInterfaces()
): LanDiscoveryRuntimeContext {
  const wifiInterfaces = interfaces.filter((i) => i.kind === 'wifi');
  const physicalInterfaces = interfaces.filter((i) => i.isPhysicalWifiOrLan);
  const inManagedCloud = Boolean(
    process.env.K_SERVICE || process.env.CLOUD_RUN_JOB || process.env.KUBERNETES_SERVICE_HOST
  );

  const recommendedSubnets =
    physicalInterfaces.length > 0
      ? Array.from(new Set(physicalInterfaces.map((i) => i.cidr)))
      : interfaces.length > 0
        ? Array.from(new Set(interfaces.map((i) => i.cidr)))
        : COMMON_WIFI_SUBNET_PRESETS.slice(0, 4).map((p) => p.cidr);

  return {
    isCloudOrIsolatedHost: inManagedCloud || physicalInterfaces.length === 0,
    hasPhysicalWifiOrLan: physicalInterfaces.length > 0,
    wifiInterfaceCount: wifiInterfaces.length,
    recommendedSubnets,
    wifiPresets: COMMON_WIFI_SUBNET_PRESETS,
    protocols: ['tcp-445', 'mdns', 'netbios', 'ws-discovery', 'arp'],
  };
}

async function resolveReverseHostname(ip: string): Promise<string> {
  if (!net.isIP(ip)) return ip;
  try {
    const names = await Promise.race([
      dns.promises.reverse(ip),
      new Promise<string[]>((resolve) => setTimeout(() => resolve([]), 300)),
    ]);
    const clean = names?.[0]?.replace(/\.$/, '').trim();
    return clean || ip;
  } catch {
    return ip;
  }
}

async function readLocalArpNeighbors(): Promise<ArpNeighborEntry[]> {
  try {
    const raw = await fs.readFile('/proc/net/arp', 'utf8');
    return parseLinuxArpTable(raw);
  } catch {
    return [];
  }
}

/**
 * Sends a single SMB2 NEGOTIATE frame over TCP to verify whether `host:port` speaks SMB2/SMB3.
 */
export async function probeSmb2Host(
  host: string,
  port = 445,
  timeoutMs = 320,
  discoverySource: SmbDiscoverySource = 'tcp-445'
): Promise<SmbDiscoveredDevice | null> {
  if (isBlockedSmbHost(host) || !isValidSmbPort(port)) return null;

  const startedAt = Date.now();
  return new Promise((resolve) => {
    const socket = new net.Socket();
    const chunks: Buffer[] = [];
    let settled = false;

    const finish = (device: SmbDiscoveredDevice | null) => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch {
        // ignore
      }
      resolve(device);
    };

    const timer = setTimeout(() => finish(null), Math.max(150, timeoutMs));

    socket.once('error', () => {
      clearTimeout(timer);
      finish(null);
    });

    socket.once('connect', () => {
      try {
        socket.write(Buffer.from(buildSmb2NegotiatePacket()));
      } catch {
        clearTimeout(timer);
        finish(null);
      }
    });

    socket.on('data', async (chunk: Buffer) => {
      chunks.push(chunk);
      const combined = Buffer.concat(chunks);
      const parsed = parseSmb2NegotiateResponse(combined);
      if (parsed) {
        clearTimeout(timer);
        const latencyMs = Math.max(1, Date.now() - startedAt);
        const hostname = await resolveReverseHostname(host);
        finish({
          id: `smb_${host}_${port}`,
          ip: net.isIP(host) ? host : '',
          hostname,
          port,
          dialect: parsed.dialect,
          dialectCode: parsed.dialectCode,
          serverGuid: parsed.serverGuid,
          signingEnabled: parsed.signingEnabled,
          signingRequired: parsed.signingRequired,
          latencyMs,
          discoverySource,
          discoveryMethods: [discoverySource],
          suggestedShares: [...DEFAULT_COMMON_SMB_SHARES.slice(0, 5)],
        });
      }
    });

    socket.once('close', () => {
      clearTimeout(timer);
      finish(null);
    });

    socket.connect(port, host);
  });
}

/**
 * Multicast DNS PTR query (`_smb._tcp.local` on 224.0.0.251:5353) bound across local Wi-Fi/LAN adapters
 * with real DNS label/pointer decoding for PTR, SRV, A, and TXT records.
 */
async function scanMdNsSmbResponders(
  localInterfaceIps: string[],
  timeoutMs = 550
): Promise<Map<string, MdnsDiscoveredRecord>> {
  const discoveredByIp = new Map<string, MdnsDiscoveredRecord>();
  return new Promise((resolve) => {
    let socket: dgram.Socket;
    try {
      socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    } catch {
      resolve(discoveredByIp);
      return;
    }

    const timer = setTimeout(() => {
      try {
        socket.close();
      } catch {
        // ignore
      }
      resolve(discoveredByIp);
    }, timeoutMs);

    socket.once('error', () => {
      clearTimeout(timer);
      try {
        socket.close();
      } catch {
        // ignore
      }
      resolve(discoveredByIp);
    });

    socket.on('message', (msg, rinfo) => {
      const parsed = parseMdnsResponsePacket(new Uint8Array(msg), rinfo?.address || '');
      if (!parsed) return;
      const prev = discoveredByIp.get(parsed.ip);
      discoveredByIp.set(parsed.ip, {
        ip: parsed.ip,
        hostname: parsed.hostname || prev?.hostname,
        serviceInstance: parsed.serviceInstance || prev?.serviceInstance,
        port: parsed.port || prev?.port,
        modelHint: parsed.modelHint || prev?.modelHint,
      });
    });

    const smbQuery = Buffer.from(buildMdnsPtrQueryPacket('_smb._tcp.local'));

    socket.bind(0, () => {
      try {
        if (localInterfaceIps.length > 0) {
          for (const ifaceIp of localInterfaceIps) {
            try {
              socket.setMulticastInterface(ifaceIp);
              socket.send(smbQuery, 0, smbQuery.length, 5353, '224.0.0.251');
            } catch {
              // ignore individual interface multicast failure
            }
          }
        } else {
          socket.send(smbQuery, 0, smbQuery.length, 5353, '224.0.0.251');
        }
      } catch {
        clearTimeout(timer);
        try {
          socket.close();
        } catch {
          // ignore
        }
        resolve(discoveredByIp);
      }
    });
  });
}

/**
 * Sends NetBIOS NBSTAT (UDP 137) wildcard queries to subnet broadcasts and/or specific IPs
 * to resolve Windows/Samba/NAS computer names and workgroups on local Wi-Fi.
 */
async function queryNetbiosNodeStatuses(
  targets: string[],
  broadcast: boolean,
  timeoutMs = 380
): Promise<Map<string, NetbiosNodeStatusInfo>> {
  const results = new Map<string, NetbiosNodeStatusInfo>();
  const uniqueTargets = Array.from(new Set(targets.filter(Boolean)));
  if (uniqueTargets.length === 0) return results;

  return new Promise((resolve) => {
    let socket: dgram.Socket;
    try {
      socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    } catch {
      resolve(results);
      return;
    }

    const timer = setTimeout(() => {
      try {
        socket.close();
      } catch {
        // ignore
      }
      resolve(results);
    }, timeoutMs);

    socket.once('error', () => {
      clearTimeout(timer);
      try {
        socket.close();
      } catch {
        // ignore
      }
      resolve(results);
    });

    socket.on('message', (msg, rinfo) => {
      if (!rinfo?.address || isBlockedSmbHost(rinfo.address)) return;
      const parsed = parseNetbiosNodeStatusResponse(new Uint8Array(msg));
      if (parsed) {
        results.set(rinfo.address, parsed);
      }
    });

    const packet = Buffer.from(buildNetbiosNodeStatusPacket());
    socket.bind(0, () => {
      try {
        if (broadcast) {
          try {
            socket.setBroadcast(true);
          } catch {
            // ignore
          }
        }
        for (const ip of uniqueTargets) {
          try {
            socket.send(packet, 0, packet.length, 137, ip);
          } catch {
            // ignore individual send errors
          }
        }
      } catch {
        clearTimeout(timer);
        try {
          socket.close();
        } catch {
          // ignore
        }
        resolve(results);
      }
    });
  });
}

/**
 * Best-effort WS-Discovery multicast probe (`239.255.255.250:3702`) for Windows 10/11 & NAS devices on Wi-Fi.
 */
async function scanWsDiscoveryResponders(
  localInterfaceIps: string[],
  timeoutMs = 450
): Promise<Map<string, { ip: string; hostname?: string; modelHint?: string }>> {
  const discovered = new Map<string, { ip: string; hostname?: string; modelHint?: string }>();
  return new Promise((resolve) => {
    let socket: dgram.Socket;
    try {
      socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    } catch {
      resolve(discovered);
      return;
    }

    const timer = setTimeout(() => {
      try {
        socket.close();
      } catch {
        // ignore
      }
      resolve(discovered);
    }, timeoutMs);

    socket.once('error', () => {
      clearTimeout(timer);
      try {
        socket.close();
      } catch {
        // ignore
      }
      resolve(discovered);
    });

    socket.on('message', (msg, rinfo) => {
      const parsed = parseWsDiscoveryProbeMatch(msg.toString('utf8'), rinfo?.address || '');
      if (parsed) {
        discovered.set(parsed.ip, parsed);
      }
    });

    const probeBuf = Buffer.from(buildWsDiscoveryProbeXml(crypto.randomUUID()), 'utf8');
    socket.bind(0, () => {
      try {
        if (localInterfaceIps.length > 0) {
          for (const ifaceIp of localInterfaceIps) {
            try {
              socket.setMulticastInterface(ifaceIp);
              socket.send(probeBuf, 0, probeBuf.length, 3702, '239.255.255.250');
            } catch {
              // ignore interface error
            }
          }
        } else {
          socket.send(probeBuf, 0, probeBuf.length, 3702, '239.255.255.250');
        }
      } catch {
        clearTimeout(timer);
        try {
          socket.close();
        } catch {
          // ignore
        }
        resolve(discovered);
      }
    });
  });
}

function mergeDiscoveryMethod(
  device: SmbDiscoveredDevice,
  method: SmbDiscoverySource
): void {
  const existing = device.discoveryMethods ? [...device.discoveryMethods] : [device.discoverySource];
  if (!existing.includes(method)) existing.push(method);
  device.discoveryMethods = existing;
}

/**
 * Discovers live SMB2/SMB3 devices across local Wi-Fi / LAN subnets using coordinated:
 * - OS Wi-Fi & Ethernet adapter auto-detection
 * - Linux ARP neighbor cache inspection
 * - Multicast DNS (`_smb._tcp.local`) PTR/SRV/A/TXT resolution
 * - NetBIOS NBSTAT (`UDP 137`) computer/workgroup lookup
 * - WS-Discovery (`UDP 3702`) Windows & NAS detection
 * - Concurrent TCP SMB2/SMB3 Negotiate sweeps (port 445 + optional 139)
 */
export async function discoverLanSmbDevices(options?: {
  subnetCidr?: string;
  subnets?: string[];
  targetHost?: string;
  port?: number;
  includePort139?: boolean;
  includeCommonWifiSubnets?: boolean;
}): Promise<SmbDiscoveryResult> {
  const startedAt = Date.now();
  const interfaces = detectLocalLanInterfaces();
  const runtimeContext = getLanDiscoveryContext(interfaces);
  const port = Number(options?.port || 445);
  const protocolsUsed: string[] = ['tcp-445', 'mdns', 'netbios', 'ws-discovery', 'arp'];
  if (options?.includePort139) protocolsUsed.push('tcp-139');

  // 1. Explicit single host / `.local` probe path
  if (options?.targetHost && options.targetHost.trim()) {
    const validated = assertValidSmbTarget(options.targetHost, port);
    let probed = await probeSmb2Host(validated.host, validated.port, 1200, 'manual');
    if (!probed && options?.includePort139 && validated.port !== 139) {
      probed = await probeSmb2Host(validated.host, 139, 900, 'tcp-139');
    }
    if (probed && net.isIP(validated.host)) {
      const nbMap = await queryNetbiosNodeStatuses([validated.host], false, 350);
      const nb = nbMap.get(validated.host);
      if (nb?.deviceName) {
        probed.netbiosName = nb.deviceName;
        probed.netbiosWorkgroup = nb.workgroup;
        if (probed.hostname === probed.ip) {
          probed.hostname = nb.deviceName;
        }
        mergeDiscoveryMethod(probed, 'netbios');
      }
    }
    return {
      interfaces,
      runtimeContext,
      scannedSubnets: [],
      scannedHostCount: 1,
      protocolsUsed: ['tcp-445', 'netbios'],
      durationMs: Math.max(1, Date.now() - startedAt),
      devices: probed ? [probed] : [],
    };
  }

  // 2. Build bounded target subnet list (prioritizing Wi-Fi & physical Ethernet adapters)
  const targetSubnets: LanInterfaceSummary[] = [];
  const seenCidrs = new Set<string>();

  const pushValidatedSubnet = (
    rawCidr: string,
    meta?: { name: string; ip: string; kind: LanInterfaceKind }
  ) => {
    const parsed = parseLanSubnetCidr(rawCidr);
    if (!parsed) {
      throw new Error(
        'Invalid subnet CIDR. Enter a private IPv4 Wi-Fi/LAN range such as 192.168.1.0/24 or 10.0.0.0/24.'
      );
    }
    if (seenCidrs.has(parsed.cidr)) return;
    seenCidrs.add(parsed.cidr);
    targetSubnets.push({
      name: meta?.name || 'wifi-subnet',
      ip: meta?.ip || '',
      netmask: '255.255.255.0',
      interfaceCidr: parsed.cidr,
      cidr: parsed.cidr,
      basePrefix: parsed.basePrefix,
      kind: meta?.kind || 'wifi',
      isPhysicalWifiOrLan: true,
    });
  };

  if (Array.isArray(options?.subnets) && options.subnets.length > 0) {
    for (const raw of options.subnets.slice(0, 3)) {
      if (typeof raw === 'string' && raw.trim()) {
        pushValidatedSubnet(raw);
      }
    }
  } else if (options?.subnetCidr && options.subnetCidr.trim()) {
    pushValidatedSubnet(options.subnetCidr);
  } else if (interfaces.length > 0) {
    const prioritized = interfaces.filter((i) => i.isPhysicalWifiOrLan);
    const chosen = prioritized.length > 0 ? prioritized : interfaces;
    for (const iface of chosen.slice(0, 3)) {
      seenCidrs.add(iface.cidr);
      targetSubnets.push(iface);
    }
  } else if (options?.includeCommonWifiSubnets) {
    for (const preset of COMMON_WIFI_SUBNET_PRESETS.slice(0, 2)) {
      pushValidatedSubnet(preset.cidr);
    }
  }

  // 3. Fire mDNS, WS-Discovery, NetBIOS broadcast, and ARP neighbor inspection in parallel
  const physicalIps = interfaces.filter((i) => i.isPhysicalWifiOrLan).map((i) => i.ip);
  const broadcastIps = targetSubnets.map((s) => `${s.basePrefix}.255`);

  const [arpNeighbors, mdnsByIp, wsByIp, nbBroadcastByIp] = await Promise.all([
    readLocalArpNeighbors(),
    scanMdNsSmbResponders(physicalIps, 550),
    scanWsDiscoveryResponders(physicalIps, 450),
    queryNetbiosNodeStatuses(broadcastIps, true, 420),
  ]);

  const arpByIp = new Map<string, ArpNeighborEntry>();
  for (const entry of arpNeighbors) {
    arpByIp.set(entry.ip, entry);
  }

  // Build ordered unique candidate IPs to probe via TCP SMB2 Negotiate
  const candidateIpSet = new Set<string>();
  for (const ip of arpByIp.keys()) {
    if (!interfaces.some((i) => i.ip === ip)) candidateIpSet.add(ip);
  }
  for (const ip of mdnsByIp.keys()) candidateIpSet.add(ip);
  for (const ip of wsByIp.keys()) candidateIpSet.add(ip);
  for (const ip of nbBroadcastByIp.keys()) candidateIpSet.add(ip);

  for (const sub of targetSubnets) {
    for (let hostOctet = 1; hostOctet <= 254; hostOctet++) {
      const ip = `${sub.basePrefix}.${hostOctet}`;
      if (sub.ip && ip === sub.ip) continue;
      candidateIpSet.add(ip);
    }
  }

  const candidateIps = Array.from(candidateIpSet);
  const primaryPort = isValidSmbPort(port) ? port : 445;

  const limit = pLimit(48);
  const probes = await Promise.all(
    candidateIps.map((ip) =>
      limit(async () => {
        const direct = await probeSmb2Host(ip, primaryPort, 260, 'tcp-445');
        if (direct) return direct;
        if (options?.includePort139 && primaryPort !== 139) {
          return probeSmb2Host(ip, 139, 260, 'tcp-139');
        }
        return null;
      })
    )
  );

  // Follow up with direct NetBIOS NBSTAT on any live SMB hosts that didn't reply to broadcast
  const missingNbIps = probes
    .filter((d): d is SmbDiscoveredDevice => Boolean(d && d.ip && !nbBroadcastByIp.has(d.ip)))
    .map((d) => d.ip);
  const nbDirectByIp =
    missingNbIps.length > 0 ? await queryNetbiosNodeStatuses(missingNbIps, false, 320) : new Map();

  const deviceByKey = new Map<string, SmbDiscoveredDevice>();
  const interfaceByPrefix = new Map<string, LanInterfaceSummary>();
  for (const iface of interfaces) {
    interfaceByPrefix.set(iface.basePrefix, iface);
  }

  for (const dev of probes) {
    if (!dev) continue;
    const prefix = dev.ip.split('.').slice(0, 3).join('.');
    const matchedIface = interfaceByPrefix.get(prefix);
    const arpEntry = arpByIp.get(dev.ip);
    const mdnsEntry = mdnsByIp.get(dev.ip);
    const wsEntry = wsByIp.get(dev.ip);
    const nbEntry = nbBroadcastByIp.get(dev.ip) || nbDirectByIp.get(dev.ip);

    if (matchedIface) {
      dev.interfaceName = matchedIface.name;
      dev.interfaceKind = matchedIface.kind;
    } else if (arpEntry) {
      dev.interfaceName = arpEntry.interfaceName;
      dev.interfaceKind = arpEntry.interfaceKind;
    }

    if (arpEntry) mergeDiscoveryMethod(dev, 'arp');
    if (nbEntry) {
      dev.netbiosName = nbEntry.deviceName;
      dev.netbiosWorkgroup = nbEntry.workgroup;
      mergeDiscoveryMethod(dev, 'netbios');
    }
    if (wsEntry) {
      if (wsEntry.modelHint && !dev.modelHint) dev.modelHint = wsEntry.modelHint;
      mergeDiscoveryMethod(dev, 'ws-discovery');
    }
    if (mdnsEntry) {
      if (mdnsEntry.modelHint) dev.modelHint = mdnsEntry.modelHint;
      mergeDiscoveryMethod(dev, 'mdns');
    }

    // Choose clearest human-readable device name
    if (mdnsEntry?.hostname && mdnsEntry.hostname !== dev.ip) {
      dev.hostname = mdnsEntry.hostname;
      dev.discoverySource = 'mdns';
    } else if (nbEntry?.deviceName && (!dev.hostname || dev.hostname === dev.ip)) {
      dev.hostname = nbEntry.deviceName;
      dev.discoverySource = 'netbios';
    } else if (wsEntry?.hostname && (!dev.hostname || dev.hostname === dev.ip)) {
      dev.hostname = wsEntry.hostname;
      dev.discoverySource = 'ws-discovery';
    }

    deviceByKey.set(`${dev.ip}:${dev.port}`, dev);
  }

  const devices = Array.from(deviceByKey.values()).sort((a, b) =>
    (a.hostname || a.ip).localeCompare(b.hostname || b.ip, undefined, { numeric: true })
  );

  return {
    interfaces,
    runtimeContext,
    scannedSubnets: targetSubnets.map((s) => s.cidr),
    scannedHostCount: candidateIps.length,
    protocolsUsed,
    durationMs: Math.max(1, Date.now() - startedAt),
    devices,
  };
}

export function formatFriendlySmbError(err: unknown): string {
  if (!err) return 'SMB request failed.';
  const e = err as { code?: string; message?: string; description?: string };
  const code = e.code || '';
  if (code === 'STATUS_LOGON_FAILURE') {
    return 'Authentication failed (STATUS_LOGON_FAILURE). Verify username, password, or leave guest credentials if public sharing is enabled.';
  }
  if (code === 'STATUS_BAD_NETWORK_NAME') {
    return 'SMB share not found on device (STATUS_BAD_NETWORK_NAME). Verify share spelling or probe common shares.';
  }
  if (code === 'STATUS_ACCESS_DENIED') {
    return 'Permission denied for this SMB share or directory (STATUS_ACCESS_DENIED).';
  }
  if (code === 'STATUS_OBJECT_NAME_NOT_FOUND' || code === 'STATUS_OBJECT_PATH_NOT_FOUND') {
    return 'Requested SMB folder or image path was not found on the share.';
  }
  const raw = e.message || String(err);
  if (/ECONNREFUSED/i.test(raw)) {
    return 'Connection refused on SMB port. Confirm file sharing (SMB) is enabled on the target device.';
  }
  if (/ETIMEDOUT|timeout/i.test(raw)) {
    return 'Connection timed out reaching SMB host. Confirm both devices share the same network or VPN.';
  }
  return e.description || raw || 'SMB operation failed.';
}

async function createConnectedSmbClient(creds: {
  host: string;
  port: number;
  domain: string;
  username: string;
  password: string;
}) {
  const client = new smb2.Client(creds.host, {
    port: creds.port,
    connectTimeout: 6500,
    requestTimeout: 20000,
    readableErrors: true,
  });
  // Prevent unhandled EventEmitter error crashes when a remote NAS drops a socket
  client.on('error', () => {
    // Handled via pool eviction / promise rejection
  });

  try {
    const session = await client.authenticate({
      domain: creds.domain || '',
      username: creds.username || 'guest',
      password: creds.password || '',
    });
    return { client, session };
  } catch (err) {
    try {
      await client.close();
    } catch {
      // ignore
    }
    throw err;
  }
}

function schedulePoolIdleClose(handle: PooledSmbHandle): void {
  if (handle.idleTimer) {
    clearTimeout(handle.idleTimer);
    handle.idleTimer = null;
  }
  if (handle.closed || handle.activeOps > 0) return;
  handle.idleTimer = setTimeout(() => {
    if (handle.activeOps === 0) {
      disposePooledSmbConnection(handle.sessionId);
    }
  }, SMB_POOL_IDLE_MS);
  if (typeof handle.idleTimer.unref === 'function') {
    handle.idleTimer.unref();
  }
}

async function getOrCreatePooledSmbConnection(session: SmbStoredSession): Promise<PooledSmbHandle> {
  const pool = getPoolStore();
  const existing = pool.get(session.id);
  if (existing && !existing.closed && existing.client.connected) {
    if (existing.idleTimer) {
      clearTimeout(existing.idleTimer);
      existing.idleTimer = null;
    }
    return existing;
  }
  if (existing) {
    disposePooledSmbConnection(session.id);
  }

  const connecting = getConnectingStore();
  const inFlight = connecting.get(session.id);
  if (inFlight) return inFlight;

  const promise = (async (): Promise<PooledSmbHandle> => {
    const { host, port } = assertValidSmbTarget(session.host, session.port);
    const share = normalizeSmbShareName(session.share);
    const { client, session: smbSession } = await createConnectedSmbClient({
      host,
      port,
      domain: session.domain,
      username: session.username,
      password: session.password,
    });
    let tree: PooledSmbHandle['tree'];
    try {
      tree = await smbSession.connectTree(share);
    } catch (err) {
      try {
        await client.close();
      } catch {
        // ignore
      }
      throw err;
    }

    const handle: PooledSmbHandle = {
      sessionId: session.id,
      client,
      session: smbSession,
      tree,
      limit: pLimit(SMB_POOL_MAX_OPS),
      activeOps: 0,
      closed: false,
      idleTimer: null,
    };
    client.on('error', () => {
      handle.closed = true;
      if (pool.get(session.id) === handle) {
        pool.delete(session.id);
      }
    });
    pool.set(session.id, handle);
    return handle;
  })().finally(() => {
    connecting.delete(session.id);
  });

  connecting.set(session.id, promise);
  return promise;
}

function isRetryableSmbConnectionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string };
  const msg = `${e.code || ''} ${e.message || ''}`;
  return /client_closed|not_connected|ECONNRESET|EPIPE|ETIMEDOUT|request_timeout|STATUS_USER_SESSION_DELETED|STATUS_NETWORK_NAME_DELETED/i.test(
    msg
  );
}

async function withPooledSmbTree<T>(
  session: SmbStoredSession,
  fn: (tree: PooledSmbHandle['tree'], handle: PooledSmbHandle) => Promise<T>
): Promise<T> {
  const runOnce = async (): Promise<T> => {
    const handle = await getOrCreatePooledSmbConnection(session);
    return handle.limit(async () => {
      if (handle.closed) throw new Error('client_closed');
      handle.activeOps++;
      if (handle.idleTimer) {
        clearTimeout(handle.idleTimer);
        handle.idleTimer = null;
      }
      try {
        return await fn(handle.tree, handle);
      } finally {
        handle.activeOps = Math.max(0, handle.activeOps - 1);
        schedulePoolIdleClose(handle);
      }
    });
  };

  try {
    return await runOnce();
  } catch (err) {
    if (isRetryableSmbConnectionError(err)) {
      disposePooledSmbConnection(session.id);
      return await runOnce();
    }
    throw err;
  }
}

/**
 * Probes a list of candidate SMB share names on a host to see which shares are mounted & readable.
 */
export async function probeSmbShares(params: {
  host: string;
  port?: number;
  domain?: string;
  username?: string;
  password?: string;
  candidateShares?: string[];
}): Promise<SmbShareProbeResult[]> {
  const { host, port } = assertValidSmbTarget(params.host, params.port ?? 445);
  const candidates = Array.from(
    new Set(
      (params.candidateShares && params.candidateShares.length > 0
        ? params.candidateShares
        : [...DEFAULT_COMMON_SMB_SHARES]
      )
        .map((s) => {
          try {
            return normalizeSmbShareName(s);
          } catch {
            return '';
          }
        })
        .filter(Boolean)
    )
  ).slice(0, 20);

  const { client, session } = await createConnectedSmbClient({
    host,
    port,
    domain: (params.domain || '').trim(),
    username: (params.username || '').trim() || 'guest',
    password: params.password || '',
  });

  const results: SmbShareProbeResult[] = [];
  try {
    for (const shareName of candidates) {
      try {
        const tree = await session.connectTree(shareName);
        let entries: RawSmbDirectoryEntry[] = [];
        try {
          const paged = await readAllSmbDirectoryEntries(tree as unknown as SmbTreeDirectoryReader, '');
          entries = paged.entries;
        } catch (dirErr) {
          if (!isEmptySmbDirectoryError(dirErr)) throw dirErr;
        }
        const classified = classifySmbDirectoryEntries(entries);
        try {
          await tree.disconnect();
        } catch {
          // ignore
        }
        results.push({
          share: shareName,
          accessible: true,
          sampleImageCount: classified.imageCount,
          sampleFolderCount: classified.folderCount,
        });
      } catch (err) {
        results.push({
          share: shareName,
          accessible: false,
          sampleImageCount: 0,
          sampleFolderCount: 0,
          error: formatFriendlySmbError(err),
        });
      }
    }
  } finally {
    try {
      await client.close();
    } catch {
      // ignore
    }
  }

  return results;
}

/**
 * Walks an SMB tree in **Breadth-First Search (BFS)** order with bounded concurrency and
 * multi-page `QueryDirectory` enumeration so ALL top-level folders, nested subfolders,
 * empty folders, non-image files, and huge directories are discovered accurately without
 * stopping early after the first 2 busy folders.
 */
export async function walkSmbDirectoryTree(
  tree: SmbTreeDirectoryReader,
  startSubPath = '',
  options: {
    recursive?: boolean;
    maxImages?: number;
    maxDirs?: number;
    maxOtherFiles?: number;
    includeOtherFiles?: boolean;
    concurrency?: number;
  } = {}
): Promise<{
  items: SmbRemoteImageRecord[];
  otherFiles: SmbRemoteFileRecord[];
  folders: SmbRemoteFolderRecord[];
  scannedDirs: number;
  totalFolders: number;
  truncated: boolean;
  foldersTruncated: boolean;
}> {
  const recursive = options.recursive ?? true;
  const includeOtherFiles = options.includeOtherFiles ?? true;
  const maxImages = Math.max(
    1,
    Math.min(HARD_CAP_SMB_MAX_IMAGES, Number(options.maxImages || DEFAULT_SMB_MAX_IMAGES))
  );
  const maxDirs = Math.max(
    1,
    Math.min(HARD_CAP_SMB_MAX_DIRS, Number(options.maxDirs || DEFAULT_SMB_MAX_DIRS))
  );
  const maxOtherFiles = Math.max(
    0,
    Math.min(
      HARD_CAP_SMB_MAX_OTHER_FILES,
      Number(options.maxOtherFiles ?? DEFAULT_SMB_MAX_OTHER_FILES)
    )
  );
  const concurrency = Math.max(
    1,
    Math.min(6, Number(options.concurrency || (typeof tree.request === 'function' ? SMB_DIR_WALK_CONCURRENCY : 1)))
  );

  const collected: SmbRemoteImageRecord[] = [];
  const collectedOtherFiles: SmbRemoteFileRecord[] = [];
  const folders: SmbRemoteFolderRecord[] = [];
  const visitedDirs = new Set<string>();
  const cleanStart = (startSubPath || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  let scannedDirs = 0;
  let truncated = false;
  let foldersTruncated = false;

  const queue: string[] = [cleanStart];
  visitedDirs.add(cleanStart.toLowerCase());
  const limit = pLimit(concurrency);

  while (queue.length > 0) {
    if (scannedDirs >= maxDirs) {
      foldersTruncated = true;
      truncated = true;
      break;
    }

    // Drain current BFS level in bounded parallel batches so all sibling folders are visited fairly
    const remainingDirBudget = maxDirs - scannedDirs;
    const batch = queue.splice(0, Math.min(queue.length, remainingDirBudget));
    if (queue.length > 0 && batch.length >= remainingDirBudget) {
      foldersTruncated = true;
      truncated = true;
    }

    const levelResults = await Promise.all(
      batch.map((currentRelPath) =>
        limit(async () => {
          scannedDirs++;
          const smbDirArg = currentRelPath ? currentRelPath.replace(/\//g, '\\') : '';
          let entries: RawSmbDirectoryEntry[] = [];
          let dirReadTruncated = false;
          let skipped = false;
          let errorText: string | undefined;

          try {
            const res = await readAllSmbDirectoryEntries(tree, smbDirArg);
            entries = res.entries;
            dirReadTruncated = res.truncated;
          } catch (dirErr) {
            if (!isEmptySmbDirectoryError(dirErr)) {
              skipped = true;
              errorText = formatFriendlySmbError(dirErr);
            }
          }

          return {
            currentRelPath,
            entries,
            dirReadTruncated,
            skipped,
            errorText,
          };
        })
      )
    );

    const nextLevelDirs: string[] = [];

    for (const dirRes of levelResults) {
      const { currentRelPath, entries, dirReadTruncated, skipped, errorText } = dirRes;
      const slashIdx = currentRelPath.lastIndexOf('/');
      const folderName = currentRelPath
        ? slashIdx === -1
          ? currentRelPath
          : currentRelPath.slice(slashIdx + 1)
        : '';
      const parentPath = currentRelPath
        ? slashIdx === -1
          ? ''
          : currentRelPath.slice(0, slashIdx)
        : '';

      if (skipped) {
        if (currentRelPath) {
          folders.push({
            path: currentRelPath,
            name: folderName,
            parentPath,
            directImageCount: 0,
            directOtherFileCount: 0,
            directSubfolderCount: 0,
            directBytes: 0,
            skipped: true,
            error: errorText,
          });
        }
        continue;
      }

      const remainingImages = Math.max(0, maxImages - collected.length);
      const remainingOther = includeOtherFiles
        ? Math.max(0, maxOtherFiles - collectedOtherFiles.length)
        : 0;

      // Classify with full remaining count; even when remainingImages is 0, keep accurate counts,
      // folder structure, and up to 4 cover paths per folder!
      const classified = classifySmbDirectoryEntries(
        entries,
        currentRelPath,
        remainingImages,
        Date.now(),
        remainingOther
      );

      if (classified.images.length > 0) {
        collected.push(...classified.images);
      }
      if (includeOtherFiles && classified.otherFiles.length > 0) {
        collectedOtherFiles.push(...classified.otherFiles);
      }
      if (classified.truncated || dirReadTruncated) {
        truncated = true;
      }

      // Preserve up to 4 IMAGE cover paths per folder (never videos/audio) even when global maxImages was already reached
      let coverPaths: string[] | undefined;
      const directImageCovers = classified.images.filter(
        (img) => !img.mediaKind || img.mediaKind === 'image'
      );
      if (directImageCovers.length > 0) {
        coverPaths = directImageCovers.slice(0, 4).map((img) => img.relativePath);
      } else if (classified.imageCount > 0 && remainingImages === 0) {
        const previewOnly = classifySmbDirectoryEntries(entries, currentRelPath, 16, Date.now(), 0);
        const imageOnlyCovers = previewOnly.images.filter(
          (img) => !img.mediaKind || img.mediaKind === 'image'
        );
        if (imageOnlyCovers.length > 0) {
          coverPaths = imageOnlyCovers.slice(0, 4).map((img) => img.relativePath);
        }
      }

      if (currentRelPath) {
        folders.push({
          path: currentRelPath,
          name: folderName,
          parentPath,
          directImageCount: classified.imageCount,
          directOtherFileCount: classified.otherFileCount,
          directSubfolderCount: classified.folderCount,
          directBytes: classified.totalFileBytes,
          truncated: classified.truncated || dirReadTruncated || undefined,
          ...(coverPaths && coverPaths.length > 0 ? { coverPaths } : {}),
        });
      }

      if (recursive) {
        for (const childDir of classified.childDirs) {
          const key = childDir.toLowerCase();
          if (visitedDirs.has(key)) continue;
          visitedDirs.add(key);
          nextLevelDirs.push(childDir);
        }
      }
    }

    if (nextLevelDirs.length > 0) {
      queue.push(...nextLevelDirs);
    }
  }

  return {
    items: collected,
    otherFiles: collectedOtherFiles,
    folders,
    scannedDirs,
    totalFolders: folders.length,
    truncated,
    foldersTruncated,
  };
}

/**
 * Connects to an SMB2/SMB3 share, walks ALL folders & subfolders in BFS order with paginated
 * `QueryDirectory` enumeration, and returns gallery metadata paired with an opaque `sessionId`.
 */
export async function browseSmbShareImages(params: {
  sessionId?: string;
  host?: string;
  port?: number;
  share?: string;
  subPath?: string;
  domain?: string;
  username?: string;
  password?: string;
  recursive?: boolean;
  maxImages?: number;
  maxDirs?: number;
  maxOtherFiles?: number;
  includeOtherFiles?: boolean;
}): Promise<SmbBrowseResult> {
  const existing = params.sessionId ? getSmbSession(params.sessionId) : null;
  const rawHost = (params.host || existing?.host || '').trim();
  const rawPort = Number(params.port || existing?.port || 445);
  const { host, port } = assertValidSmbTarget(rawHost, rawPort);

  const share = normalizeSmbShareName(params.share || existing?.share || '');
  if (!share) {
    throw new Error('SMB Share name is required (for example: Photos, Pictures, or Shared).');
  }

  const subPath = normalizeSmbSubPath(params.subPath || '');
  const domain = (params.domain ?? existing?.domain ?? '').trim();
  const username = (params.username ?? existing?.username ?? '').trim() || 'guest';
  const password = params.password !== undefined ? params.password : existing?.password || '';

  const recursive = params.recursive ?? true;
  const maxImages = Math.max(
    1,
    Math.min(HARD_CAP_SMB_MAX_IMAGES, Number(params.maxImages || DEFAULT_SMB_MAX_IMAGES))
  );
  const maxDirs = Math.max(
    1,
    Math.min(HARD_CAP_SMB_MAX_DIRS, Number(params.maxDirs || DEFAULT_SMB_MAX_DIRS))
  );
  const includeOtherFiles = params.includeOtherFiles ?? true;

  const { client, session } = await createConnectedSmbClient({
    host,
    port,
    domain,
    username,
    password,
  });

  let collected: SmbRemoteImageRecord[] = [];
  let otherFiles: SmbRemoteFileRecord[] = [];
  let folders: SmbRemoteFolderRecord[] = [];
  let scannedDirs = 0;
  let totalFolders = 0;
  let truncated = false;
  let foldersTruncated = false;

  try {
    const tree = await session.connectTree(share);
    const walked = await walkSmbDirectoryTree(
      tree as unknown as SmbTreeDirectoryReader,
      subPath,
      {
        recursive,
        maxImages,
        maxDirs,
        maxOtherFiles: params.maxOtherFiles,
        includeOtherFiles,
      }
    );
    collected = walked.items;
    otherFiles = walked.otherFiles;
    folders = walked.folders;
    scannedDirs = walked.scannedDirs;
    totalFolders = walked.totalFolders;
    truncated = walked.truncated;
    foldersTruncated = walked.foldersTruncated;

    try {
      await tree.disconnect();
    } catch {
      // ignore
    }
  } finally {
    try {
      await client.close();
    } catch {
      // ignore
    }
  }

  const activeSessionId = createOrUpdateSmbSession({
    sessionId: existing?.id,
    host,
    port,
    domain,
    username,
    password,
    share,
  });

  return {
    sessionId: activeSessionId,
    host,
    port,
    share,
    subPath,
    scannedDirs,
    totalFolders,
    truncated,
    foldersTruncated,
    items: collected,
    folders,
    otherFiles,
  };
}

const MIME_BY_EXT: Record<string, string> = {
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

/**
 * Opens an SMB file handle ONCE (eliminating `tree.stats()`'s handle leak) and reads
 * authoritative size and last-modified metadata directly from the `Create` response.
 */
async function openSmbFileForRead(
  tree: PooledSmbHandle['tree'],
  smbFilePath: string
): Promise<SmbOpenFileMetadata> {
  const pathBuf = Buffer.from(smbFilePath.replace(/\//g, '\\'), 'ucs2');
  const openRes = await tree.request(
    { type: SMB2_CMD_CREATE },
    {
      buffer: pathBuf,
      desiredAccess: SMB2_ACCESS_READ_LIST,
      fileAttributes: SMB2_FILE_ATTR_NORMAL,
      shareAccess: SMB2_SHARE_ACCESS_ALL,
      createDisposition: SMB2_CREATE_DISP_OPEN,
      createOptions: 0,
      nameOffset: 0x0078,
      createContextsOffset: 0x007a + pathBuf.length,
    }
  );
  const fileId = String(openRes.body?.fileId || '');
  if (!fileId) {
    throw new Error('Failed to open SMB file handle.');
  }
  const fileSize = Math.max(0, Number(openRes.body?.endOfFile || 0));
  const lastModified = filetimeToUnixMs(openRes.body?.lastWriteTime);
  return { fileId, fileSize, lastModified };
}

async function closeSmbFileHandle(tree: PooledSmbHandle['tree'], fileId: string): Promise<void> {
  if (!fileId) return;
  try {
    await tree.request({ type: SMB2_CMD_CLOSE }, { fileId });
  } catch {
    // ignore close error
  }
}

async function readSingleSmbChunk(
  tree: { request: (h: Record<string, unknown>, b: Record<string, unknown>) => Promise<{ body?: Record<string, unknown> }> },
  fileId: string,
  offset: number,
  length: number
): Promise<Buffer> {
  const collected: Buffer[] = [];
  let remaining = length;
  let cursor = offset;

  while (remaining > 0) {
    const lengthBuf = Buffer.allocUnsafe(4);
    lengthBuf.writeUInt32LE(remaining, 0);
    const offsetBuf = Buffer.allocUnsafe(8);
    offsetBuf.writeBigUInt64LE(BigInt(cursor), 0);

    const res = await tree.request(
      { type: SMB2_CMD_READ },
      {
        fileId,
        length: lengthBuf,
        offset: offsetBuf,
      }
    );
    const chunk = Buffer.isBuffer(res.body?.buffer)
      ? res.body.buffer
      : Buffer.from((res.body?.buffer as Uint8Array) || []);
    if (chunk.byteLength === 0) break;
    collected.push(chunk);
    cursor += chunk.byteLength;
    remaining -= chunk.byteLength;
  }

  return collected.length === 1 ? collected[0] : Buffer.concat(collected);
}

/**
 * Pipelines up to `pipelineWidth` concurrent 64 KB SMB2 `Read` requests (`creditCharge: 1`)
 * in strict byte order for dramatically higher throughput on large images & files.
 */
export async function readSmbFileRangePipelined(
  tree: { request: (h: Record<string, unknown>, b: Record<string, unknown>) => Promise<{ body?: Record<string, unknown> }> },
  fileId: string,
  fileSize: number,
  options: {
    startOffset?: number;
    endOffset?: number;
    chunkSize?: number;
    pipelineWidth?: number;
    onChunk: (chunk: Buffer, offset: number) => Promise<void> | void;
    shouldCancel?: () => boolean;
  }
): Promise<void> {
  const chunkSize = Math.max(4096, Math.min(SMB_READ_CHUNK_BYTES, options.chunkSize || SMB_READ_CHUNK_BYTES));
  const pipelineWidth = Math.max(1, Math.min(12, options.pipelineWidth || SMB_READ_PIPELINE));
  const start = Math.max(0, options.startOffset || 0);
  const end = Math.min(fileSize, options.endOffset ?? fileSize);

  let cursor = start;
  while (cursor < end) {
    if (options.shouldCancel?.()) return;
    const windowTasks: Array<{ offset: number; promise: Promise<Buffer> }> = [];
    for (let i = 0; i < pipelineWidth && cursor < end; i++) {
      const offset = cursor;
      const len = Math.min(chunkSize, end - offset);
      cursor += len;
      windowTasks.push({
        offset,
        promise: readSingleSmbChunk(tree, fileId, offset, len),
      });
    }

    const buffers = await Promise.all(windowTasks.map((t) => t.promise));
    for (let i = 0; i < buffers.length; i++) {
      if (options.shouldCancel?.()) return;
      const buf = buffers[i];
      if (buf.byteLength === 0) return;
      await options.onChunk(buf, windowTasks[i].offset);
    }
  }
}

async function readFullSmbBufferPipelined(
  tree: PooledSmbHandle['tree'],
  fileId: string,
  fileSize: number
): Promise<Buffer> {
  if (fileSize === 0) return Buffer.alloc(0);
  const out = Buffer.allocUnsafe(fileSize);
  let written = 0;
  await readSmbFileRangePipelined(
    tree as unknown as {
      request: (h: Record<string, unknown>, b: Record<string, unknown>) => Promise<{ body?: Record<string, unknown> }>;
    },
    fileId,
    fileSize,
    {
      onChunk(chunk, offset) {
        chunk.copy(out, offset);
        written = Math.max(written, offset + chunk.byteLength);
      },
    }
  );
  return written === fileSize ? out : out.subarray(0, written);
}

/**
 * Streams a single validated image file from an active opaque SMB session using a pooled
 * connection, pipelined 64 KB reads, and an LRU WebP thumbnail cache.
 */
export async function readSmbShareImage(params: {
  sessionId: string;
  relativePath: string;
  thumbnail?: boolean;
}): Promise<{ buffer: Buffer; contentType: string; etag: string }> {
  const session = getSmbSession(params.sessionId);
  if (!session) {
    const err = new Error('SMB gallery session has expired or is invalid. Reconnect to your share.');
    (err as Error & { statusCode?: number }).statusCode = 401;
    throw err;
  }

  const safePath = normalizeSmbSubPath(params.relativePath);
  if (!safePath || isHiddenOrSystemSmbPath(safePath) || !isSupportedGalleryImageFile({ name: safePath })) {
    const err = new Error('Unsupported or invalid SMB image path.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  const ext = path.extname(safePath).toLowerCase();
  const rawMime = MIME_BY_EXT[ext] || 'application/octet-stream';
  const isVectorOrAnimated = ext === '.svg' || ext === '.gif' || ext === '.ico';
  const thumbCache = getThumbnailCache();

  return withPooledSmbTree(session, async (tree) => {
    const smbFilePath = safePath.replace(/\//g, '\\');
    const meta = await openSmbFileForRead(tree, smbFilePath);
    try {
      const capBytes = params.thumbnail ? MAX_SMB_THUMB_SOURCE_BYTES : MAX_SMB_BUFFER_IMAGE_BYTES;
      if (meta.fileSize > capBytes) {
        const err = new Error(
          `SMB image exceeds ${Math.round(capBytes / (1024 * 1024))} MB processing cap.`
        );
        (err as Error & { statusCode?: number }).statusCode = 413;
        throw err;
      }

      const thumbCacheKey = `${session.id}|${safePath}|${meta.fileSize}|${meta.lastModified}`;
      if (params.thumbnail && !isVectorOrAnimated) {
        const cached = thumbCache.get(thumbCacheKey);
        if (cached) {
          return {
            buffer: cached.buffer,
            contentType: cached.contentType,
            etag: cached.etag,
          };
        }
      }

      const rawBuf = await readFullSmbBufferPipelined(tree, meta.fileId, meta.fileSize);

      if (params.thumbnail && !isVectorOrAnimated) {
        try {
          const thumbBuf = await sharp(rawBuf, {
            animated: false,
            sequentialRead: true,
            failOn: 'none',
            limitInputPixels: 268_402_689,
          })
            .rotate()
            .resize({
              width: 640,
              height: 640,
              fit: 'inside',
              withoutEnlargement: true,
            })
            .webp({ quality: 80 })
            .toBuffer();

          const etag = `"smb-t-${crypto.createHash('sha1').update(thumbBuf).digest('hex').slice(0, 16)}"`;
          thumbCache.set(thumbCacheKey, {
            buffer: thumbBuf,
            contentType: 'image/webp',
            etag,
            byteLength: thumbBuf.byteLength,
          });
          return { buffer: thumbBuf, contentType: 'image/webp', etag };
        } catch {
          // Fallback cleanly to original bytes if sharp cannot decode this exotic image variant
        }
      }

      const etag = `"smb-f-${crypto
        .createHash('sha1')
        .update(`${safePath}|${meta.fileSize}|${meta.lastModified}`)
        .digest('hex')
        .slice(0, 16)}"`;
      return { buffer: rawBuf, contentType: rawMime, etag };
    } finally {
      await closeSmbFileHandle(tree, meta.fileId);
    }
  });
}

/**
 * Opens a zero-RAM streaming reader for full-resolution images OR regular non-image SMB files
 * (forced strictly to `application/octet-stream` + attachment for non-image files).
 * Supports files up to 2 GB cleanly using pipelined 64 KB SMB2 reads.
 */
export async function openSmbFileStream(params: {
  sessionId: string;
  relativePath: string;
  allowNonImageDownload?: boolean;
  ifNoneMatch?: string | null;
  rangeHeader?: string | null;
}): Promise<
  | { notModified: true; etag: string }
  | { rangeInvalid: true; totalSize: number; etag: string }
  | {
      notModified: false;
      rangeInvalid?: false;
      stream: ReadableStream<Uint8Array>;
      contentType: string;
      contentLength: number;
      totalSize: number;
      isPartial: boolean;
      rangeStart: number;
      rangeEnd: number;
      etag: string;
      filename: string;
      isImage: boolean;
      isMedia: boolean;
    }
> {
  const session = getSmbSession(params.sessionId);
  if (!session) {
    const err = new Error('SMB gallery session has expired or is invalid. Reconnect to your share.');
    (err as Error & { statusCode?: number }).statusCode = 401;
    throw err;
  }

  const safePath = normalizeSmbSubPath(params.relativePath);
  if (!safePath || isHiddenOrSystemSmbPath(safePath)) {
    const err = new Error('Unsupported or invalid SMB file path.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  const isImage = isSupportedGalleryImageFile({ name: safePath });
  const isMedia = isSupportedGalleryMediaFile({ name: safePath });
  if (!isMedia && !params.allowNonImageDownload) {
    const err = new Error('Unsupported or invalid SMB media path.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  const smbFilePath = safePath.replace(/\//g, '\\');
  const openWithRetry = async () => {
    const attempt = async () => {
      const h = await getOrCreatePooledSmbConnection(session);
      h.activeOps++;
      if (h.idleTimer) {
        clearTimeout(h.idleTimer);
        h.idleTimer = null;
      }
      try {
        const opened = await h.limit(() => openSmbFileForRead(h.tree, smbFilePath));
        return { handle: h, meta: opened };
      } catch (err) {
        h.activeOps = Math.max(0, h.activeOps - 1);
        schedulePoolIdleClose(h);
        throw err;
      }
    };

    try {
      return await attempt();
    } catch (err) {
      if (isRetryableSmbConnectionError(err)) {
        disposePooledSmbConnection(session.id);
        return await attempt();
      }
      throw err;
    }
  };

  const { handle, meta } = await openWithRetry();

  const releaseHandle = async () => {
    await closeSmbFileHandle(handle.tree, meta.fileId);
    handle.activeOps = Math.max(0, handle.activeOps - 1);
    schedulePoolIdleClose(handle);
  };

  if (meta.fileSize > MAX_SMB_STREAM_BYTES) {
    await releaseHandle();
    const err = new Error('SMB file exceeds 2 GB streaming limit.');
    (err as Error & { statusCode?: number }).statusCode = 413;
    throw err;
  }

  const etag = `"smb-s-${crypto
    .createHash('sha1')
    .update(`${safePath}|${meta.fileSize}|${meta.lastModified}`)
    .digest('hex')
    .slice(0, 16)}"`;

  if (params.ifNoneMatch && params.ifNoneMatch === etag && !params.rangeHeader) {
    await releaseHandle();
    return { notModified: true, etag };
  }

  const parsedRange = parseHttpByteRange(params.rangeHeader, meta.fileSize);
  if (parsedRange.kind === 'invalid') {
    await releaseHandle();
    return { rangeInvalid: true, totalSize: meta.fileSize, etag };
  }

  const isPartial = parsedRange.kind === 'range';
  const rangeStart = isPartial ? parsedRange.start : 0;
  const rangeEnd = isPartial ? parsedRange.end : Math.max(0, meta.fileSize - 1);
  const contentLength = isPartial ? parsedRange.contentLength : meta.fileSize;

  const ext = path.extname(safePath).toLowerCase();
  const resolvedMediaMime = isImage
    ? MIME_BY_EXT[ext] || getMediaMimeTypeByFilename(safePath)
    : getMediaMimeTypeByFilename(safePath);
  const contentType = isMedia ? resolvedMediaMime : 'application/octet-stream';
  const mediaKind = isMedia ? getGalleryMediaKind({ name: safePath }) : 'image';
  const filename = path.posix.basename(safePath).replace(/[\r\n"\\]/g, '_');

  let cancelled = false;
  let started = false;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      if (started) return;
      started = true;
      void (async () => {
        try {
          if (meta.fileSize > 0 && contentLength > 0) {
            await readSmbFileRangePipelined(
              handle.tree as unknown as {
                request: (
                  h: Record<string, unknown>,
                  b: Record<string, unknown>
                ) => Promise<{ body?: Record<string, unknown> }>;
              },
              meta.fileId,
              meta.fileSize,
              {
                startOffset: rangeStart,
                endOffset: rangeEnd + 1,
                pipelineWidth: mediaKind === 'image' ? SMB_READ_PIPELINE : 4,
                shouldCancel: () => cancelled || handle.closed,
                onChunk(chunk) {
                  if (cancelled) return;
                  controller.enqueue(new Uint8Array(chunk));
                },
              }
            );
          }
          if (!cancelled) controller.close();
        } catch (err) {
          if (!cancelled) {
            if (isRetryableSmbConnectionError(err)) {
              disposePooledSmbConnection(session.id);
            }
            controller.error(err);
          }
        } finally {
          await releaseHandle();
        }
      })();
    },
    cancel() {
      cancelled = true;
    },
  });

  return {
    notModified: false,
    stream,
    contentType,
    contentLength,
    totalSize: meta.fileSize,
    isPartial,
    rangeStart,
    rangeEnd,
    etag,
    filename,
    isImage,
    isMedia,
  };
}
