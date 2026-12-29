'use client';

import React, { type Dispatch, type SetStateAction } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  FolderSearch,
  HardDrive,
  Loader2,
  Network,
  RotateCcw,
  Server,
  ShieldCheck,
  Sparkles,
  Wifi,
} from 'lucide-react';
import {
  COMMON_WIFI_SUBNET_PRESETS,
  formatSmbUncPath,
  type LanInterfaceKind,
  type SavedSmbConnectionProfile,
  type SmbDiscoveredDevice,
  type SmbShareProbeResult,
} from '@/utils/smb/smbGalleryLogic';

export interface LanInterfaceInfo {
  name: string;
  ip: string;
  netmask?: string;
  interfaceCidr?: string;
  cidr: string;
  basePrefix: string;
  kind?: LanInterfaceKind;
  isPhysicalWifiOrLan?: boolean;
}

export interface LanRuntimeContextInfo {
  isCloudOrIsolatedHost: boolean;
  hasPhysicalWifiOrLan: boolean;
  wifiInterfaceCount: number;
  recommendedSubnets: string[];
  protocols: string[];
}

export interface SmbConnectionWorkbenchProps {
  interfaces: LanInterfaceInfo[];
  runtimeContext: LanRuntimeContextInfo | null;
  subnetCidr: string;
  setSubnetCidr: Dispatch<SetStateAction<string>>;
  isDiscovering: boolean;
  handleScanLan: (cidrOverride?: string) => Promise<void>;
  handleSimulateVirtualNas: () => void;
  includePort139: boolean;
  setIncludePort139: Dispatch<SetStateAction<boolean>>;
  directProbeHost: string;
  setDirectProbeHost: Dispatch<SetStateAction<string>>;
  isProbingDirectHost: boolean;
  handleProbeDirectHost: () => Promise<void>;
  scanSummaryText: string;
  discoveredDevices: SmbDiscoveredDevice[];
  handleSelectDevice: (device: SmbDiscoveredDevice) => void;
  hasSavedSettings: boolean;
  handleClearSavedSettings: () => void;
  recentProfiles: SavedSmbConnectionProfile[];
  handleApplySavedProfile: (profile: SavedSmbConnectionProfile) => void;
  uncInput: string;
  handleUncInputChange: (val: string) => void;
  host: string;
  setHost: Dispatch<SetStateAction<string>>;
  port: number;
  setPort: Dispatch<SetStateAction<number>>;
  share: string;
  setShare: Dispatch<SetStateAction<string>>;
  subPath: string;
  setSubPath: Dispatch<SetStateAction<string>>;
  domain: string;
  setDomain: Dispatch<SetStateAction<string>>;
  username: string;
  setUsername: Dispatch<SetStateAction<string>>;
  password: string;
  setPassword: Dispatch<SetStateAction<string>>;
  showPassword: boolean;
  setShowPassword: Dispatch<SetStateAction<boolean>>;
  recursive: boolean;
  setRecursive: Dispatch<SetStateAction<boolean>>;
  isProbingShares: boolean;
  handleProbeShares: () => Promise<void>;
  accessibleShares: SmbShareProbeResult[];
  isConnecting: boolean;
  handleConnectShare: (shareOverride?: string) => Promise<void>;
  smbError: string | null;
  setSmbError: Dispatch<SetStateAction<string | null>>;
}

