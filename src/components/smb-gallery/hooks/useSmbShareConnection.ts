'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type React from 'react';
import { useCallback } from 'react';
import {
  DEFAULT_COMMON_SMB_SHARES,
  DEFAULT_SMB_MAX_DIRS,
  DEFAULT_SMB_MAX_IMAGES,
  buildSmbThumbnailUrl,
  formatSmbUncPath,
  mapSmbEntriesToGalleryItems,
  upsertRecentSmbProfile,
  type SavedSmbConnectionProfile,
  type SmbDiscoveredDevice,
  type SmbRemoteFileRecord,
  type SmbRemoteFolderRecord,
  type SmbRemoteImageRecord,
  type SmbShareProbeResult,
} from '@/utils/smb/smbGalleryLogic';
import { getVirtualSmbDemoExhibition } from '@/utils/smb/smbDemoFixture';
import {
  buildSmbMetaScope,
  hydrateGalleryMetadataFromSqlite,
  hydrateItemsWithMetadata,
} from '@/utils/gallery/galleryMetadataStore';
import {
  deleteWorkspaceSettingsFromSqlite,
  saveWorkspaceSettingToSqlite,
} from '@/utils/core/workspaceSqliteClient';
import {
  SQLITE_KV_KEYS,
  sanitizeSmbGalleryCatalogSnapshot,
} from '@/utils/core/workspacePersistenceLogic';
import type { FolderGalleryItem } from '@/utils/gallery/folderGalleryLogic';
import {
  buildFolderTree,
  countFolderTreeNodes,
  getDefaultExpandedFolderPaths,
  normalizeFolderNodePath,
  type FolderSeedMetadata,
} from '@/utils/gallery/folderTreeLogic';

export interface SmbNetworkInterfaceInfo {
  name: string;
  address: string;
  netmask: string;
  cidr: string;
  family?: string;
  kind?: string;
}

export interface UseSmbShareConnectionArgs {
  host: string;
  port: number;
  share: string;
  subPath: string;
  domain: string;
  username: string;
  password: string;
  recursive: boolean;
  subnetCidr: string;
  includePort139: boolean;
  directProbeHost: string;
  isVirtualDemo: boolean;
  connectedDialect: string;
  sessionId: string;
  isLoadingFolder: boolean;
  metaScopeRef: React.MutableRefObject<string>;
  setSmbError: React.Dispatch<React.SetStateAction<string | null>>;
  setHost: React.Dispatch<React.SetStateAction<string>>;
  setPort: React.Dispatch<React.SetStateAction<number>>;
  setShare: React.Dispatch<React.SetStateAction<string>>;
  setSubPath: React.Dispatch<React.SetStateAction<string>>;
  setUncInput: React.Dispatch<React.SetStateAction<string>>;
  setConnectedDialect: React.Dispatch<React.SetStateAction<string>>;
  setIsVirtualDemo: React.Dispatch<React.SetStateAction<boolean>>;
  setProbedShares: React.Dispatch<React.SetStateAction<SmbShareProbeResult[]>>;
  setSubnetCidr: React.Dispatch<React.SetStateAction<string>>;
  setIsDiscovering: React.Dispatch<React.SetStateAction<boolean>>;
  setDiscoveredDevices: React.Dispatch<React.SetStateAction<SmbDiscoveredDevice[]>>;
  setInterfaces: React.Dispatch<React.SetStateAction<any[]>>;
  setRuntimeContext: React.Dispatch<React.SetStateAction<any>>;
  setScanSummaryText: React.Dispatch<React.SetStateAction<string>>;
  setIsProbingDirectHost: React.Dispatch<React.SetStateAction<boolean>>;
  setIsProbingShares: React.Dispatch<React.SetStateAction<boolean>>;
  setIsConnecting: React.Dispatch<React.SetStateAction<boolean>>;
  setIsLoadingFolder: React.Dispatch<React.SetStateAction<boolean>>;
  setSessionId: React.Dispatch<React.SetStateAction<string>>;
  setItems: React.Dispatch<React.SetStateAction<FolderGalleryItem[]>>;
  setOtherFiles: React.Dispatch<React.SetStateAction<SmbRemoteFileRecord[]>>;
  setRemoteFolders: React.Dispatch<React.SetStateAction<SmbRemoteFolderRecord[]>>;
  setConnectedUnc: React.Dispatch<React.SetStateAction<string>>;
  setTruncatedNotice: React.Dispatch<React.SetStateAction<boolean>>;
  setFoldersTruncatedNotice: React.Dispatch<React.SetStateAction<boolean>>;
  setBrowseMode: React.Dispatch<React.SetStateAction<'folders' | 'flat'>>;
  setCurrentFolderPath: React.Dispatch<React.SetStateAction<string>>;
  setIncludeNestedInFolder: React.Dispatch<React.SetStateAction<boolean>>;
  setExpandedFolderPaths: React.Dispatch<React.SetStateAction<Set<string>>>;
  setSelectedIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  setLightboxItemId: React.Dispatch<React.SetStateAction<string | null>>;
  resetGalleryFilters: () => void;
  setVisibleLimit: React.Dispatch<React.SetStateAction<number>>;
  setShowConnectionWorkbench: React.Dispatch<React.SetStateAction<boolean>>;
  setAuthMode: React.Dispatch<React.SetStateAction<'guest' | 'credentials'>>;
  setRecentProfiles: React.Dispatch<React.SetStateAction<SavedSmbConnectionProfile[]>>;
  onNotify?: (message: string) => void;
}

