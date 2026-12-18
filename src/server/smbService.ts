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
  buildMdnsPtrQueryPacket,
  buildNetbiosNodeStatusPacket,
  buildSmb2NegotiatePacket,
  buildWsDiscoveryProbeXml,
  classifyNetworkInterfaceKind,
  classifySmbDirectoryEntries,
  computeSweepCidrFromIpAndMask,
  isBlockedSmbHost,
  isValidSmbPort,
  normalizeSmbShareName,
  normalizeSmbSubPath,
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
  type SmbRemoteImageRecord,
  type SmbShareProbeResult,
  type WifiSubnetPreset,
} from '../utils/smbGalleryLogic.ts';
import { isSupportedGalleryImageFile } from '../utils/folderGalleryLogic.ts';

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
  truncated: boolean;
  items: SmbRemoteImageRecord[];
}

const SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes sliding idle expiration
const MAX_SESSIONS = 64;
const MAX_SMB_READ_BYTES = 48 * 1024 * 1024; // 48 MB single-image cap
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface SmbTreeDirectoryReader {
  readDirectory: (dirPath?: string) => Promise<RawSmbDirectoryEntry[]>;
}

function isEmptySmbDirectoryError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; header?: { status?: number }; message?: string };
  const status = e.header?.status;
  // SMB2 STATUS_NO_MORE_FILES (0x80000006) or STATUS_NO_SUCH_FILE (0xC000000F)
  if (status === 0x80000006 || status === 0xc000000f) return true;
  const codeOrMsg = `${e.code || ''} ${e.message || ''}`;
  return /STATUS_NO_MORE_FILES|STATUS_NO_SUCH_FILE/i.test(codeOrMsg);
}

type GlobalSmbSessionStore = typeof globalThis & {
  __framevaultSmbSessions?: Map<string, SmbStoredSession>;
};

function getSessionStore(): Map<string, SmbStoredSession> {
  const g = globalThis as GlobalSmbSessionStore;
  if (!g.__framevaultSmbSessions) {
    g.__framevaultSmbSessions = new Map();
  }
  return g.__framevaultSmbSessions;
}

