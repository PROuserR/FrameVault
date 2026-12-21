'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowDown,
  ArrowDownWideNarrow,
  ArrowUp,
  ArrowUpNarrowWide,
  CheckCircle2,
  Columns3,
  Download,
  Eye,
  EyeOff,
  Film,
  FolderOpen,
  FolderSearch,
  HardDrive,
  Layers,
  LayoutGrid,
  List as ListIcon,
  Loader2,
  Maximize,
  Minimize,
  Music,
  Network,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Unplug,
  Users,
  Wifi,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  FolderGalleryItem,
  GalleryLayoutMode,
  GalleryMediaKindFilter,
  GalleryOrientationFilter,
  GallerySortDirection,
  GallerySortField,
  buildUniqueFolderArchivePaths,
  computeProgressiveRenderCount,
  extractAvailableFormats,
  filterFolderGalleryItems,
  formatGalleryDate,
  formatMediaDuration,
  formatMegapixels,
  getGalleryMediaKind,
  getGridColumnClasses,
  getMasonryColumnClasses,
  hasActiveGalleryFilters,
  shouldStoreArchiveEntry,
  sortFolderGalleryItems,
  summarizeMediaKinds,
  summarizeSelectionStats,
  summarizeSubfolders,
  toggleListSortColumn,
} from '../utils/folderGalleryLogic';
import { VideoPosterThumb } from './VideoPosterThumb';
import {
  COMMON_WIFI_SUBNET_PRESETS,
  DEFAULT_COMMON_SMB_SHARES,
  DEFAULT_SMB_MAX_DIRS,
  DEFAULT_SMB_MAX_IMAGES,
  SMB_SAVED_SETTINGS_STORAGE_KEY,
  buildSmbFileDownloadUrl,
  buildSmbThumbnailUrl,
  formatSmbUncPath,
  mapSmbEntriesToGalleryItems,
  parseSavedSmbPreferences,
  parseSmbConnectionInput,
  serializeSavedSmbPreferences,
  upsertRecentSmbProfile,
  type LanInterfaceKind,
  type SavedSmbConnectionProfile,
  type SmbDiscoveredDevice,
  type SmbRemoteFileRecord,
  type SmbRemoteFolderRecord,
  type SmbRemoteImageRecord,
  type SmbShareProbeResult,
} from '../utils/smbGalleryLogic';
import { getVirtualSmbDemoExhibition } from '../utils/smbDemoFixture';
import { resolveFolderItemBlob } from '../utils/folderThumbnailCache';
import {
  buildSmbMetaScope,
  extractAvailableTags,
  hydrateItemsWithMetadata,
  setGalleryItemRating,
  setGalleryItemStarred,
  setGalleryItemTags,
  setGalleryItemsStarredBatch,
} from '../utils/galleryMetadataStore';
import { formatBytesCompact } from '../utils/imageTransformLogic';
import {
  classifyResolution,
  detectFormat,
  type ScrapedImage,
} from '../utils/scraperLogic';
import { FolderGalleryCard } from './FolderGalleryCard';
import { FolderLightboxModal } from './FolderLightboxModal';
import {
  FolderBreadcrumbBar,
  FolderCardGrid,
  FolderTreeSidebar,
  OtherFilesSection,
} from './SmbFolderExplorer';
import {
  buildFolderTree,
  countFolderTreeNodes,
  filterChildFoldersByQuery,
  filterItemsForFolderView,
  findFolderNode,
  getAncestorFolderPaths,
  getDefaultExpandedFolderPaths,
  indexItemsByFolder,
  normalizeFolderNodePath,
  type FolderBrowseMode,
  type FolderSeedMetadata,
  type FolderTreeNode,
} from '../utils/folderTreeLogic';
import {
  buildSmbFolderZipFilename,
  collectSmbFolderDownloadEntries,
  formatDownloadErrorMessage,
  resolveSmbMediaSharePath,
  sanitizeDownloadFilename,
  triggerBrowserFileDownload,
} from '../utils/smbDownloadLogic';
import { useExplorerSelection } from '../hooks/useExplorerSelection';
import { MarqueeSelectionBox } from './MarqueeSelectionBox';

interface LanInterfaceInfo {
  name: string;
  ip: string;
  netmask?: string;
  interfaceCidr?: string;
  cidr: string;
  basePrefix: string;
  kind?: LanInterfaceKind;
  isPhysicalWifiOrLan?: boolean;
}

interface LanRuntimeContextInfo {
  isCloudOrIsolatedHost: boolean;
  hasPhysicalWifiOrLan: boolean;
  wifiInterfaceCount: number;
  recommendedSubnets: string[];
  protocols: string[];
}

interface SmbGalleryStudioProps {
  embedded?: boolean;
  onNotify?: (msg: string) => void;
  onOpenLocalGallery?: () => void;
  onSendToImageEditor?: (images: ScrapedImage[]) => void;
  onSendToGifMaker?: (images: ScrapedImage[]) => void;
  onSendToHumanClassifier?: (images: ScrapedImage[]) => void;
  onSendToGemmaCaptioner?: (images: ScrapedImage[]) => void;
  onSendToImageGen?: (target: ScrapedImage | ScrapedImage[]) => void;
  onStageInTray?: (images: ScrapedImage[]) => void;
}

function toScrapedImages(items: FolderGalleryItem[], shareLabel: string): ScrapedImage[] {
  return items.map((item) => ({
    id: item.id,
    thumbnailUrl: item.thumbnailUrl || item.previewUrl,
    fullUrl: item.previewUrl,
    altText: item.filename,
    filename: item.filename,
    format: detectFormat(item.filename),
    isUnshrunk: true,
    unshrinkMethod: `SMB Online Gallery (${shareLabel || 'NAS'})`,
    resolutionTier: classifyResolution(item.width, item.height),
    width: item.width,
    height: item.height,
  }));
}