export function useSmbShareConnection(args: UseSmbShareConnectionArgs) {
  const {
    host,
    port,
    share,
    subPath,
    domain,
    username,
    password,
    recursive,
    subnetCidr,
    includePort139,
    directProbeHost,
    isVirtualDemo,
    connectedDialect,
    sessionId,
    isLoadingFolder,
    metaScopeRef,
    setSmbError,
    setHost,
    setPort,
    setShare,
    setSubPath,
    setUncInput,
    setConnectedDialect,
    setIsVirtualDemo,
    setProbedShares,
    setSubnetCidr,
    setIsDiscovering,
    setDiscoveredDevices,
    setInterfaces,
    setRuntimeContext,
    setScanSummaryText,
    setIsProbingDirectHost,
    setIsProbingShares,
    setIsConnecting,
    setIsLoadingFolder,
    setSessionId,
    setItems,
    setOtherFiles,
    setRemoteFolders,
    setConnectedUnc,
    setTruncatedNotice,
    setFoldersTruncatedNotice,
    setBrowseMode,
    setCurrentFolderPath,
    setIncludeNestedInFolder,
    setExpandedFolderPaths,
    setSelectedIds,
    setLightboxItemId,
    resetGalleryFilters,
    setVisibleLimit,
    setShowConnectionWorkbench,
    setAuthMode,
    setRecentProfiles,
    onNotify,
  } = args;

  const handleSelectDevice = (device: SmbDiscoveredDevice) => {
    setSmbError(null);
    setHost(device.ip || device.hostname);
    setPort(device.port || 445);
    setConnectedDialect(device.dialect || 'SMB2 / SMB3');
    setUncInput(
      formatSmbUncPath(device.ip || device.hostname, device.suggestedShares[0] || '')
    );

    if (device.discoverySource === 'virtual-demo') {
      const demo = getVirtualSmbDemoExhibition();
      setIsVirtualDemo(true);
      setProbedShares(demo.shares);
      if (!share || !demo.itemsByShare[share]) {
        setShare(demo.shares[0].share);
      }
      onNotify?.(`Selected ${device.hostname} (${device.dialect}).`);
      return;
    }

    setIsVirtualDemo(false);
    setProbedShares([]);
    if (!share && device.suggestedShares.length > 0) {
      setShare(device.suggestedShares[0]);
    }
    onNotify?.(`Selected ${device.hostname || device.ip} (${device.dialect}).`);
  };

  const handleScanLan = async (cidrOverride?: string) => {
    const activeSubnet = (cidrOverride ?? subnetCidr).trim();
    if (cidrOverride) setSubnetCidr(cidrOverride);
    setIsDiscovering(true);
    setSmbError(null);
    setIsVirtualDemo(false);
    try {
      const res = await fetch('/api/smb/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subnetCidr: activeSubnet || undefined,
          port,
          includePort139,
          includeCommonWifiSubnets: !activeSubnet,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'LAN SMB discovery failed.');
      }

      const found: SmbDiscoveredDevice[] = Array.isArray(data.devices) ? data.devices : [];
      setDiscoveredDevices(found);
      if (Array.isArray(data.interfaces) && data.interfaces.length > 0) {
        setInterfaces(data.interfaces);
      }
      if (data.runtimeContext) {
        setRuntimeContext(data.runtimeContext);
      }

      const scannedLabel =
        data.scannedSubnets?.length > 0
          ? `${data.scannedSubnets.join(', ')} (${data.scannedHostCount} hosts in ${data.durationMs} ms)`
          : `${data.scannedHostCount || 0} host(s) checked in ${data.durationMs} ms`;

      if (found.length > 0) {
        setScanSummaryText(`Found ${found.length} SMB device(s) on ${scannedLabel}`);
        handleSelectDevice(found[0]);
      } else {
        setScanSummaryText(
          `No SMB responders found on ${scannedLabel}. Try another Wi-Fi subnet preset, probe a .local hostname directly, or click Simulate Studio NAS.`
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'LAN SMB discovery failed.';
      setSmbError(msg);
      onNotify?.(msg);
    } finally {
      setIsDiscovering(false);
    }
  };

  const handleProbeDirectHost = async () => {
    const cleanTarget = directProbeHost.trim();
    if (!cleanTarget) {
      setSmbError('Enter a Wi-Fi IP (e.g. 192.168.1.42) or hostname (e.g. Studio-NAS.local) to probe.');
      return;
    }
    setIsProbingDirectHost(true);
    setSmbError(null);
    setIsVirtualDemo(false);
    try {
      const res = await fetch('/api/smb/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetHost: cleanTarget,
          port,
          includePort139,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Direct SMB host probe failed.');
      }

      const found: SmbDiscoveredDevice[] = Array.isArray(data.devices) ? data.devices : [];
      if (found.length > 0) {
        setDiscoveredDevices((prev) => {
          const merged = [...found];
          for (const item of prev) {
            if (!merged.some((d) => d.id === item.id)) merged.push(item);
          }
          return merged;
        });
        setScanSummaryText(
          `Verified ${found[0].hostname || found[0].ip} (${found[0].dialect}) on port ${found[0].port} in ${data.durationMs} ms`
        );
        handleSelectDevice(found[0]);
      } else {
        setScanSummaryText(
          `No SMB2/SMB3 response from ${cleanTarget} on port ${port}${includePort139 ? ' or 139' : ''} (${data.durationMs} ms).`
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Direct SMB host probe failed.';
      setSmbError(msg);
      onNotify?.(msg);
    } finally {
      setIsProbingDirectHost(false);
    }
  };

  const handleSimulateVirtualNas = () => {
    const demo = getVirtualSmbDemoExhibition();
    setSmbError(null);
    setIsVirtualDemo(true);
    setDiscoveredDevices([demo.device]);
    setScanSummaryText(
      `Simulated Studio LAN scan: discovered ${demo.device.hostname} (${demo.device.ip} · ${demo.device.dialect})`
    );
    setHost(demo.device.ip);
    setPort(demo.device.port);
    setConnectedDialect(demo.device.dialect);
    setProbedShares(demo.shares);
    setShare(demo.shares[0].share);
    setSubPath('');
    setUncInput(formatSmbUncPath(demo.device.ip, demo.shares[0].share));
    onNotify?.('Discovered Studio-NAS.local (SMB 3.1.1) with 2 media shares.');
  };

  const handleProbeShares = async () => {
    setSmbError(null);
    if (!host.trim()) {
      setSmbError('Enter an SMB host IP or hostname first.');
      return;
    }

    if (isVirtualDemo || host.trim() === '192.168.1.42') {
      const demo = getVirtualSmbDemoExhibition();
      if (host.trim() === demo.device.ip || host.trim().toLowerCase() === demo.device.hostname.toLowerCase()) {
        setIsVirtualDemo(true);
        setProbedShares(demo.shares);
        if (!share) setShare(demo.shares[0].share);
        onNotify?.(`Verified ${demo.shares.length} accessible SMB shares on Studio-NAS.local.`);
        return;
      }
    }

    setIsProbingShares(true);
    try {
      const candidateList = Array.from(
        new Set([share.trim(), ...DEFAULT_COMMON_SMB_SHARES].filter(Boolean))
      );
      const res = await fetch('/api/smb/shares', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          host: host.trim(),
          port,
          domain: domain.trim(),
          username: username.trim() || 'guest',
          password,
          candidateShares: candidateList,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not probe SMB shares on that device.');
      }

      const shares: SmbShareProbeResult[] = Array.isArray(data.shares) ? data.shares : [];
      const accessible = shares.filter((s) => s.accessible);
      setProbedShares(shares);
      if (accessible.length > 0 && !share.trim()) {
        setShare(accessible[0].share);
      }
      onNotify?.(
        accessible.length > 0
          ? `Found ${accessible.length} accessible share(s) on ${host.trim()}.`
          : `No common shares matched automatically—enter your exact share name manually.`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'SMB share probe failed.';
      setSmbError(msg);
      onNotify?.(msg);
    } finally {
      setIsProbingShares(false);
    }
  };

  const handleConnectShare = async (shareOverride?: string) => {
    setSmbError(null);
    const activeShare = (shareOverride ?? share).trim();
    const activeHost = host.trim();

    if (!activeHost) {
      setSmbError('Enter a target SMB device IP or hostname.');
      return;
    }
    if (!activeShare) {
      setSmbError('Enter an SMB share name (e.g. Photos) or click Find Shares.');
      return;
    }

    if (shareOverride) setShare(shareOverride);
    setIsConnecting(true);

    try {
      const demo = getVirtualSmbDemoExhibition();
      if (
        isVirtualDemo &&
        (activeHost === demo.device.ip ||
          activeHost.toLowerCase() === demo.device.hostname.toLowerCase()) &&
        demo.itemsByShare[activeShare]
      ) {
        let demoItems = demo.itemsByShare[activeShare];
        if (subPath.trim()) {
          const cleanFilter = subPath.trim().toLowerCase().replace(/\\/g, '/');
          demoItems = demoItems.filter((it) =>
            it.subfolder.toLowerCase().includes(cleanFilter)
          );
        }
        const demoScope = buildSmbMetaScope(demo.device.hostname, activeShare);
        metaScopeRef.current = demoScope;
        const hydratedDemoItems = hydrateItemsWithMetadata(demoItems, demoScope);
        const demoTree = buildFolderTree(hydratedDemoItems, activeShare);
        setSessionId(`virtual-${activeShare}`);
        setItems(hydratedDemoItems);
        setOtherFiles([]);
        setRemoteFolders([]);
        setConnectedUnc(formatSmbUncPath(demo.device.hostname, activeShare, subPath));
        setConnectedDialect(demo.device.dialect);
        setTruncatedNotice(false);
        setFoldersTruncatedNotice(false);
        setBrowseMode('folders');
        setCurrentFolderPath('');
        setIncludeNestedInFolder(false);
        setExpandedFolderPaths(getDefaultExpandedFolderPaths(demoTree, 2));
        setSelectedIds(new Set());
        setLightboxItemId(null);
        resetGalleryFilters();
        setVisibleLimit(60);
        setShowConnectionWorkbench(false);
        void hydrateGalleryMetadataFromSqlite(demoScope).then((map) => {
          setItems((prev) => hydrateItemsWithMetadata(prev, demoScope, map));
        });
        onNotify?.(`Mounted ${activeShare} from ${demo.device.hostname} (${demoItems.length} works).`);
        return;
      }

      const res = await fetch('/api/smb/browse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          host: activeHost,
          port,
          share: activeShare,
          subPath: subPath.trim(),
          domain: domain.trim(),
          username: username.trim() || 'guest',
          password,
          recursive,
          maxImages: DEFAULT_SMB_MAX_IMAGES,
          maxDirs: DEFAULT_SMB_MAX_DIRS,
          includeOtherFiles: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to browse SMB share.');
      }

      const sid = String(data.sessionId || '');
      const records: SmbRemoteImageRecord[] = Array.isArray(data.items) ? data.items : [];
      const fileRecords: SmbRemoteFileRecord[] = Array.isArray(data.otherFiles)
        ? data.otherFiles
        : [];
      const folderRecords: SmbRemoteFolderRecord[] = Array.isArray(data.folders)
        ? data.folders
        : [];
      const mapped = mapSmbEntriesToGalleryItems(records, {
        sessionId: sid,
        share: activeShare,
      });

      const seeds: FolderSeedMetadata[] = folderRecords.map((f) => ({
        path: f.path,
        directImageCount: f.directImageCount,
        directOtherFileCount: f.directOtherFileCount,
        directBytes: f.directBytes,
        truncated: f.truncated,
        skipped: f.skipped,
        coverUrls: f.coverPaths?.map((p) => buildSmbThumbnailUrl(sid, p)),
      }));

      const nextAuthMode: 'guest' | 'credentials' = password.trim() ? 'credentials' : 'guest';
      setAuthMode(nextAuthMode);
      const smbScope = buildSmbMetaScope(activeHost, activeShare);
      metaScopeRef.current = smbScope;
      const hydratedMapped = hydrateItemsWithMetadata(mapped, smbScope);
      const mountedTree = buildFolderTree(hydratedMapped, activeShare, seeds);
      const totalFolderCount = countFolderTreeNodes(mountedTree);
      const uncStr = formatSmbUncPath(activeHost, activeShare, subPath);
      setSessionId(sid);
      setItems(hydratedMapped);
      setOtherFiles(fileRecords);
      setRemoteFolders(folderRecords);
      setConnectedUnc(uncStr);
      setTruncatedNotice(Boolean(data.truncated));
      setFoldersTruncatedNotice(Boolean(data.foldersTruncated));
      setBrowseMode('folders');
      setCurrentFolderPath('');
      setIncludeNestedInFolder(false);
      setExpandedFolderPaths(
        getDefaultExpandedFolderPaths(
          mountedTree,
          totalFolderCount <= 30 && mapped.length <= 200 ? 2 : 1
        )
      );
      setSelectedIds(new Set());
      setLightboxItemId(null);
      resetGalleryFilters();
      setVisibleLimit(60);
      setShowConnectionWorkbench(false);

      const catalogSnap = sanitizeSmbGalleryCatalogSnapshot({
        host: activeHost,
        port,
        share: activeShare,
        subPath: subPath.trim(),
        connectedUnc: uncStr,
        connectedDialect,
        truncatedNotice: Boolean(data.truncated),
        foldersTruncatedNotice: Boolean(data.foldersTruncated),
        items: hydratedMapped,
        otherFiles: fileRecords,
        remoteFolders: folderRecords,
        savedAt: Date.now(),
      });
      if (catalogSnap) {
        saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.smbGalleryCatalog, catalogSnap, 0);
      }

      void hydrateGalleryMetadataFromSqlite(smbScope).then((map) => {
        setItems((prev) => hydrateItemsWithMetadata(prev, smbScope, map));
      });

      setRecentProfiles((prev) =>
        upsertRecentSmbProfile(prev, {
          host: activeHost,
          port,
          share: activeShare,
          subPath: subPath.trim(),
          username: username.trim(),
          domain: domain.trim(),
          recursive,
        })
      );

      if (mapped.length === 0 && fileRecords.length === 0 && totalFolderCount === 0) {
        onNotify?.(`Connected to ${activeShare}, but no folders or files were found.`);
      } else {
        onNotify?.(
          `Mounted ${formatSmbUncPath(activeHost, activeShare)} (${totalFolderCount} folders · ${mapped.length} images${fileRecords.length > 0 ? ` · ${fileRecords.length} files` : ''}).`
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'SMB mount failed.';
      setSmbError(msg);
      onNotify?.(msg);
    } finally {
      setIsConnecting(false);
    }
  };

  const handleLoadFullFolder = useCallback(
    async (targetFolderPath: string) => {
      if (!sessionId || isVirtualDemo || isLoadingFolder) return;
      setIsLoadingFolder(true);
      setSmbError(null);
      try {
        const res = await fetch('/api/smb/browse', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId,
            share,
            subPath: targetFolderPath,
            recursive: false,
            maxImages: 25000,
            maxDirs: 100,
            includeOtherFiles: true,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Could not load remaining files in this folder.');
        }

        const records: SmbRemoteImageRecord[] = Array.isArray(data.items) ? data.items : [];
        const fileRecords: SmbRemoteFileRecord[] = Array.isArray(data.otherFiles)
          ? data.otherFiles
          : [];
        const mapped = mapSmbEntriesToGalleryItems(records, {
          sessionId,
          share,
        });
        const hydratedMapped = metaScopeRef.current
          ? hydrateItemsWithMetadata(mapped, metaScopeRef.current)
          : mapped;

        setItems((prev) => {
          const existingPaths = new Set(prev.map((it) => it.relativePath));
          const merged = [...prev];
          for (const nextItem of hydratedMapped) {
            if (!existingPaths.has(nextItem.relativePath)) {
              existingPaths.add(nextItem.relativePath);
              merged.push(nextItem);
            }
          }
          return merged;
        });

        if (fileRecords.length > 0) {
          setOtherFiles((prev) => {
            const existing = new Set(prev.map((f) => f.relativePath));
            const merged = [...prev];
            for (const f of fileRecords) {
              if (!existing.has(f.relativePath)) {
                existing.add(f.relativePath);
                merged.push(f);
              }
            }
            return merged;
          });
        }

        const normalizedTarget = normalizeFolderNodePath(targetFolderPath);
        setRemoteFolders((prev) =>
          prev.map((f) =>
            normalizeFolderNodePath(f.path) === normalizedTarget
              ? { ...f, truncated: false, directImageCount: Math.max(f.directImageCount, mapped.length) }
              : f
          )
        );
        onNotify?.(`Loaded ${mapped.length} media item(s) from ${targetFolderPath || share}.`);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to load folder.';
        setSmbError(msg);
        onNotify?.(msg);
      } finally {
        setIsLoadingFolder(false);
      }
    },
    [
      sessionId,
      isVirtualDemo,
      isLoadingFolder,
      share,
      onNotify,
      setIsLoadingFolder,
      setSmbError,
      setItems,
      setOtherFiles,
      setRemoteFolders,
    ]
  );

  const handleDisconnectShare = async () => {
    const sid = sessionId;
    if (sid && !sid.startsWith('virtual-')) {
      void fetch(`/api/smb/file?sessionId=${encodeURIComponent(sid)}`, {
        method: 'DELETE',
      }).catch(() => {});
    }
    setSessionId('');
    setItems([]);
    setOtherFiles([]);
    setRemoteFolders([]);
    setTruncatedNotice(false);
    setFoldersTruncatedNotice(false);
    setConnectedUnc('');
    setBrowseMode('folders');
    setCurrentFolderPath('');
    setIncludeNestedInFolder(false);
    setExpandedFolderPaths(new Set(['']));
    setSelectedIds(new Set());
    setLightboxItemId(null);
    resetGalleryFilters();
    setShowConnectionWorkbench(true);
    deleteWorkspaceSettingsFromSqlite([SQLITE_KV_KEYS.smbGalleryCatalog]);
    onNotify?.('Disconnected SMB network share session.');
  };

  return {
    handleSelectDevice,
    handleScanLan,
    handleProbeDirectHost,
    handleSimulateVirtualNas,
    handleProbeShares,
    handleConnectShare,
    handleLoadFullFolder,
    handleDisconnectShare,
  };
}
