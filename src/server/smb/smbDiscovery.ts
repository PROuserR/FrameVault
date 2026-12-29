/**
 * LAN SMB2/3 device discovery via TCP 445 Negotiate, mDNS, NetBIOS NBSTAT, WS-Discovery, and ARP.
 */
import os from 'os';
import fs from 'fs/promises';
import net from 'net';
import dgram from 'dgram';
import dns from 'dns';
import pLimit from 'p-limit';
import {
  COMMON_WIFI_SUBNET_PRESETS,
  DEFAULT_COMMON_SMB_SHARES,
  buildMdnsPtrQueryPacket,
  buildNetbiosNodeStatusPacket,
  buildSmb2NegotiatePacket,
  buildWsDiscoveryProbeXml,
  classifyNetworkInterfaceKind,
  computeSweepCidrFromIpAndMask,
  isBlockedSmbHost,
  isValidSmbPort,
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
  type SmbDiscoveredDevice,
  type SmbDiscoverySource,
} from '@/utils/smb/smbGalleryLogic.ts';
import type {
  LanDiscoveryRuntimeContext,
  LanInterfaceSummary,
  SmbDiscoveryResult,
} from './smbTypes';
import { assertValidSmbTarget } from './smbSessions';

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