export const SmbGalleryStudio: React.FC<SmbGalleryStudioProps> = ({
  embedded = false,
  onNotify,
  onOpenLocalGallery,
  onSendToImageEditor,
  onSendToGifMaker,
  onSendToHumanClassifier,
  onSendToGemmaCaptioner,
  onSendToImageGen,
  onStageInTray,
}) => {
  // Discovery & Connection State
  const [interfaces, setInterfaces] = useState<LanInterfaceInfo[]>([]);
  const [runtimeContext, setRuntimeContext] = useState<LanRuntimeContextInfo | null>(null);
  const [subnetCidr, setSubnetCidr] = useState<string>('192.168.1.0/24');
  const [directProbeHost, setDirectProbeHost] = useState<string>('');
  const [includePort139, setIncludePort139] = useState<boolean>(false);
  const [discoveredDevices, setDiscoveredDevices] = useState<SmbDiscoveredDevice[]>([]);
  const [scanSummaryText, setScanSummaryText] = useState<string>('');
  const [isDiscovering, setIsDiscovering] = useState<boolean>(false);
  const [isProbingDirectHost, setIsProbingDirectHost] = useState<boolean>(false);

  const [uncInput, setUncInput] = useState<string>('');
  const [host, setHost] = useState<string>('');
  const [port, setPort] = useState<number>(445);
  const [share, setShare] = useState<string>('');
  const [subPath, setSubPath] = useState<string>('');
  const [domain, setDomain] = useState<string>('');
  const [username, setUsername] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [recursive, setRecursive] = useState<boolean>(true);

  const [probedShares, setProbedShares] = useState<SmbShareProbeResult[]>([]);
  const [recentProfiles, setRecentProfiles] = useState<SavedSmbConnectionProfile[]>([]);
  const [hasSavedSettings, setHasSavedSettings] = useState<boolean>(false);
  const [isProbingShares, setIsProbingShares] = useState<boolean>(false);
  const [isConnecting, setIsConnecting] = useState<boolean>(false);
  const [smbError, setSmbError] = useState<string | null>(null);
  const [showConnectionWorkbench, setShowConnectionWorkbench] = useState<boolean>(true);

  // Connected Share & Gallery State
  const [sessionId, setSessionId] = useState<string>('');
  const [isVirtualDemo, setIsVirtualDemo] = useState<boolean>(false);
  const [connectedUnc, setConnectedUnc] = useState<string>('');
  const [connectedDialect, setConnectedDialect] = useState<string>('SMB2 / SMB3');
  const [items, setItems] = useState<FolderGalleryItem[]>([]);
  const [otherFiles, setOtherFiles] = useState<SmbRemoteFileRecord[]>([]);
  const [remoteFolders, setRemoteFolders] = useState<SmbRemoteFolderRecord[]>([]);
  const [truncatedNotice, setTruncatedNotice] = useState<boolean>(false);
  const [foldersTruncatedNotice, setFoldersTruncatedNotice] = useState<boolean>(false);
  const [isLoadingFolder, setIsLoadingFolder] = useState<boolean>(false);

  // Gallery View, Filter, Sort & Selection State
  const [layoutMode, setLayoutMode] = useState<GalleryLayoutMode>('grid');
  const [gridZoom, setGridZoom] = useState<number>(3);
  const [gridFitMode, setGridFitMode] = useState<'cover' | 'contain'>('cover');
  const [sortField, setSortField] = useState<GallerySortField>('name');
  const [sortDirection, setSortDirection] = useState<GallerySortDirection>('asc');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [subfolderFilter, setSubfolderFilter] = useState<string>('all');
  const [formatFilter, setFormatFilter] = useState<string>('all');
  const [mediaKindFilter, setMediaKindFilter] = useState<GalleryMediaKindFilter>('all');
  const [orientationFilter, setOrientationFilter] =
    useState<GalleryOrientationFilter>('all');
  const [favoritesOnly, setFavoritesOnly] = useState<boolean>(false);
  const [ratingFilter, setRatingFilter] = useState<number>(0);
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [browseMode, setBrowseMode] = useState<FolderBrowseMode>('folders');
  const [currentFolderPath, setCurrentFolderPath] = useState<string>('');
  const [includeNestedInFolder, setIncludeNestedInFolder] = useState<boolean>(false);
  const [showFolderSidebar, setShowFolderSidebar] = useState<boolean>(true);
  const [expandedFolderPaths, setExpandedFolderPaths] = useState<Set<string>>(
    () => new Set([''])
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [lightboxItemId, setLightboxItemId] = useState<string | null>(null);
  const [visibleLimit, setVisibleLimit] = useState<number>(60);
  const [isExportingZip, setIsExportingZip] = useState<boolean>(false);
  const [downloadingItemId, setDownloadingItemId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [readyDownload, setReadyDownload] = useState<{
    url: string;
    filename: string;
    isBlobUrl: boolean;
    itemId?: string;
    detail?: string;
  } | null>(null);
  const readyDownloadBlobUrlRef = useRef<string | null>(null);
  const [folderDownloadProgress, setFolderDownloadProgress] = useState<{
    folderPath: string;
    folderName: string;
    completed: number;
    total: number;
  } | null>(null);
  const folderDownloadAbortRef = useRef<AbortController | null>(null);
  const itemsRef = useRef<FolderGalleryItem[]>([]);
  itemsRef.current = items;
  const metaScopeRef = useRef<string>('smb:default');

  // Collapse folder sidebar by default on narrow mobile screens to preserve viewport space
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setShowFolderSidebar(false);
    }
  }, []);

  const galleryContainerRef = useRef<HTMLDivElement | null>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const activeSessionIdRef = useRef<string>('');
  const hasHydratedSettingsRef = useRef<boolean>(false);
  const hasSavedSubnetRef = useRef<boolean>(false);
  const isVirtualDemoRef = useRef<boolean>(false);

  useEffect(() => {
    activeSessionIdRef.current = sessionId;
  }, [sessionId]);

  useEffect(() => {
    isVirtualDemoRef.current = isVirtualDemo;
  }, [isVirtualDemo]);

  const publishReadyDownload = useCallback(
    (next: {
      url: string;
      filename: string;
      isBlobUrl: boolean;
      itemId?: string;
      detail?: string;
    }) => {
      if (readyDownloadBlobUrlRef.current && readyDownloadBlobUrlRef.current !== next.url) {
        try {
          URL.revokeObjectURL(readyDownloadBlobUrlRef.current);
        } catch {
          // ignore
        }
        readyDownloadBlobUrlRef.current = null;
      }
      if (next.isBlobUrl) {
        readyDownloadBlobUrlRef.current = next.url;
      }
      setDownloadError(null);
      setReadyDownload(next);
    },
    []
  );

  const dismissReadyDownload = useCallback(() => {
    if (readyDownloadBlobUrlRef.current) {
      try {
        URL.revokeObjectURL(readyDownloadBlobUrlRef.current);
      } catch {
        // ignore
      }
      readyDownloadBlobUrlRef.current = null;
    }
    setReadyDownload(null);
  }, []);

  useEffect(() => {
    return () => {
      if (readyDownloadBlobUrlRef.current) {
        try {
          URL.revokeObjectURL(readyDownloadBlobUrlRef.current);
        } catch {
          // ignore
        }
        readyDownloadBlobUrlRef.current = null;
      }
    };
  }, []);

  // Restore saved non-secret SMB hostname & connection settings from localStorage
  useEffect(() => {
    try {
      const saved = parseSavedSmbPreferences(
        window.localStorage.getItem(SMB_SAVED_SETTINGS_STORAGE_KEY)
      );
      if (saved) {
        if (saved.host) setHost(saved.host);
        setPort(saved.port || 445);
        if (saved.share) setShare(saved.share);
        if (saved.subPath) setSubPath(saved.subPath);
        if (saved.username) setUsername(saved.username);
        if (saved.domain) setDomain(saved.domain);
        setRecursive(saved.recursive);
        if (saved.subnetCidr) {
          hasSavedSubnetRef.current = true;
          setSubnetCidr(saved.subnetCidr);
        }
        if (saved.directProbeHost) setDirectProbeHost(saved.directProbeHost);
        setIncludePort139(saved.includePort139);
        if (saved.host) {
          setUncInput(formatSmbUncPath(saved.host, saved.share, saved.subPath));
        }
        if (saved.recentProfiles.length > 0) {
          setRecentProfiles(saved.recentProfiles);
        }
        setHasSavedSettings(
          Boolean(
            saved.host ||
              saved.share ||
              saved.username ||
              saved.domain ||
              saved.directProbeHost ||
              saved.recentProfiles.length > 0
          )
        );
      }
    } catch {
      // Ignore storage access errors (private mode / quota)
    } finally {
      hasHydratedSettingsRef.current = true;
    }
  }, []);

  // Auto-save non-secret SMB hostname & settings whenever they change (never stores password or virtual demo)
  useEffect(() => {
    if (!hasHydratedSettingsRef.current || isVirtualDemoRef.current) return;
    const timer = window.setTimeout(() => {
      try {
        const hasAny = Boolean(
          host.trim() ||
            share.trim() ||
            subPath.trim() ||
            username.trim() ||
            domain.trim() ||
            directProbeHost.trim() ||
            recentProfiles.length > 0
        );
        if (!hasAny && !subnetCidr.trim() && !includePort139 && recursive) {
          window.localStorage.removeItem(SMB_SAVED_SETTINGS_STORAGE_KEY);
          setHasSavedSettings(false);
          return;
        }
        const serialized = serializeSavedSmbPreferences({
          host,
          port,
          share,
          subPath,
          username,
          domain,
          recursive,
          subnetCidr,
          directProbeHost,
          includePort139,
          recentProfiles,
        });
        window.localStorage.setItem(SMB_SAVED_SETTINGS_STORAGE_KEY, serialized);
        setHasSavedSettings(hasAny);
      } catch {
        // Ignore storage write errors
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [
    host,
    port,
    share,
    subPath,
    username,
    domain,
    recursive,
    subnetCidr,
    directProbeHost,
    includePort139,
    recentProfiles,
  ]);

  // Fetch detected Wi-Fi / LAN interfaces once on mount
  useEffect(() => {
    let cancelled = false;
    fetch('/api/smb/discover')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        if (Array.isArray(data.interfaces)) {
          setInterfaces(data.interfaces);
        }
        if (data.runtimeContext) {
          setRuntimeContext(data.runtimeContext);
        }
        if (!hasSavedSubnetRef.current) {
          if (data.interfaces?.[0]?.cidr) {
            setSubnetCidr(data.interfaces[0].cidr);
          } else if (data.runtimeContext?.recommendedSubnets?.[0]) {
            setSubnetCidr(data.runtimeContext.recommendedSubnets[0]);
          }
        }
      })
      .catch(() => {
        // Silent best-effort interface probe
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Cleanup volatile server SMB session when component unmounts
  useEffect(() => {
    return () => {
      const sid = activeSessionIdRef.current;
      if (sid && !sid.startsWith('virtual-')) {
        void fetch(`/api/smb/file?sessionId=${encodeURIComponent(sid)}`, {
          method: 'DELETE',
        }).catch(() => {});
      }
    };
  }, []);

  const resetGalleryFilters = useCallback(() => {
    setSearchQuery('');
    setSubfolderFilter('all');
    setFormatFilter('all');
    setMediaKindFilter('all');
    setOrientationFilter('all');
    setFavoritesOnly(false);
    setRatingFilter(0);
    setTagFilter('all');
  }, []);

  const handleUncInputChange = (val: string) => {
    // Strip any accidental user:pass@ password portion if pasted into the URI field
    const sanitizedForInput = val.replace(/^(smb:\/\/[^/:@\s]+):[^@\s]*@/i, '$1@');
    setUncInput(sanitizedForInput);
    setSmbError(null);
    const parsed = parseSmbConnectionInput(val);
    if (parsed.host) {
      setIsVirtualDemo(false);
      setHost(parsed.host);
    }
    if (parsed.port) setPort(parsed.port);
    if (parsed.share) setShare(parsed.share);
    if (parsed.path !== undefined) setSubPath(parsed.path);
    if (parsed.username) setUsername(parsed.username);
  };

  const handleApplySavedProfile = (profile: SavedSmbConnectionProfile) => {
    setSmbError(null);
    setIsVirtualDemo(false);
    setHost(profile.host);
    setPort(profile.port || 445);
    setShare(profile.share);
    setSubPath(profile.subPath);
    setUsername(profile.username);
    setDomain(profile.domain);
    setRecursive(profile.recursive);
    setUncInput(formatSmbUncPath(profile.host, profile.share, profile.subPath));
    onNotify?.(`Loaded saved host ${profile.host}${profile.share ? ` · ${profile.share}` : ''}.`);
  };

  const handleClearSavedSettings = () => {
    try {
      window.localStorage.removeItem(SMB_SAVED_SETTINGS_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    setIsVirtualDemo(false);
    setUncInput('');
    setHost('');
    setPort(445);
    setShare('');
    setSubPath('');
    setUsername('');
    setPassword('');
    setDomain('');
    setRecursive(true);
    setDirectProbeHost('');
    setIncludePort139(false);
    setRecentProfiles([]);
    setHasSavedSettings(false);
    hasSavedSubnetRef.current = false;
    onNotify?.('Cleared saved SMB hostname and settings.');
  };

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
      // Serve virtual NAS exhibition cleanly if connected to the simulated NAS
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

      const smbScope = buildSmbMetaScope(activeHost, activeShare);
      metaScopeRef.current = smbScope;
      const hydratedMapped = hydrateItemsWithMetadata(mapped, smbScope);
      const mountedTree = buildFolderTree(hydratedMapped, activeShare, seeds);
      const totalFolderCount = countFolderTreeNodes(mountedTree);
      setSessionId(sid);
      setItems(hydratedMapped);
      setOtherFiles(fileRecords);
      setRemoteFolders(folderRecords);
      setConnectedUnc(formatSmbUncPath(activeHost, activeShare, subPath));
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

      // Save successfully connected real SMB host & settings to recents (never password)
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

        setItems((prev) => {
          const existingPaths = new Set(prev.map((it) => it.relativePath));
          const merged = [...prev];
          for (const nextItem of mapped) {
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
    [sessionId, isVirtualDemo, isLoadingFolder, share, onNotify]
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
    onNotify?.('Disconnected SMB network share session.');
  };

  const handleToggleStar = useCallback((id: string) => {
    const target = itemsRef.current.find((item) => item.id === id);
    if (!target) return;
    const nextStarred = !target.starred;
    setGalleryItemStarred(metaScopeRef.current, target, nextStarred);
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, starred: nextStarred } : item))
    );
  }, []);

  const handleSetRating = useCallback((id: string, rating: number) => {
    const target = itemsRef.current.find((item) => item.id === id);
    if (!target) return;
    const safeRating = Math.max(0, Math.min(5, Math.round(rating)));
    setGalleryItemRating(metaScopeRef.current, target, safeRating);
    setItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, rating: safeRating > 0 ? safeRating : undefined } : item
      )
    );
  }, []);

  const handleSetTags = useCallback((id: string, tags: string[]) => {
    const target = itemsRef.current.find((item) => item.id === id);
    if (!target) return;
    setGalleryItemTags(metaScopeRef.current, target, tags);
    setItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, tags: tags.length > 0 ? tags : undefined } : item
      )
    );
  }, []);

  const handleRotateItem = useCallback((id: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, rotationDeg: (item.rotationDeg + 90) % 360 } : item
      )
    );
  }, []);

  const subfolders = useMemo(() => summarizeSubfolders(items), [items]);
  const folderSeeds = useMemo<FolderSeedMetadata[]>(() => {
    if (remoteFolders.length === 0) return [];
    return remoteFolders.map((f) => ({
      path: f.path,
      directImageCount: f.directImageCount,
      directOtherFileCount: f.directOtherFileCount,
      directBytes: f.directBytes,
      truncated: f.truncated,
      skipped: f.skipped,
      coverUrls:
        sessionId && !isVirtualDemo && f.coverPaths?.length
          ? f.coverPaths.map((p) => buildSmbThumbnailUrl(sessionId, p))
          : undefined,
    }));
  }, [remoteFolders, sessionId, isVirtualDemo]);
  const folderTree = useMemo(
    () => buildFolderTree(items, share || 'Share Root', folderSeeds),
    [items, share, folderSeeds]
  );
  const totalFolderCount = useMemo(
    () => countFolderTreeNodes(folderTree),
    [folderTree]
  );
  const currentFolderNode = useMemo(
    () => findFolderNode(folderTree, currentFolderPath) || folderTree,
    [folderTree, currentFolderPath]
  );
  const itemsByFolderMap = useMemo(() => indexItemsByFolder(items), [items]);
  const otherFilesByFolderMap = useMemo(() => indexItemsByFolder(otherFiles), [otherFiles]);
  const availableFormats = useMemo(() => extractAvailableFormats(items), [items]);
  const mediaCounts = useMemo(() => summarizeMediaKinds(items), [items]);
  const hasNonImageMedia = mediaCounts.video > 0 || mediaCounts.audio > 0;
  const starredCount = useMemo(() => items.filter((i) => i.starred).length, [items]);

  const handleMediaMetadata = useCallback(
    (id: string, meta: { durationSec: number; width: number; height: number }) => {
      setItems((prev) =>
        prev.map((item) => {
          if (item.id !== id) return item;
          const nextDur = meta.durationSec > 0 ? meta.durationSec : item.durationSec;
          const nextW = meta.width > 0 ? meta.width : item.width;
          const nextH = meta.height > 0 ? meta.height : item.height;
          if (nextDur === item.durationSec && nextW === item.width && nextH === item.height) {
            return item;
          }
          return { ...item, durationSec: nextDur, width: nextW, height: nextH };
        })
      );
    },
    []
  );
  const totalBytes = useMemo(
    () =>
      folderTree.totalBytes > 0
        ? folderTree.totalBytes
        : items.reduce((acc, it) => acc + (it.sizeBytes || 0), 0),
    [folderTree.totalBytes, items]
  );

  const handleNavigateFolder = useCallback((targetPath: string) => {
    setBrowseMode('folders');
    setCurrentFolderPath(targetPath);
    setSubfolderFilter('all');
    setSelectedIds(new Set());
    setVisibleLimit(60);
    setExpandedFolderPaths((prev) => {
      const next = new Set(prev);
      for (const anc of getAncestorFolderPaths(targetPath)) {
        next.add(anc);
      }
      if (targetPath) next.add(targetPath);
      return next;
    });
  }, []);

  const handleToggleExpandFolder = useCallback((targetPath: string) => {
    setExpandedFolderPaths((prev) => {
      const next = new Set(prev);
      if (next.has(targetPath)) next.delete(targetPath);
      else next.add(targetPath);
      return next;
    });
  }, []);

  const handleChangeBrowseMode = useCallback((mode: FolderBrowseMode) => {
    setBrowseMode(mode);
    setSelectedIds(new Set());
    setVisibleLimit(60);
  }, []);

  const availableTags = useMemo(() => extractAvailableTags(items), [items]);

  const hasAttributeOrSearchFilter = useMemo(
    () =>
      Boolean(searchQuery.trim()) ||
      formatFilter !== 'all' ||
      mediaKindFilter !== 'all' ||
      orientationFilter !== 'all' ||
      favoritesOnly ||
      ratingFilter > 0 ||
      tagFilter !== 'all',
    [searchQuery, formatFilter, mediaKindFilter, orientationFilter, favoritesOnly, ratingFilter, tagFilter]
  );

  const visibleChildFolders = useMemo(() => {
    if (browseMode !== 'folders') return [];
    return filterChildFoldersByQuery(currentFolderNode, searchQuery);
  }, [browseMode, currentFolderNode, searchQuery]);

  const visibleItems = useMemo(() => {
    const scopeNested = includeNestedInFolder || hasAttributeOrSearchFilter;
    // O(1) lookup for direct folder browsing on large 10k+ image shares
    const folderScoped =
      browseMode === 'folders' && !scopeNested
        ? itemsByFolderMap.get(normalizeFolderNodePath(currentFolderPath)) || []
        : filterItemsForFolderView(items, {
            currentFolderPath,
            mode: browseMode,
            includeNestedInFolder: scopeNested,
          });
    const filtered = filterFolderGalleryItems(folderScoped, {
      query: searchQuery,
      subfolder: subfolderFilter,
      formatFilter,
      mediaKindFilter,
      orientation: orientationFilter,
      favoritesOnly,
      minRating: ratingFilter,
      tagFilter,
    });
    return sortFolderGalleryItems(filtered, sortField, sortDirection);
  }, [
    items,
    itemsByFolderMap,
    currentFolderPath,
    browseMode,
    includeNestedInFolder,
    hasAttributeOrSearchFilter,
    searchQuery,
    subfolderFilter,
    formatFilter,
    mediaKindFilter,
    orientationFilter,
    favoritesOnly,
    ratingFilter,
    tagFilter,
    sortField,
    sortDirection,
  ]);

  const visibleOtherFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base =
      browseMode === 'flat'
        ? otherFiles
        : otherFilesByFolderMap.get(normalizeFolderNodePath(currentFolderPath)) || [];
    if (!q) return base;
    return base.filter(
      (f) => f.filename.toLowerCase().includes(q) || f.ext.toLowerCase().includes(q)
    );
  }, [otherFiles, otherFilesByFolderMap, browseMode, currentFolderPath, searchQuery]);

  const orderedVisibleIds = useMemo(() => visibleItems.map((it) => it.id), [visibleItems]);

  const {
    dragBox,
    activeModifier,
    isDraggingMarquee,
    handleContainerMouseDown,
    handleContainerClickCapture,
    handleExplorerItemClick,
  } = useExplorerSelection({
    orderedVisibleIds,
    selectedIds,
    setSelectedIds,
    containerRef: galleryContainerRef,
  });

  const handleToggleSelect = useCallback(
    (id: string, e?: React.MouseEvent) => {
      handleExplorerItemClick(id, e || { shiftKey: false, ctrlKey: false, metaKey: false });
    },
    [handleExplorerItemClick]
  );

  const renderedCount = useMemo(
    () => computeProgressiveRenderCount(visibleItems.length, visibleLimit, 60),
    [visibleItems.length, visibleLimit]
  );
  const renderedItems = useMemo(
    () => visibleItems.slice(0, renderedCount),
    [visibleItems, renderedCount]
  );
  const hasMoreToRender = renderedCount < visibleItems.length;

  useEffect(() => {
    if (!hasMoreToRender || typeof IntersectionObserver === 'undefined') return;
    const node = loadMoreSentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleLimit((prev) => prev + 60);
        }
      },
      { rootMargin: '400px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMoreToRender, layoutMode]);

  const activeLightboxItem = useMemo(
    () => (lightboxItemId ? visibleItems.find((it) => it.id === lightboxItemId) || null : null),
    [lightboxItemId, visibleItems]
  );

  const activeFiltersApplied = useMemo(
    () =>
      hasActiveGalleryFilters({
        query: searchQuery,
        subfolder: subfolderFilter,
        formatFilter,
        mediaKindFilter,
        orientation: orientationFilter,
        favoritesOnly,
        minRating: ratingFilter,
        tagFilter,
      }),
    [searchQuery, subfolderFilter, formatFilter, mediaKindFilter, orientationFilter, favoritesOnly, ratingFilter, tagFilter]
  );

  const selectionStats = useMemo(
    () => summarizeSelectionStats(items, selectedIds),
    [items, selectedIds]
  );

  const handleListColumnSort = useCallback(
    (clickedField: GallerySortField) => {
      const next = toggleListSortColumn(sortField, sortDirection, clickedField);
      setSortField(next.field);
      setSortDirection(next.direction);
    },
    [sortField, sortDirection]
  );

  const actionTargets = useMemo(() => {
    if (selectedIds.size > 0) {
      return visibleItems.filter((it) => selectedIds.has(it.id));
    }
    return visibleItems;
  }, [selectedIds, visibleItems]);

  const photoActionTargets = useMemo(
    () => actionTargets.filter((it) => getGalleryMediaKind(it) === 'image'),
    [actionTargets]
  );

  const handleBatchRotateSelected = () => {
    if (actionTargets.length === 0) return;
    const targetSet = new Set(actionTargets.map((it) => it.id));
    setItems((prev) =>
      prev.map((it) =>
        targetSet.has(it.id) ? { ...it, rotationDeg: (it.rotationDeg + 90) % 360 } : it
      )
    );
    onNotify?.(`Rotated ${actionTargets.length} remote image(s) by 90°.`);
  };

  const handleBatchStarSelected = () => {
    if (actionTargets.length === 0) return;
    const targetSet = new Set(actionTargets.map((it) => it.id));
    const allStarred = actionTargets.every((it) => it.starred);
    const nextStarred = !allStarred;
    setGalleryItemsStarredBatch(metaScopeRef.current, actionTargets, nextStarred);
    setItems((prev) =>
      prev.map((it) => (targetSet.has(it.id) ? { ...it, starred: nextStarred } : it))
    );
  };

  const handleExportSelectionZip = async () => {
    if (actionTargets.length === 0 || isExportingZip) return;
    setIsExportingZip(true);
    setDownloadError(null);
    try {
      const JSZip = (await import('jszip')).default;
      const zip = new JSZip();
      const archivePaths = buildUniqueFolderArchivePaths(actionTargets);
      let added = 0;
      let failedCount = 0;
      let lastError = '';

      for (let i = 0; i < actionTargets.length; i++) {
        const target = actionTargets[i];
        let blob: Blob | null = null;

        if (!isVirtualDemo && sessionId) {
          const shareRelPath = resolveSmbMediaSharePath({
            previewUrl: target.previewUrl,
            relativePath: target.relativePath,
            share,
          });
          if (shareRelPath) {
            const res = await fetch(buildSmbFileDownloadUrl(sessionId, shareRelPath));
            if (res.ok) {
              blob = await res.blob();
            } else {
              failedCount++;
              const errText = await res.text().catch(() => '');
              lastError = formatDownloadErrorMessage(
                res.status,
                errText,
                `Could not download ${target.filename}.`
              );
            }
          }
        } else {
          blob = await resolveFolderItemBlob(target.id, target.previewUrl);
          if (!blob) failedCount++;
        }

        if (!blob || blob.size === 0) continue;
        const entryPath = archivePaths[i] || target.filename;
        zip.file(entryPath, blob, {
          compression: shouldStoreArchiveEntry(entryPath) ? 'STORE' : 'DEFLATE',
        });
        added++;
      }

      if (added === 0) {
        const msg = lastError || 'No readable file bytes could be downloaded from the SMB share.';
        setDownloadError(msg);
        onNotify?.(msg);
        return;
      }

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(zipBlob);
      const safeName = (share || 'smb_gallery').replace(/[^a-zA-Z0-9._-]+/g, '_');
      const zipFilename = sanitizeDownloadFilename(`${safeName}_${added}_smb_images.zip`, 'smb_export.zip');
      publishReadyDownload({
        url,
        filename: zipFilename,
        isBlobUrl: true,
        detail:
          failedCount > 0
            ? `${added} file(s) ready · ${failedCount} skipped`
            : `${added} file(s) ready`,
      });
      triggerBrowserFileDownload(url, zipFilename);
      onNotify?.(`Ready to save ${zipFilename} (${added} file(s)).`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'ZIP export failed.';
      setDownloadError(msg);
      onNotify?.(msg);
    } finally {
      setIsExportingZip(false);
    }
  };

  const handleDownloadSingleItem = useCallback(
    async (target: FolderGalleryItem) => {
      if (!target || downloadingItemId) return;
      const safeName = sanitizeDownloadFilename(target.filename, 'media_file');
      setDownloadError(null);

      const MAX_FETCH_TO_BLOB_BYTES = 60 * 1024 * 1024; // 60 MB

      if (!isVirtualDemo && sessionId) {
        const shareRelPath = resolveSmbMediaSharePath({
          previewUrl: target.previewUrl,
          relativePath: target.relativePath,
          share,
        });
        if (!shareRelPath) {
          const msg = `Could not resolve a valid SMB path for ${safeName}.`;
          setDownloadError(msg);
          onNotify?.(msg);
          return;
        }
        const dlUrl = buildSmbFileDownloadUrl(sessionId, shareRelPath);

        // Stream very large files directly to avoid exhausting browser memory
        if ((target.sizeBytes || 0) > MAX_FETCH_TO_BLOB_BYTES) {
          publishReadyDownload({
            url: dlUrl,
            filename: safeName,
            isBlobUrl: false,
            itemId: target.id,
            detail: 'Large file direct stream',
          });
          triggerBrowserFileDownload(dlUrl, safeName);
          onNotify?.(`Started downloading ${safeName}. If blocked, click Save.`);
          return;
        }

        setDownloadingItemId(target.id);
        try {
          const res = await fetch(dlUrl);
          if (!res.ok) {
            const errText = await res.text().catch(() => '');
            const msg = formatDownloadErrorMessage(
              res.status,
              errText,
              `Failed to download ${safeName}.`
            );
            setDownloadError(msg);
            onNotify?.(msg);
            return;
          }
          const blob = await res.blob();
          if (!blob || blob.size === 0) {
            const msg = `${safeName} returned an empty file.`;
            setDownloadError(msg);
            onNotify?.(msg);
            return;
          }
          const blobUrl = URL.createObjectURL(blob);
          publishReadyDownload({
            url: blobUrl,
            filename: safeName,
            isBlobUrl: true,
            itemId: target.id,
            detail: formatBytesCompact(blob.size),
          });
          triggerBrowserFileDownload(blobUrl, safeName);
          onNotify?.(`Ready to save ${safeName}.`);
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : `Failed to download ${safeName}.`;
          setDownloadError(msg);
          onNotify?.(msg);
        } finally {
          setDownloadingItemId(null);
        }
        return;
      }

      if (!target.previewUrl) {
        const msg = 'No downloadable URL is available for this file.';
        setDownloadError(msg);
        onNotify?.(msg);
        return;
      }

      setDownloadingItemId(target.id);
      try {
        const blob = await resolveFolderItemBlob(target.id, target.previewUrl);
        if (blob && blob.size > 0) {
          const blobUrl = URL.createObjectURL(blob);
          publishReadyDownload({
            url: blobUrl,
            filename: safeName,
            isBlobUrl: true,
            itemId: target.id,
            detail: formatBytesCompact(blob.size),
          });
          triggerBrowserFileDownload(blobUrl, safeName);
          onNotify?.(`Ready to save ${safeName}.`);
        } else {
          publishReadyDownload({
            url: target.previewUrl,
            filename: safeName,
            isBlobUrl: false,
            itemId: target.id,
          });
          triggerBrowserFileDownload(target.previewUrl, safeName);
          onNotify?.(`Downloading ${safeName}. If blocked, click Save.`);
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : `Failed to download ${safeName}.`;
        setDownloadError(msg);
        onNotify?.(msg);
      } finally {
        setDownloadingItemId(null);
      }
    },
    [downloadingItemId, isVirtualDemo, sessionId, share, publishReadyDownload, onNotify]
  );

  const handleDownloadDemoOtherFile = useCallback(
    (file: SmbRemoteFileRecord) => {
      const safeName = sanitizeDownloadFilename(file.filename, 'file.txt');
      const note = `${file.filename}\nPath: ${file.relativePath}\nSize: ${file.sizeBytes} bytes\n`;
      const blob = new Blob([note], { type: 'text/plain;charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);
      publishReadyDownload({
        url: blobUrl,
        filename: safeName,
        isBlobUrl: true,
        detail: 'Demo file metadata',
      });
      triggerBrowserFileDownload(blobUrl, safeName);
      onNotify?.(`Ready to save ${safeName}.`);
    },
    [publishReadyDownload, onNotify]
  );

  const handleCancelFolderDownload = useCallback(() => {
    folderDownloadAbortRef.current?.abort();
  }, []);

  const handleDownloadFolder = useCallback(
    async (folderPath: string, folderName: string, isTruncated = false) => {
      if (folderDownloadProgress) return;
      setDownloadError(null);
      const entries = collectSmbFolderDownloadEntries({
        folderPath,
        items,
        otherFiles,
      });

      if (entries.length === 0) {
        const msg = `No indexed files found inside "${folderName || share || 'this folder'}".`;
        setDownloadError(msg);
        onNotify?.(msg);
        return;
      }

      const abortController = new AbortController();
      folderDownloadAbortRef.current = abortController;
      const displayLabel = folderName || share || 'Share Root';
      setFolderDownloadProgress({
        folderPath: normalizeFolderNodePath(folderPath),
        folderName: displayLabel,
        completed: 0,
        total: entries.length,
      });

      try {
        const JSZip = (await import('jszip')).default;
        const zip = new JSZip();
        let added = 0;
        let failedCount = 0;
        let lastError = '';

        for (let i = 0; i < entries.length; i++) {
          if (abortController.signal.aborted) {
            onNotify?.(`Canceled downloading "${displayLabel}".`);
            return;
          }
          const entry = entries[i];
          let blob: Blob | null = null;

          if (entry.kind === 'media' && entry.mediaItem) {
            if (!isVirtualDemo && sessionId) {
              const shareRelPath = resolveSmbMediaSharePath({
                previewUrl: entry.mediaItem.previewUrl,
                relativePath: entry.relativePath,
                share,
              });
              if (shareRelPath) {
                const res = await fetch(buildSmbFileDownloadUrl(sessionId, shareRelPath), {
                  signal: abortController.signal,
                });
                if (res.ok) {
                  blob = await res.blob();
                } else {
                  failedCount++;
                  const errText = await res.text().catch(() => '');
                  lastError = formatDownloadErrorMessage(
                    res.status,
                    errText,
                    `Could not download ${entry.filename}.`
                  );
                }
              } else {
                failedCount++;
                lastError = `Missing valid SMB path for ${entry.filename}.`;
              }
            } else {
              blob = await resolveFolderItemBlob(entry.mediaItem.id, entry.mediaItem.previewUrl);
              if (!blob) failedCount++;
            }
          } else if (entry.kind === 'other' && entry.otherFile) {
            if (!isVirtualDemo && sessionId && entry.relativePath) {
              const res = await fetch(buildSmbFileDownloadUrl(sessionId, entry.relativePath), {
                signal: abortController.signal,
              });
              if (res.ok) {
                blob = await res.blob();
              } else {
                failedCount++;
                const errText = await res.text().catch(() => '');
                lastError = formatDownloadErrorMessage(
                  res.status,
                  errText,
                  `Could not download ${entry.filename}.`
                );
              }
            } else {
              const note = `${entry.otherFile.filename}\nPath: ${entry.otherFile.relativePath}\nSize: ${entry.otherFile.sizeBytes} bytes\n`;
              blob = new Blob([note], { type: 'text/plain;charset=utf-8' });
            }
          }

          if (blob && blob.size > 0) {
            zip.file(entry.archivePath, blob, {
              compression: shouldStoreArchiveEntry(entry.archivePath) ? 'STORE' : 'DEFLATE',
            });
            added++;
          }

          setFolderDownloadProgress({
            folderPath: normalizeFolderNodePath(folderPath),
            folderName: displayLabel,
            completed: i + 1,
            total: entries.length,
          });
        }

        if (abortController.signal.aborted) {
          onNotify?.(`Canceled downloading "${displayLabel}".`);
          return;
        }

        if (added === 0) {
          const msg = lastError || `No readable files could be downloaded from "${displayLabel}".`;
          setDownloadError(msg);
          onNotify?.(msg);
          return;
        }

        const zipBlob = await zip.generateAsync({ type: 'blob' });
        const zipName = buildSmbFolderZipFilename(folderPath, share || 'smb_share', added);
        const url = URL.createObjectURL(zipBlob);
        const partialSuffix =
          isTruncated && !isVirtualDemo
            ? ' · partially indexed folder'
            : failedCount > 0
              ? ` · ${failedCount} skipped`
              : '';
        publishReadyDownload({
          url,
          filename: zipName,
          isBlobUrl: true,
          detail: `${added} file(s) from "${displayLabel}" (${formatBytesCompact(zipBlob.size)})${partialSuffix}`,
        });
        triggerBrowserFileDownload(url, zipName);

        const partialNote =
          isTruncated && !isVirtualDemo
            ? ' (folder was partially indexed—use "Load All in Folder" first for remaining files)'
            : '';
        onNotify?.(`Ready to save ${zipName} (${added} file(s)).${partialNote}`);
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === 'AbortError') {
          onNotify?.(`Canceled downloading "${displayLabel}".`);
          return;
        }
        const msg = err instanceof Error ? err.message : 'Folder download failed.';
        setDownloadError(msg);
        onNotify?.(msg);
      } finally {
        folderDownloadAbortRef.current = null;
        setFolderDownloadProgress(null);
      }
    },
    [folderDownloadProgress, items, otherFiles, isVirtualDemo, sessionId, share, publishReadyDownload, onNotify]
  );

  const accessibleShares = useMemo(
    () => probedShares.filter((s) => s.accessible),
    [probedShares]
  );

  const isConnected = Boolean(sessionId);

  return (
    <section aria-label="Online SMB Gallery Studio" className="space-y-5">
      {/* Studio Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 px-0.5">
        <div className="space-y-1 min-w-0">
          {embedded ? (
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight">
              Online SMB
            </h2>
          ) : (
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight">
              Online SMB Gallery
            </h1>
          )}
          <p className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400 leading-relaxed break-words">
            {isConnected ? (
              <>
                {connectedUnc} · {connectedDialect} ·{' '}
                {browseMode === 'flat' && visibleItems.length !== items.length
                  ? `${visibleItems.length} of ${items.length} ${hasNonImageMedia ? 'items' : 'images'}`
                  : `${folderTree.totalCount || items.length} ${hasNonImageMedia ? 'items' : 'images'}`}
                {' · '}
                {totalFolderCount || subfolders.length} folder{(totalFolderCount || subfolders.length) === 1 ? '' : 's'}
                {otherFiles.length > 0 ? ` · ${otherFiles.length} file${otherFiles.length === 1 ? '' : 's'}` : ''}
                {totalBytes > 0 ? ` · ${formatBytesCompact(totalBytes)}` : ''}
                {starredCount > 0 ? ` · ${starredCount} starred` : ''}
                {truncatedNotice || foldersTruncatedNotice ? ' · Partial index' : ''}
              </>
            ) : (
              'SMB2 / SMB3 · Port 445 · LAN Device Discovery · Stream & Play Remote NAS Media'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!embedded && onOpenLocalGallery && (
            <button
              type="button"
              onClick={onOpenLocalGallery}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20 text-[#111113] dark:text-[#F4F4F6] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Local Folder</span>
            </button>
          )}

          {isConnected && (
            <>
              <button
                type="button"
                onClick={() => setShowConnectionWorkbench((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20 text-[#111113] dark:text-[#F4F4F6] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Server className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>{showConnectionWorkbench ? 'Hide Devices' : 'Switch Share'}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  handleDownloadFolder(
                    currentFolderPath,
                    currentFolderPath ? currentFolderNode.name : share || 'Share Root',
                    Boolean(currentFolderNode.folderTruncated)
                  )
                }
                disabled={
                  Boolean(folderDownloadProgress) ||
                  (items.length === 0 && otherFiles.length === 0)
                }
                aria-label={
                  currentFolderPath
                    ? `Download folder ${currentFolderNode.name} as ZIP`
                    : `Download share ${share || 'root'} as ZIP`
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/60 disabled:opacity-45 text-[#111113] dark:text-[#F4F4F6] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {folderDownloadProgress &&
                folderDownloadProgress.folderPath === normalizeFolderNodePath(currentFolderPath) ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
                ) : (
                  <Download className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                )}
                <span>
                  {folderDownloadProgress &&
                  folderDownloadProgress.folderPath === normalizeFolderNodePath(currentFolderPath)
                    ? `Zipping ${folderDownloadProgress.completed}/${folderDownloadProgress.total}`
                    : currentFolderPath
                      ? 'Download Folder'
                      : 'Download Share'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleConnectShare()}
                disabled={isConnecting}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isConnecting ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>

              <button
                type="button"
                onClick={handleDisconnectShare}
                aria-label="Disconnect SMB share"
                className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Unplug className="w-3.5 h-3.5" />
                <span>Disconnect</span>
              </button>
            </>
          )}
        </div>
      </header>

      {/* Discovery & SMB Connection Workbench */}
      {(!isConnected || showConnectionWorkbench) && (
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

              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                <div className="flex items-center gap-1.5">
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
                    className="w-36 h-9 px-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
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
                <p className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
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
      )}

      {/* Connected Online Gallery Content */}
      {isConnected && (items.length > 0 || otherFiles.length > 0 || totalFolderCount > 0) && (
        <>
          <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl divide-y divide-[#E2E2DF]/70 dark:divide-white/[0.06] overflow-hidden">
            {/* Folder Breadcrumb Bar & Organization Mode Toggle */}
            <FolderBreadcrumbBar
              rootLabel={share || 'Share Root'}
              currentFolderPath={currentFolderPath}
              browseMode={browseMode}
              includeNestedInFolder={includeNestedInFolder}
              currentHasSubfolders={currentFolderNode.subfolderCount > 0}
              showSidebar={showFolderSidebar}
              totalCount={items.length}
              onToggleSidebar={() => setShowFolderSidebar((v) => !v)}
              onNavigateFolder={handleNavigateFolder}
              onChangeBrowseMode={handleChangeBrowseMode}
              onToggleIncludeNested={() => setIncludeNestedInFolder((v) => !v)}
            />

            {/* Row 1: Search, Filters, Sort, Zoom & Layout Switch */}
            <div className="p-3 sm:px-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0 basis-full xl:basis-auto">
                <div className="relative w-full sm:w-52 lg:w-60">
                  <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search name or tag..."
                    aria-label="Search remote SMB images"
                    className="w-full h-8.5 pl-8 pr-7 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {hasNonImageMedia && (
                  <select
                    aria-label="Filter by media type"
                    value={mediaKindFilter}
                    onChange={(e) => setMediaKindFilter(e.target.value as GalleryMediaKindFilter)}
                    className="h-8.5 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="all">All Media ({items.length})</option>
                    {mediaCounts.image > 0 && (
                      <option value="image">Photos ({mediaCounts.image})</option>
                    )}
                    {mediaCounts.video > 0 && (
                      <option value="video">Videos ({mediaCounts.video})</option>
                    )}
                    {mediaCounts.audio > 0 && (
                      <option value="audio">Audio ({mediaCounts.audio})</option>
                    )}
                  </select>
                )}

                {availableFormats.length > 1 && (
                  <select
                    aria-label="Filter by image format"
                    value={formatFilter}
                    onChange={(e) => setFormatFilter(e.target.value)}
                    className="h-8.5 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="all">All Formats</option>
                    {availableFormats.map((fmt) => (
                      <option key={fmt} value={fmt}>
                        {fmt}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  aria-label="Filter by orientation"
                  value={orientationFilter}
                  onChange={(e) =>
                    setOrientationFilter(e.target.value as GalleryOrientationFilter)
                  }
                  className="h-8.5 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="all">All Ratios</option>
                  <option value="landscape">Landscape</option>
                  <option value="portrait">Portrait</option>
                  <option value="square">Square</option>
                </select>

                <button
                  type="button"
                  onClick={() => setFavoritesOnly((prev) => !prev)}
                  aria-pressed={favoritesOnly}
                  aria-label="Filter starred favorites"
                  className={`h-8.5 inline-flex items-center gap-1.5 px-2.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    favoritesOnly
                      ? 'bg-amber-500 border-amber-500 text-white'
                      : 'bg-[#F6F6F4] dark:bg-[#09090B] border-[#E2E2DF] dark:border-white/[0.08] text-zinc-700 dark:text-zinc-300 hover:border-amber-400'
                  }`}
                >
                  <Star className={`w-3.5 h-3.5 ${favoritesOnly ? 'fill-white' : ''}`} />
                  <span className="font-mono tabular-nums">{starredCount}</span>
                </button>

                <select
                  aria-label="Filter by minimum rating"
                  value={ratingFilter}
                  onChange={(e) => setRatingFilter(Number(e.target.value) || 0)}
                  className="h-8.5 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
                >
                  <option value={0}>All Ratings</option>
                  <option value={5}>5 ★</option>
                  <option value={4}>4+ ★</option>
                  <option value={3}>3+ ★</option>
                  <option value={2}>2+ ★</option>
                  <option value={1}>1+ ★</option>
                </select>

                {availableTags.length > 0 && (
                  <select
                    aria-label="Filter by tag"
                    value={tagFilter}
                    onChange={(e) => setTagFilter(e.target.value)}
                    className="h-8.5 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer max-w-[140px]"
                  >
                    <option value="all">All Tags</option>
                    {availableTags.map((entry) => (
                      <option key={entry.tag} value={entry.tag}>
                        #{entry.tag} ({entry.count})
                      </option>
                    ))}
                  </select>
                )}

                {activeFiltersApplied && (
                  <button
                    type="button"
                    onClick={resetGalleryFilters}
                    aria-label="Reset all gallery filters"
                    className="h-8.5 inline-flex items-center gap-1 px-2.5 rounded-xl text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
                <div className="flex items-center">
                  <select
                    aria-label="Sort SMB gallery by"
                    value={sortField}
                    onChange={(e) => setSortField(e.target.value as GallerySortField)}
                    className="h-8.5 px-2.5 rounded-l-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-medium text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="name">Name</option>
                    <option value="date">Date</option>
                    <option value="size">Size</option>
                    <option value="resolution">Resolution</option>
                    <option value="aspect">Aspect Ratio</option>
                    <option value="rating">Rating</option>
                    <option value="folder">Folder</option>
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'))
                    }
                    aria-label={`Sort direction: ${sortDirection === 'asc' ? 'Ascending' : 'Descending'}`}
                    className="h-8.5 inline-flex items-center gap-1 px-2.5 rounded-r-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-l-0 border-[#E2E2DF] dark:border-white/[0.08] text-xs font-medium text-[#111113] dark:text-[#F4F4F6] hover:bg-[#EEEEEC] dark:hover:bg-[#18181D] transition-colors cursor-pointer"
                  >
                    {sortDirection === 'asc' ? (
                      <ArrowUpNarrowWide className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    ) : (
                      <ArrowDownWideNarrow className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    )}
                    <span className="hidden sm:inline">
                      {sortDirection === 'asc' ? 'Asc' : 'Desc'}
                    </span>
                  </button>
                </div>

                {layoutMode !== 'list' && (
                  <div className="flex items-center gap-1 px-2 h-8.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => setGridZoom((z) => Math.max(1, z - 1))}
                      aria-label="Smaller thumbnails"
                      className="text-zinc-500 hover:text-[#111113] dark:hover:text-white cursor-pointer"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="range"
                      min={1}
                      max={5}
                      step={1}
                      value={gridZoom}
                      onChange={(e) => setGridZoom(Number(e.target.value))}
                      aria-label="Thumbnail zoom size"
                      className="w-12 sm:w-14 accent-blue-600 cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => setGridZoom((z) => Math.min(5, z + 1))}
                      aria-label="Larger thumbnails"
                      className="text-zinc-500 hover:text-[#111113] dark:hover:text-white cursor-pointer"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {layoutMode === 'grid' && (
                  <button
                    type="button"
                    onClick={() =>
                      setGridFitMode((m) => (m === 'cover' ? 'contain' : 'cover'))
                    }
                    aria-label={`Thumbnail framing: ${gridFitMode}`}
                    className="h-8.5 inline-flex items-center gap-1 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-medium text-[#111113] dark:text-[#F4F4F6] hover:bg-[#EEEEEC] dark:hover:bg-[#18181D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {gridFitMode === 'cover' ? (
                      <Maximize className="w-3.5 h-3.5 text-zinc-500" />
                    ) : (
                      <Minimize className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    )}
                    <span>{gridFitMode === 'cover' ? 'Fill' : 'Fit'}</span>
                  </button>
                )}

                <div
                  role="group"
                  aria-label="SMB gallery layout mode"
                  className="inline-flex p-0.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] shrink-0"
                >
                  {(
                    [
                      { id: 'grid', label: 'Grid', icon: LayoutGrid },
                      { id: 'masonry', label: 'Masonry', icon: Columns3 },
                      { id: 'list', label: 'List', icon: ListIcon },
                    ] as const
                  ).map(({ id, label, icon: Icon }) => {
                    const active = layoutMode === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setLayoutMode(id)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-white dark:bg-[#1E1E26] text-[#111113] dark:text-white shadow-xs'
                            : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Row 2: Curation, Studio Handoffs & ZIP Export */}
            <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-[#F6F6F4]/60 dark:bg-white/[0.015]">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    const visibleIds = visibleItems.map((i) => i.id);
                    const allSelected =
                      visibleIds.length > 0 &&
                      visibleIds.every((id) => selectedIds.has(id));
                    if (allSelected) {
                      setSelectedIds(new Set());
                    } else {
                      setSelectedIds(new Set(visibleIds));
                    }
                  }}
                  className="font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {visibleItems.length > 0 &&
                  visibleItems.every((it) => selectedIds.has(it.id))
                    ? `Deselect All (${visibleItems.length})`
                    : `Select Visible (${visibleItems.length})`}
                </button>

                {selectionStats.count > 0 && (
                  <>
                    <span
                      data-testid="smb-selection-summary"
                      className="text-zinc-600 dark:text-zinc-300 font-mono tabular-nums text-[11px]"
                    >
                      · {selectionStats.count} selected
                      {selectionStats.totalBytes > 0
                        ? ` (${formatBytesCompact(selectionStats.totalBytes)})`
                        : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedIds(new Set())}
                      className="text-zinc-500 hover:text-[#111113] dark:hover:text-white font-medium cursor-pointer"
                    >
                      Clear
                    </button>
                  </>
                )}

                <span aria-hidden="true" className="hidden sm:inline text-zinc-300 dark:text-zinc-700">
                  ·
                </span>

                <button
                  type="button"
                  onClick={handleBatchStarSelected}
                  disabled={actionTargets.length === 0}
                  className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-amber-600 dark:hover:text-amber-400 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Star className="w-3.5 h-3.5 text-amber-500" />
                  <span>Star</span>
                </button>

                <button
                  type="button"
                  onClick={handleBatchRotateSelected}
                  disabled={actionTargets.length === 0}
                  className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Rotate 90°</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mr-0.5">
                  Send {selectedIds.size > 0 ? selectedIds.size : `visible (${actionTargets.length})`} to:
                </span>

                {onStageInTray && (
                  <button
                    type="button"
                    disabled={photoActionTargets.length === 0}
                    onClick={() => onStageInTray(toScrapedImages(photoActionTargets, share))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/60 text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>+ Tray</span>
                  </button>
                )}

                {onSendToImageEditor && (
                  <button
                    type="button"
                    disabled={photoActionTargets.length === 0}
                    onClick={() => onSendToImageEditor(toScrapedImages(photoActionTargets, share))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06] text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Edit Photo</span>
                  </button>
                )}

                {onSendToGifMaker && (
                  <button
                    type="button"
                    disabled={photoActionTargets.length === 0}
                    onClick={() => onSendToGifMaker(toScrapedImages(photoActionTargets, share))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06] text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Film className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>GIF89a</span>
                  </button>
                )}

                {onSendToHumanClassifier && (
                  <button
                    type="button"
                    disabled={photoActionTargets.length === 0}
                    onClick={() => onSendToHumanClassifier(toScrapedImages(photoActionTargets, share))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06] text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Face Sort</span>
                  </button>
                )}

                {onSendToGemmaCaptioner && (
                  <button
                    type="button"
                    disabled={photoActionTargets.length === 0}
                    onClick={() => onSendToGemmaCaptioner(toScrapedImages(photoActionTargets, share))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06] text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>AI Assistant</span>
                  </button>
                )}

                {onSendToImageGen && (
                  <button
                    type="button"
                    disabled={photoActionTargets.length === 0}
                    onClick={() => {
                      const converted = toScrapedImages(photoActionTargets, share);
                      onSendToImageGen(converted.length === 1 ? converted[0] : converted);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06] text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>{photoActionTargets.length > 1 ? 'Batch AI Edit' : 'AI Edit'}</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={actionTargets.length === 0 || isExportingZip}
                  onClick={handleExportSelectionZip}
                  className="inline-flex items-center gap-1.5 sm:ml-1.5 sm:pl-2 sm:border-l sm:border-[#E2E2DF] sm:dark:border-white/[0.08] px-2.5 py-1 rounded-lg bg-[#111113] dark:bg-white text-white dark:text-[#111113] hover:opacity-90 disabled:opacity-40 text-xs font-semibold transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isExportingZip ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>{isExportingZip ? 'Zipping...' : 'Export .ZIP'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Folder Tree Sidebar + Subfolder Cards & Marquee Gallery */}
          <div
            className={`grid grid-cols-1 gap-5 items-start ${
              showFolderSidebar ? 'lg:grid-cols-[248px_minmax(0,1fr)]' : ''
            }`}
          >
            {showFolderSidebar && (
              <motion.div
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="min-w-0"
              >
                <FolderTreeSidebar
                  root={folderTree}
                  currentFolderPath={currentFolderPath}
                  browseMode={browseMode}
                  expandedPaths={expandedFolderPaths}
                  onSelectFolder={handleNavigateFolder}
                  onSelectAllFlat={() => handleChangeBrowseMode('flat')}
                  onToggleExpand={handleToggleExpandFolder}
                />
              </motion.div>
            )}

            <div className="min-w-0 space-y-5">
              {isLoadingFolder && (
                <div className="fv-surface border border-blue-500/25 rounded-xl px-4 py-3 space-y-2" role="status" aria-live="polite">
                  <div className="flex items-center gap-2 text-xs font-medium text-blue-600 dark:text-blue-400">
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    <span>Loading folder contents…</span>
                  </div>
                  <div className="h-1 w-full rounded-full bg-blue-500/15 fv-loading-bar" />
                </div>
              )}
              {browseMode === 'folders' && currentFolderNode.folderTruncated && !isVirtualDemo && (
                <div className="fv-surface border border-blue-500/30 bg-blue-50/40 dark:bg-blue-950/20 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-zinc-700 dark:text-zinc-300">
                    This folder was partially indexed during the share-wide scan.
                  </span>
                  <button
                    type="button"
                    disabled={isLoadingFolder}
                    onClick={() => handleLoadFullFolder(currentFolderPath)}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isLoadingFolder && <Loader2 className="w-3 h-3 animate-spin" />}
                    <span>{isLoadingFolder ? 'Loading...' : 'Load All in Folder'}</span>
                  </button>
                </div>
              )}

              {folderDownloadProgress && (
                <div
                  className="fv-surface border border-blue-500/30 rounded-xl px-4 py-3 space-y-2"
                  role="status"
                  aria-live="polite"
                  data-testid="smb-folder-download-progress"
                >
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 font-medium text-blue-600 dark:text-blue-400 min-w-0">
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      <span className="truncate">
                        Downloading &ldquo;{folderDownloadProgress.folderName}&rdquo; ({folderDownloadProgress.completed}/{folderDownloadProgress.total})…
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleCancelFolderDownload}
                      className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:text-rose-600 dark:hover:text-rose-400 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                  <div className="h-1 w-full rounded-full bg-blue-500/15 fv-loading-bar" />
                </div>
              )}

              {downloadError && !folderDownloadProgress && (
                <div
                  className="fv-surface border border-rose-500/35 bg-rose-50/70 dark:bg-rose-950/25 rounded-xl px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                  role="alert"
                  data-testid="smb-download-error"
                >
                  <span className="text-rose-700 dark:text-rose-300 font-medium break-words">
                    {downloadError}
                  </span>
                  <button
                    type="button"
                    onClick={() => setDownloadError(null)}
                    aria-label="Dismiss download error"
                    className="p-1 rounded-md text-rose-500 hover:text-rose-700 dark:hover:text-rose-200 cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {readyDownload && !folderDownloadProgress && (
                <div
                  className="fv-surface border border-blue-500/35 bg-blue-50/60 dark:bg-blue-950/25 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs"
                  role="status"
                  aria-live="polite"
                  data-testid="smb-ready-download"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    <div className="min-w-0">
                      <span className="font-semibold text-[#111113] dark:text-[#F4F4F6] truncate block">
                        Ready to save: {readyDownload.filename}
                      </span>
                      {readyDownload.detail && (
                        <span className="text-[11px] text-zinc-600 dark:text-zinc-400 block truncate">
                          {readyDownload.detail}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={readyDownload.url}
                      download={readyDownload.filename}
                      data-testid="smb-ready-download-link"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold transition-colors whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Save File</span>
                    </a>
                    <button
                      type="button"
                      onClick={dismissReadyDownload}
                      aria-label="Dismiss saved download link"
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-[#111113] dark:hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {browseMode === 'folders' && visibleChildFolders.length > 0 && (
                <FolderCardGrid
                  folders={visibleChildFolders}
                  onOpenFolder={handleNavigateFolder}
                  onDownloadFolder={(folder: FolderTreeNode) =>
                    void handleDownloadFolder(
                      folder.path,
                      folder.name,
                      Boolean(folder.folderTruncated)
                    )
                  }
                  downloadingFolderPath={folderDownloadProgress?.folderPath ?? null}
                />
              )}

              {visibleItems.length === 0 ? (
                visibleChildFolders.length === 0 && visibleOtherFiles.length === 0 ? (
                  <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-10 text-center space-y-3">
                    <p className="text-sm font-medium text-[#111113] dark:text-[#F4F4F6]">
                      {activeFiltersApplied
                        ? 'No remote photos match your current filter.'
                        : currentFolderNode.folderSkipped
                          ? 'Access to this folder was denied by the SMB server.'
                          : 'This folder has no photos directly inside.'}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {activeFiltersApplied && (
                        <button
                          type="button"
                          onClick={resetGalleryFilters}
                          className="px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors cursor-pointer"
                        >
                          Reset Filters
                        </button>
                      )}
                      {browseMode === 'folders' && currentFolderPath && (
                        <button
                          type="button"
                          onClick={() => handleNavigateFolder('')}
                          className="px-3.5 py-2 rounded-xl bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500/60 transition-colors cursor-pointer"
                        >
                          Back to Share Root
                        </button>
                      )}
                      {browseMode === 'folders' && (
                        <button
                          type="button"
                          onClick={() => handleChangeBrowseMode('flat')}
                          className="px-3.5 py-2 rounded-xl bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500/60 transition-colors cursor-pointer"
                        >
                          View All Flat
                        </button>
                      )}
                    </div>
                  </div>
                ) : null
              ) : (
                <div className="space-y-2.5">
                  {browseMode === 'folders' && visibleChildFolders.length > 0 && (
                    <h2 className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 px-0.5">
                      {includeNestedInFolder || hasAttributeOrSearchFilter
                        ? 'Matching Photos'
                        : 'Photos in this Folder'}{' '}
                      <span className="font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                        ({visibleItems.length})
                      </span>
                    </h2>
                  )}

                  <div
                    ref={galleryContainerRef}
                    onMouseDown={handleContainerMouseDown}
                    onClickCapture={handleContainerClickCapture}
                    className="relative select-none"
                  >
              <MarqueeSelectionBox
                box={dragBox}
                selectedCount={selectedIds.size}
                modifier={activeModifier}
              />
              {isDraggingMarquee && (
                <div className="fixed bottom-4 right-4 z-40 px-3 py-1.5 rounded-full bg-[#111113] text-white text-[11px] font-mono shadow-lg pointer-events-none">
                  Selecting ({selectedIds.size})
                </div>
              )}

              {layoutMode === 'grid' && (
                <div
                  data-testid="smb-gallery-grid"
                  className={`grid ${getGridColumnClasses(gridZoom)} gap-4`}
                >
                  {renderedItems.map((item, idx) => (
                    <FolderGalleryCard
                      key={item.id}
                      item={item}
                      cardIndex={idx}
                      variant="grid"
                      gridFitMode={gridFitMode}
                      isSelected={selectedIds.has(item.id)}
                      onOpenLightbox={setLightboxItemId}
                      onToggleSelect={handleToggleSelect}
                      onToggleStar={handleToggleStar}
                      onRotateItem={handleRotateItem}
                      onDownloadItem={(it) => void handleDownloadSingleItem(it)}
                      isDownloading={downloadingItemId === item.id}
                    />
                  ))}
                </div>
              )}

              {layoutMode === 'masonry' && (
                <div
                  data-testid="smb-gallery-masonry"
                  className={`${getMasonryColumnClasses(gridZoom)} gap-4`}
                >
                  {renderedItems.map((item, idx) => (
                    <FolderGalleryCard
                      key={item.id}
                      item={item}
                      cardIndex={idx}
                      variant="masonry"
                      gridFitMode={gridFitMode}
                      isSelected={selectedIds.has(item.id)}
                      onOpenLightbox={setLightboxItemId}
                      onToggleSelect={handleToggleSelect}
                      onToggleStar={handleToggleStar}
                      onRotateItem={handleRotateItem}
                      onDownloadItem={(it) => void handleDownloadSingleItem(it)}
                      isDownloading={downloadingItemId === item.id}
                    />
                  ))}
                </div>
              )}

              {layoutMode === 'list' && (
                <div
                  data-testid="smb-gallery-list"
                  className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl overflow-hidden"
                >
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#E2E2DF] dark:border-white/[0.08] text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                          <th className="py-2.5 pl-4 pr-2 w-10">Sel</th>
                          {(
                            [
                              { id: 'name', label: 'File', extraClass: 'py-2.5 px-3' },
                              { id: 'folder', label: 'Subfolder', extraClass: 'py-2.5 px-3 hidden md:table-cell' },
                              { id: 'resolution', label: 'Format / Dimensions', extraClass: 'py-2.5 px-3 hidden sm:table-cell' },
                              { id: 'size', label: 'Size', extraClass: 'py-2.5 px-3 hidden lg:table-cell' },
                              { id: 'date', label: 'Modified', extraClass: 'py-2.5 px-3 hidden xl:table-cell' },
                            ] as const
                          ).map((col) => {
                            const active = sortField === col.id;
                            return (
                              <th key={col.id} className={col.extraClass}>
                                <button
                                  type="button"
                                  onClick={() => handleListColumnSort(col.id)}
                                  className={`inline-flex items-center gap-1 uppercase tracking-wider font-semibold hover:text-[#111113] dark:hover:text-white transition-colors cursor-pointer ${
                                    active ? 'text-blue-600 dark:text-blue-400' : ''
                                  }`}
                                >
                                  <span>{col.label}</span>
                                  {active &&
                                    (sortDirection === 'asc' ? (
                                      <ArrowUp className="w-3 h-3" />
                                    ) : (
                                      <ArrowDown className="w-3 h-3" />
                                    ))}
                                </button>
                              </th>
                            );
                          })}
                          <th className="py-2.5 pl-3 pr-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E2DF]/70 dark:divide-white/[0.06] text-xs">
                        {renderedItems.map((item) => {
                          const selected = selectedIds.has(item.id);
                          return (
                            <tr
                              key={item.id}
                              data-selectable-id={item.id}
                              data-selected={selected ? 'true' : 'false'}
                              onClick={(e) => handleExplorerItemClick(item.id, e)}
                              className={`transition-colors cursor-pointer ${
                                selected
                                  ? 'bg-blue-50/70 dark:bg-blue-950/30'
                                  : 'hover:bg-[#F6F6F4] dark:hover:bg-white/[0.03]'
                              }`}
                            >
                              <td className="py-2 pl-4 pr-2">
                                <input
                                  type="checkbox"
                                  checked={selected}
                                  onChange={() => handleToggleSelect(item.id)}
                                  onClick={(e) => e.stopPropagation()}
                                  aria-label={`Select ${item.filename}`}
                                  className="rounded border-zinc-300 dark:border-zinc-700 accent-blue-600 cursor-pointer"
                                />
                              </td>
                              <td className="py-2 px-3">
                                <div className="flex items-center gap-3 min-w-0">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setLightboxItemId(item.id);
                                    }}
                                    className="w-11 h-8 rounded-md overflow-hidden bg-[#EEEEEC] dark:bg-[#09090B] shrink-0 cursor-pointer flex items-center justify-center"
                                  >
                                    {getGalleryMediaKind(item) === 'video' ? (
                                      <VideoPosterThumb
                                        previewUrl={item.previewUrl}
                                        thumbnailUrl={item.thumbnailUrl}
                                        filename={item.filename}
                                        rotationDeg={item.rotationDeg}
                                      />
                                    ) : getGalleryMediaKind(item) === 'audio' ? (
                                      <span className="w-full h-full bg-[#142029] text-emerald-400 flex items-center justify-center">
                                        <Music className="w-4 h-4" />
                                      </span>
                                    ) : (
                                      /* eslint-disable-next-line @next/next/no-img-element */
                                      <img
                                        src={item.thumbnailUrl || item.previewUrl}
                                        alt={item.filename}
                                        referrerPolicy="no-referrer"
                                        className="w-full h-full object-cover"
                                        style={
                                          item.rotationDeg
                                            ? { transform: `rotate(${item.rotationDeg}deg)` }
                                            : undefined
                                        }
                                        loading="lazy"
                                        decoding="async"
                                      />
                                    )}
                                  </button>
                                  <span
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setLightboxItemId(item.id);
                                    }}
                                    className="font-semibold text-[#111113] dark:text-[#F4F4F6] truncate max-w-[220px] hover:underline cursor-pointer"
                                  >
                                    {item.filename}
                                  </span>
                                </div>
                              </td>
                              <td className="py-2 px-3 hidden md:table-cell font-mono text-zinc-500 dark:text-zinc-400">
                                {item.subfolder}
                              </td>
                              <td className="py-2 px-3 hidden sm:table-cell font-mono tabular-nums text-zinc-600 dark:text-zinc-300">
                                {item.format}
                                {getGalleryMediaKind(item) !== 'image' && item.durationSec ? (
                                  <span> · {formatMediaDuration(item.durationSec)}</span>
                                ) : null}
                                {item.width > 0 && item.height > 0 && (
                                  <span>
                                    {' '}· {item.width}×{item.height}
                                    {getGalleryMediaKind(item) === 'image'
                                      ? ` (${formatMegapixels(item.width, item.height)})`
                                      : ''}
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 hidden lg:table-cell font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                                {formatBytesCompact(item.sizeBytes)}
                              </td>
                              <td className="py-2 px-3 hidden xl:table-cell font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                                {formatGalleryDate(item.lastModified)}
                              </td>
                              <td className="py-2 pl-3 pr-4 text-right">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    disabled={downloadingItemId === item.id}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleDownloadSingleItem(item);
                                    }}
                                    aria-label={`Download ${item.filename}`}
                                    title={`Download ${item.filename}`}
                                    className="p-1.5 rounded-lg text-zinc-400 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-60 transition-colors cursor-pointer"
                                  >
                                    {downloadingItemId === item.id ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
                                    ) : (
                                      <Download className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                  {getGalleryMediaKind(item) !== 'audio' && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleRotateItem(item.id);
                                      }}
                                      aria-label={`Rotate ${item.filename} 90 degrees`}
                                      className="p-1.5 rounded-lg text-zinc-400 hover:text-[#111113] dark:hover:text-white transition-colors cursor-pointer"
                                    >
                                      <RotateCw className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleToggleStar(item.id);
                                    }}
                                    aria-label={`Star ${item.filename}`}
                                    className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                      item.starred
                                        ? 'text-amber-500'
                                        : 'text-zinc-400 hover:text-amber-500'
                                    }`}
                                  >
                                    <Star
                                      className={`w-3.5 h-3.5 ${item.starred ? 'fill-amber-500' : ''}`}
                                    />
                                  </button>
                                  {onSendToImageEditor && getGalleryMediaKind(item) === 'image' && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onSendToImageEditor(toScrapedImages([item], share));
                                      }}
                                      aria-label={`Edit ${item.filename} in Photo Editor`}
                                      className="p-1.5 rounded-lg text-zinc-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                                    >
                                      <SlidersHorizontal className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setLightboxItemId(item.id);
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F6F6F4] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] text-[11px] font-semibold text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500 cursor-pointer"
                                  >
                                    {getGalleryMediaKind(item) !== 'image' && (
                                      <Play className="w-3 h-3 fill-current" />
                                    )}
                                    <span>{getGalleryMediaKind(item) === 'image' ? 'Open' : 'Play'}</span>
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {hasMoreToRender && (
                <div
                  ref={loadMoreSentinelRef}
                  className="pt-5 flex flex-col items-center justify-center gap-2 text-xs text-zinc-500 dark:text-zinc-400"
                >
                  <span className="font-mono tabular-nums">
                    Showing {renderedItems.length} of {visibleItems.length} remote images
                  </span>
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((prev) => prev + 60)}
                    className="px-4 py-1.5 rounded-xl bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/60 text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] transition-colors cursor-pointer"
                  >
                    Load Next {Math.min(60, visibleItems.length - renderedItems.length)}
                  </button>
                </div>
              )}
                  </div>
                </div>
              )}

              {visibleOtherFiles.length > 0 && (
                <OtherFilesSection
                  files={visibleOtherFiles}
                  sessionId={sessionId}
                  isVirtualDemo={isVirtualDemo}
                  onDownloadDemoFile={handleDownloadDemoOtherFile}
                />
              )}
            </div>
          </div>
        </>
      )}

      {isConnected && items.length === 0 && otherFiles.length === 0 && totalFolderCount === 0 && (
        <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6]">
            No folders or files found in {connectedUnc || share}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Enable subfolder scanning, verify read permissions, or pick a different share above.
          </p>
        </div>
      )}

      {activeLightboxItem && (
        <FolderLightboxModal
          item={activeLightboxItem}
          items={visibleItems}
          selectedIds={selectedIds}
          onClose={() => setLightboxItemId(null)}
          onSelectItem={(next) => setLightboxItemId(next.id)}
          onToggleSelect={(id) => handleToggleSelect(id)}
          onToggleStar={handleToggleStar}
          onSetRating={handleSetRating}
          onSetTags={handleSetTags}
          availableTags={availableTags}
          onRotateItem={handleRotateItem}
          onDownloadItem={(it) => void handleDownloadSingleItem(it)}
          isDownloadingItem={downloadingItemId === activeLightboxItem.id}
          readyDownload={readyDownload}
          onMediaMetadata={handleMediaMetadata}
          onSendToImageEditor={
            onSendToImageEditor
              ? (it) => onSendToImageEditor(toScrapedImages([it], share))
              : undefined
          }
          onSendToGifMaker={
            onSendToGifMaker
              ? (it) => onSendToGifMaker(toScrapedImages([it], share))
              : undefined
          }
          onSendToHumanClassifier={
            onSendToHumanClassifier
              ? (it) => onSendToHumanClassifier(toScrapedImages([it], share))
              : undefined
          }
          onSendToGemmaCaptioner={
            onSendToGemmaCaptioner
              ? (it) => onSendToGemmaCaptioner(toScrapedImages([it], share))
              : undefined
          }
          onSendToImageGen={
            onSendToImageGen
              ? (it) => onSendToImageGen(toScrapedImages([it], share)[0])
              : undefined
          }
          onStageInTray={
            onStageInTray ? (it) => onStageInTray(toScrapedImages([it], share)) : undefined
          }
        />
      )}
    </section>
  );
};