export function cleanupExpiredSmbSessions(now = Date.now()): void {
  const store = getSessionStore();
  for (const [id, session] of store.entries()) {
    if (now - session.lastUsedAt > SESSION_TTL_MS) {
      store.delete(id);
    }
  }
  while (store.size > MAX_SESSIONS) {
    const oldest = store.keys().next().value;
    if (!oldest) break;
    store.delete(oldest);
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
    connectTimeout: 5500,
    requestTimeout: 12000,
    readableErrors: true,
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
          entries = (await tree.readDirectory('')) as RawSmbDirectoryEntry[];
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
 * Recursively walks an already-connected SMB tree starting at `startSubPath`, normalizing
 * `@miguel-cagide/smb2`'s `./`-prefixed directory entry names while filtering dotfiles and system folders.
 */
export async function walkSmbDirectoryTree(
  tree: SmbTreeDirectoryReader,
  startSubPath = '',
  options: {
    recursive?: boolean;
    maxImages?: number;
    maxDirs?: number;
  } = {}
): Promise<{
  items: SmbRemoteImageRecord[];
  scannedDirs: number;
  truncated: boolean;
}> {
  const recursive = options.recursive ?? true;
  const maxImages = Math.max(1, Math.min(800, Number(options.maxImages || 300)));
  const maxDirs = Math.max(1, Number(options.maxDirs || 120));

  const collected: SmbRemoteImageRecord[] = [];
  let scannedDirs = 0;
  let truncated = false;

  const walkDir = async (currentRelPath: string) => {
    if (collected.length >= maxImages || scannedDirs >= maxDirs) {
      truncated = true;
      return;
    }
    scannedDirs++;
    const smbDirArg = currentRelPath ? currentRelPath.replace(/\//g, '\\') : '';

    let entries: RawSmbDirectoryEntry[] = [];
    try {
      entries = (await tree.readDirectory(smbDirArg)) as RawSmbDirectoryEntry[];
    } catch (dirErr) {
      if (!isEmptySmbDirectoryError(dirErr)) throw dirErr;
    }

    const classified = classifySmbDirectoryEntries(
      entries,
      currentRelPath,
      Math.max(0, maxImages - collected.length)
    );
    collected.push(...classified.images);
    if (classified.truncated) {
      truncated = true;
    }

    if (!recursive) return;

    for (const childDir of classified.childDirs) {
      if (collected.length >= maxImages || scannedDirs >= maxDirs) {
        truncated = true;
        break;
      }
      try {
        await walkDir(childDir);
      } catch {
        // Skip inaccessible subfolders without failing the entire share browse
      }
    }
  };

  await walkDir(startSubPath);

  return {
    items: collected,
    scannedDirs,
    truncated,
  };
}

/**
 * Connects to an SMB2/SMB3 share, walks image directories safely, and returns gallery metadata
 * paired with an opaque ephemeral `sessionId` for credential-free streaming.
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
  const maxImages = Math.max(1, Math.min(800, Number(params.maxImages || 300)));

  const { client, session } = await createConnectedSmbClient({
    host,
    port,
    domain,
    username,
    password,
  });

  let collected: SmbRemoteImageRecord[] = [];
  let scannedDirs = 0;
  let truncated = false;

  try {
    const tree = await session.connectTree(share);
    const walked = await walkSmbDirectoryTree(
      tree as unknown as SmbTreeDirectoryReader,
      subPath,
      { recursive, maxImages, maxDirs: 120 }
    );
    collected = walked.items;
    scannedDirs = walked.scannedDirs;
    truncated = walked.truncated;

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
    truncated,
    items: collected,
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

/**
 * Streams a single validated image file from an active opaque SMB session,
 * optionally transcoding to a crisp <=640px WebP thumbnail for responsive gallery scrolling.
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
  if (!safePath || !isSupportedGalleryImageFile({ name: safePath })) {
    const err = new Error('Unsupported or invalid SMB image path.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  const { host, port } = assertValidSmbTarget(session.host, session.port);
  const share = normalizeSmbShareName(session.share);
  const { client, session: smbSession } = await createConnectedSmbClient({
    host,
    port,
    domain: session.domain,
    username: session.username,
    password: session.password,
  });

  try {
    const tree = await smbSession.connectTree(share);
    const smbFilePath = safePath.replace(/\//g, '\\');

    try {
      const stats = await tree.stats(smbFilePath);
      if (Number(stats?.endOfFile || 0) > MAX_SMB_READ_BYTES) {
        const err = new Error('SMB image exceeds 48 MB single-file streaming cap.');
        (err as Error & { statusCode?: number }).statusCode = 413;
        throw err;
      }
    } catch (statErr: unknown) {
      if ((statErr as { statusCode?: number })?.statusCode === 413) throw statErr;
      // Ignore stats error and fall through to readFile
    }

    const rawBuf = Buffer.from(await tree.readFile(smbFilePath));
    if (rawBuf.byteLength > MAX_SMB_READ_BYTES) {
      const err = new Error('SMB image exceeds 48 MB single-file streaming cap.');
      (err as Error & { statusCode?: number }).statusCode = 413;
      throw err;
    }

    const ext = path.extname(safePath).toLowerCase();
    const rawMime = MIME_BY_EXT[ext] || 'application/octet-stream';
    const isVectorOrAnimated = ext === '.svg' || ext === '.gif' || ext === '.ico';

    if (params.thumbnail && !isVectorOrAnimated) {
      try {
        const thumbBuf = await sharp(rawBuf, { animated: false })
          .rotate()
          .resize({
            width: 640,
            height: 640,
            fit: 'inside',
            withoutEnlargement: true,
          })
          .webp({ quality: 82 })
          .toBuffer();

        const etag = `"smb-t-${crypto.createHash('sha1').update(thumbBuf).digest('hex').slice(0, 16)}"`;
        return { buffer: thumbBuf, contentType: 'image/webp', etag };
      } catch {
        // Fallback cleanly to original bytes if sharp cannot decode this exotic image variant
      }
    }

    const etag = `"smb-f-${crypto.createHash('sha1').update(rawBuf).digest('hex').slice(0, 16)}"`;
    return { buffer: rawBuf, contentType: rawMime, etag };
  } finally {
    try {
      await client.close();
    } catch {
      // ignore
    }
  }
}
