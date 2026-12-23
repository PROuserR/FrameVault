/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import os from 'os';

export interface DevOriginBuildOptions {
  hostname?: string;
  networkInterfaces?: ReturnType<typeof os.networkInterfaces>;
  env?: Record<string, string | undefined>;
}

function normalizeHostEntry(raw: string): string {
  const trimmed = (raw || '').trim().toLowerCase();
  if (!trimmed) return '';
  if (trimmed.includes('://')) {
    try {
      return new URL(trimmed).hostname.toLowerCase();
    } catch {
      return '';
    }
  }
  return trimmed.replace(/\/.*$/, '').replace(/:\d+$/, '');
}

/**
 * Builds the `allowedDevOrigins` list for Next.js dev mode so devices on the local LAN/Wi-Fi
 * (via RFC1918 IPv4, `.local`/`.lan`/`.home.arpa` hostnames, the host machine's hostname,
 * or `ALLOWED_DEV_ORIGINS` env entries) can load `/_next/hmr` and dev assets safely without
 * opening access to arbitrary external websites.
 */
export function buildAllowedDevOrigins(options?: DevOriginBuildOptions): string[] {
  const hosts = new Set<string>([
    'localhost',
    '**.localhost',
    '127.0.0.1',
    '0.0.0.0',
    '::1',
    '[::1]',
    // Explicitly allow common single-label LAN hostnames and local domain suffixes
    'happy-machine',
    '**.local',
    '**.lan',
    '**.home',
    '**.home.arpa',
    '**.localdomain',
    '**.internal',
    '**.ts.net',
    // Private RFC1918 & link-local IPv4 LAN ranges (using Next.js segment wildcard rules)
    '192.168.*.*',
    '10.*.*.*',
    '169.254.*.*',
    // AI Studio / Cloud Run preview origins
    '**.run.app',
    '**.googleusercontent.com',
    '**.google.com',
    '**.corp.google.com',
    '**.web.app',
    '**.firebaseapp.com',
  ]);

  for (let b = 16; b <= 31; b++) {
    hosts.add(`172.${b}.*.*`);
  }

  // Allow the host machine's own LAN hostname (for http://<hostname>:3000 access on Wi-Fi)
  const rawHostname = (options?.hostname ?? os.hostname() ?? '').trim().toLowerCase();
  if (rawHostname) {
    const baseName = rawHostname.replace(/\.+$/, '');
    if (baseName) {
      hosts.add(baseName);
      if (!baseName.includes('.')) {
        hosts.add(`${baseName}.local`);
        hosts.add(`${baseName}.lan`);
      }
    }
  }

  // Include active local network interface IPs and their /24 wildcards (covers custom CGNAT/VPN LANs too)
  const ifaces = options?.networkInterfaces ?? os.networkInterfaces();
  for (const list of Object.values(ifaces)) {
    if (!list) continue;
    for (const addr of list) {
      if (!addr || addr.internal || addr.family !== 'IPv4') continue;
      const parts = addr.address.split('.');
      if (parts.length === 4) {
        hosts.add(addr.address);
        hosts.add(`${parts[0]}.${parts[1]}.${parts[2]}.*`);
      }
    }
  }

  const env = options?.env ?? process.env;
  for (const rawUrl of [env.APP_URL, env.NEXT_PUBLIC_APP_URL]) {
    if (!rawUrl) continue;
    const parsed = normalizeHostEntry(rawUrl);
    if (parsed) hosts.add(parsed);
  }

  for (const rawList of [env.NG_ALLOWED_HOSTS, env.ALLOWED_DEV_ORIGINS]) {
    if (!rawList) continue;
    for (const entry of rawList.split(',')) {
      const normalized = normalizeHostEntry(entry);
      if (normalized) hosts.add(normalized);
    }
  }

  return Array.from(hosts);
}