export const SmbConnectionWorkbench: React.FC<SmbConnectionWorkbenchProps> = ({
  interfaces,
  runtimeContext,
  subnetCidr,
  setSubnetCidr,
  isDiscovering,
  handleScanLan,
  handleSimulateVirtualNas,
  includePort139,
  setIncludePort139,
  directProbeHost,
  setDirectProbeHost,
  isProbingDirectHost,
  handleProbeDirectHost,
  scanSummaryText,
  discoveredDevices,
  handleSelectDevice,
  hasSavedSettings,
  handleClearSavedSettings,
  recentProfiles,
  handleApplySavedProfile,
  uncInput,
  handleUncInputChange,
  host,
  setHost,
  port,
  setPort,
  share,
  setShare,
  subPath,
  setSubPath,
  domain,
  setDomain,
  username,
  setUsername,
  password,
  setPassword,
  showPassword,
  setShowPassword,
  recursive,
  setRecursive,
  isProbingShares,
  handleProbeShares,
  accessibleShares,
  isConnecting,
  handleConnectShare,
  smbError,
  setSmbError,
}) => {
  return (
    <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl divide-y divide-[#E2E2DF]/75 dark:divide-white/[0.06] overflow-hidden">
      {/* Section 1: Wi-Fi & LAN SMB Device Discovery */}
      <div className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h2 className="text-sm sm:text-base font-display font-bold text-[#111113] dark:text-[#F4F4F6] flex items-center gap-2">
              <Wifi className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>1. Detect SMB Devices on Local Wi-Fi &amp; LAN</span>
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Auto-detects Wi-Fi adapters and combines TCP 445 SMB2/SMB3 Negotiate, mDNS{' '}
              <span className="font-mono">_smb._tcp.local</span>, NetBIOS (UDP 137), WS-Discovery (UDP 3702), and ARP neighbor cache.
            </p>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0 w-full xl:w-auto">
            <div className="flex items-center gap-1.5 flex-1 sm:flex-none min-w-0">
              <label htmlFor="smb-subnet-input" className="sr-only">
                Wi-Fi / LAN Subnet CIDR
              </label>
              <input
                id="smb-subnet-input"
                type="text"
                value={subnetCidr}
                onChange={(e) => setSubnetCidr(e.target.value)}
                placeholder="192.168.1.0/24"
                aria-label="Wi-Fi or LAN Subnet CIDR"
                className="w-full sm:w-36 h-10 sm:h-9 px-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <button
              type="button"
              onClick={() => handleScanLan()}
              disabled={isDiscovering}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isDiscovering ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Network className="w-3.5 h-3.5" />
              )}
              <span>{isDiscovering ? 'Scanning Wi-Fi...' : 'Scan Wi-Fi / LAN'}</span>
            </button>

            <button
              type="button"
              onClick={handleSimulateVirtualNas}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.12] hover:border-blue-500/60 text-[#111113] dark:text-[#F4F4F6] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Simulate Studio NAS</span>
            </button>
          </div>
        </div>

        {/* Detected Network Adapters + Common Home Wi-Fi Subnets + Direct .local Probe */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {interfaces.length > 0 && (
              <>
                <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mr-1">
                  Adapters:
                </span>
                {interfaces.map((iface) => {
                  const active = subnetCidr.trim() === iface.cidr;
                  const kindTag =
                    iface.kind === 'wifi'
                      ? 'Wi-Fi'
                      : iface.kind === 'ethernet'
                        ? 'LAN'
                        : iface.kind === 'vpn'
                          ? 'VPN'
                          : 'Net';
                  return (
                    <button
                      key={`${iface.name}-${iface.cidr}`}
                      type="button"
                      onClick={() => setSubnetCidr(iface.cidr)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-mono transition-colors cursor-pointer ${
                        active
                          ? 'bg-blue-600 text-white'
                          : 'bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500/60'
                      }`}
                    >
                      <span className="font-sans font-semibold">{kindTag}</span>
                      <span>{iface.name}</span>
                      <span className="opacity-80">({iface.cidr})</span>
                    </button>
                  );
                })}
              </>
            )}

            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 ml-0.5 mr-1">
              Wi-Fi Presets:
            </span>
            {COMMON_WIFI_SUBNET_PRESETS.slice(0, 5).map((preset) => {
              const active = subnetCidr.trim() === preset.cidr;
              return (
                <button
                  key={preset.cidr}
                  type="button"
                  onClick={() => setSubnetCidr(preset.cidr)}
                  title={preset.label}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#111113] dark:bg-white text-white dark:text-[#111113] font-semibold'
                      : 'bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300 hover:border-blue-500/60'
                  }`}
                >
                  {preset.cidr}
                </button>
              );
            })}
          </div>

          {/* Direct Hostname / .local / IP Probe & Port 139 fallback */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
            <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-600 dark:text-zinc-400 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={includePort139}
                onChange={(e) => setIncludePort139(e.target.checked)}
                className="accent-blue-600"
              />
              <span>Also check port 139</span>
            </label>

            <label htmlFor="smb-direct-probe-input" className="sr-only">
              Probe single Wi-Fi IP or .local hostname
            </label>
            <input
              id="smb-direct-probe-input"
              type="text"
              value={directProbeHost}
              onChange={(e) => setDirectProbeHost(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleProbeDirectHost();
                }
              }}
              placeholder="MacBook.local or 192.168.1.42"
              className="w-48 h-8 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-[11px] font-mono text-[#111113] dark:text-[#F4F4F6] placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <button
              type="button"
              onClick={handleProbeDirectHost}
              disabled={isProbingDirectHost}
              className="h-8 px-2.5 rounded-lg bg-[#EEEEEC] dark:bg-[#18181D] border border-[#D5D5D0] dark:border-white/[0.12] hover:border-blue-500/60 disabled:opacity-50 text-[11px] font-semibold text-[#111113] dark:text-[#F4F4F6] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isProbingDirectHost ? 'Probing...' : 'Probe Host'}
            </button>
          </div>
        </div>

        {runtimeContext?.isCloudOrIsolatedHost && (
          <p className="text-[11px] text-amber-700 dark:text-amber-300/90 bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/80 dark:border-amber-500/20 rounded-xl px-3.5 py-2.5 leading-relaxed">
            This session is currently served from an isolated/cloud host with no physical Wi-Fi adapter attached. To detect real Macs, Windows shares, or NAS drives on your home Wi-Fi (<span className="font-mono">192.168.x.x</span>), run FrameVault locally (<span className="font-mono">npm run dev</span>) on your Wi-Fi computer—or click{' '}
            <span className="font-semibold">Simulate Studio NAS</span> to test the full SMB gallery workflow right now.
          </p>
        )}

        {scanSummaryText && (
          <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
            {scanSummaryText}
          </p>
        )}

        {discoveredDevices.length > 0 ? (
          <div
            data-testid="smb-discovered-devices"
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3"
          >
            {discoveredDevices.map((dev) => {
              const isSelectedDev =
                host === dev.ip || host.toLowerCase() === dev.hostname.toLowerCase();
              const methodSummary = (dev.discoveryMethods && dev.discoveryMethods.length > 0
                ? dev.discoveryMethods
                : [dev.discoverySource]
              )
                .map((m) =>
                  m === 'mdns'
                    ? 'mDNS'
                    : m === 'netbios'
                      ? 'NetBIOS'
                      : m === 'ws-discovery'
                        ? 'WS-Discovery'
                        : m === 'tcp-139'
                          ? 'Port 139'
                          : m === 'arp'
                            ? 'ARP'
                            : m === 'virtual-demo'
                              ? 'Simulated Wi-Fi'
                              : 'TCP 445'
                )
                .join(' · ');

              return (
                <div
                  key={dev.id}
                  data-testid="smb-device-card"
                  className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                    isSelectedDev
                      ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/20'
                      : 'border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4]/70 dark:bg-[#09090B]/55'
                  }`}
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <HardDrive className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                        <h3 className="text-xs sm:text-sm font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
                          {dev.hostname || dev.ip}
                        </h3>
                      </div>
                      <span className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                        {dev.latencyMs} ms
                      </span>
                    </div>
                    <p className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 truncate">
                      {dev.ip || dev.hostname}:{dev.port} · {dev.dialect} ·{' '}
                      {dev.signingRequired
                        ? 'Signing Required'
                        : dev.signingEnabled
                          ? 'Signing Supported'
                          : 'Open LAN'}
                    </p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      {dev.interfaceName ? `${dev.interfaceName} · ` : ''}
                      {methodSummary}
                      {dev.netbiosWorkgroup ? ` · ${dev.netbiosWorkgroup}` : ''}
                      {dev.modelHint ? ` · ${dev.modelHint}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#E2E2DF]/70 dark:border-white/[0.06]">
                    <span className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      {dev.suggestedShares.slice(0, 2).join(', ')}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleSelectDevice(dev)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isSelectedDev
                          ? 'bg-blue-600 text-white'
                          : 'bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500'
                      }`}
                    >
                      {isSelectedDev ? 'Selected' : 'Use Device'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-[#D5D5D0] dark:border-white/[0.12] bg-[#F6F6F4]/60 dark:bg-[#09090B]/45 px-4 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Pick a Wi-Fi subnet preset or enter your router range and click{' '}
              <span className="font-semibold text-[#111113] dark:text-[#F4F4F6]">Scan Wi-Fi / LAN</span> to discover Macs, Windows shares, Samba servers, or NAS drives—or click{' '}
              <span className="font-semibold text-[#111113] dark:text-[#F4F4F6]">Simulate Studio NAS</span> to preview an SMB 3.1.1 device right now.
            </p>
          </div>
        )}
      </div>

      {/* Section 2: Share Credentials & Mount Form */}
      <div className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h2 className="text-sm sm:text-base font-display font-bold text-[#111113] dark:text-[#F4F4F6]">
              2. Authenticate &amp; Mount SMB Share
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-40 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>
                Hostname and settings auto-save in this browser. Passwords stay in temporary server RAM only and are never saved.
              </span>
            </p>
          </div>
          {hasSavedSettings && (
            <button
              type="button"
              onClick={handleClearSavedSettings}
              className="inline-flex items-center gap-1.5 self-start sm:self-auto px-2.5 py-1.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.08] text-[11px] font-medium text-zinc-600 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:border-red-300 dark:hover:border-red-500/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Clear Saved</span>
            </button>
          )}
        </div>

        {/* Saved Recent Hosts Quick-Fill Row */}
        {recentProfiles.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mr-1">
              Saved hosts:
            </span>
            {recentProfiles.map((profile) => {
              const label = profile.share
                ? `${profile.host} / ${profile.share}`
                : profile.host;
              const isActiveProfile =
                host.trim().toLowerCase() === profile.host.toLowerCase() &&
                share.trim().toLowerCase() === profile.share.toLowerCase() &&
                subPath.trim().toLowerCase() === profile.subPath.toLowerCase();
              return (
                <button
                  key={`${profile.host}:${profile.port}/${profile.share}/${profile.subPath}/${profile.username}`}
                  type="button"
                  onClick={() => handleApplySavedProfile(profile)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-mono transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isActiveProfile
                      ? 'bg-blue-600 text-white'
                      : 'bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500'
                  }`}
                >
                  <Server className="w-3 h-3 opacity-80" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Quick UNC / URI Paste Row */}
        <div>
          <label
            htmlFor="smb-unc-input"
            className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5"
          >
            Quick UNC or SMB Address (auto-fills fields below)
          </label>
          <input
            id="smb-unc-input"
            type="text"
            value={uncInput}
            onChange={(e) => handleUncInputChange(e.target.value)}
            placeholder="smb://192.168.1.42/Curated_Atelier  or  \\Studio-NAS.local\Photos\2026"
            className="w-full h-9 px-3.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        {/* Structured Host / Port / Share / Subfolder + Auth Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="lg:col-span-2">
            <label
              htmlFor="smb-host-input"
              className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
            >
              Host or LAN IP
            </label>
            <input
              id="smb-host-input"
              type="text"
              value={host}
              onChange={(e) => {
                setHost(e.target.value);
                setSmbError(null);
              }}
              placeholder="192.168.1.42 or Studio-NAS.local"
              className="w-full h-9 px-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label
              htmlFor="smb-port-select"
              className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
            >
              Port
            </label>
            <select
              id="smb-port-select"
              value={port}
              onChange={(e) => setPort(Number(e.target.value))}
              className="w-full h-9 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value={445}>445 (SMB2/3)</option>
              <option value={139}>139 (NetBIOS)</option>
              <option value={4445}>4445 (Custom Tunnel)</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="smb-share-input"
              className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
            >
              Share Name
            </label>
            <div className="flex gap-1.5">
              <input
                id="smb-share-input"
                type="text"
                value={share}
                onChange={(e) => {
                  setShare(e.target.value);
                  setSmbError(null);
                }}
                placeholder="Photos"
                className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="button"
                onClick={handleProbeShares}
                disabled={isProbingShares || !host.trim()}
                className="h-9 px-3 rounded-xl bg-[#EEEEEC] dark:bg-[#18181D] border border-[#D5D5D0] dark:border-white/[0.14] hover:border-blue-500/60 disabled:opacity-50 text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isProbingShares ? 'Probing...' : 'Find Shares'}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="smb-subpath-input"
              className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
            >
              Subfolder (Optional)
            </label>
            <input
              id="smb-subpath-input"
              type="text"
              value={subPath}
              onChange={(e) => setSubPath(e.target.value)}
              placeholder="2026/Atrium"
              className="w-full h-9 px-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="smb-username-input"
              className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
            >
              Username (leave blank for Guest)
            </label>
            <input
              id="smb-username-input"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="guest"
              className="w-full h-9 px-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="smb-password-input"
              className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="smb-password-input"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full h-9 pl-3 pr-9 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-[#111113] dark:hover:text-white cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="smb-domain-input"
              className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
            >
              Domain / Workgroup
            </label>
            <input
              id="smb-domain-input"
              type="text"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder="WORKGROUP"
              className="w-full h-9 px-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex items-end">
            <label className="inline-flex items-center gap-2 h-9 px-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-medium text-[#111113] dark:text-[#F4F4F6] cursor-pointer w-full">
              <input
                type="checkbox"
                checked={recursive}
                onChange={(e) => setRecursive(e.target.checked)}
                className="accent-blue-600"
              />
              <span>Include subfolders</span>
            </label>
          </div>
        </div>

        {/* Discovered Accessible Shares Bar */}
        {accessibleShares.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Accessible shares:
            </span>
            {accessibleShares.map((s) => {
              const active = share === s.share;
              return (
                <button
                  key={s.share}
                  type="button"
                  onClick={() => handleConnectShare(s.share)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#111113] dark:bg-white text-white dark:text-[#111113]'
                      : 'bg-[#EEEEEC] dark:bg-[#18181D] text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500 border border-[#E2E2DF] dark:border-white/[0.08]'
                  }`}
                >
                  <FolderSearch className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>{s.share}</span>
                  <span className="font-mono tabular-nums opacity-75">
                    ({s.sampleImageCount} img · {s.sampleFolderCount} dir)
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {smbError && (
          <div
            role="alert"
            className="rounded-xl border border-red-300 dark:border-red-500/40 bg-red-50/70 dark:bg-red-950/25 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
          >
            {smbError}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
            {host.trim() && share.trim()
              ? `Target: ${formatSmbUncPath(host, share, subPath)}`
              : 'Select a discovered device or enter host + share name'}
          </span>

          <button
            type="button"
            onClick={() => handleConnectShare()}
            disabled={isConnecting || !host.trim() || !share.trim()}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isConnecting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CheckCircle2 className="w-4 h-4" />
            )}
            <span>{isConnecting ? 'Mounting SMB Share...' : 'Connect & Open Online Gallery'}</span>
          </button>
        </div>
        {isConnecting && (
          <div className="h-1 w-full rounded-full bg-blue-500/15 fv-loading-bar" role="status" aria-label="Loading SMB share" />
        )}
      </div>
    </div>
  );
};
