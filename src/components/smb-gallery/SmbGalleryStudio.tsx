'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  CheckCircle2,
  Columns2,
  Columns3,
  Copy,
  Download,
  Eye,
  EyeOff,
  Film,
  FolderOpen,
  FolderSearch,
  Grid3X3,
  HardDrive,
  Layers,
  LayoutGrid,
  List as ListIcon,
  Loader2,
  Maximize,
  Minimize,
  Network,
  PenLine,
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
} from '@/utils/gallery/folderGalleryLogic';
import {
  COMMON_WIFI_SUBNET_PRESETS,
  DEFAULT_COMMON_SMB_SHARES,
  DEFAULT_SMB_MAX_DIRS,
  DEFAULT_SMB_MAX_IMAGES,
  SMB_SAVED_SETTINGS_STORAGE_KEY,
  buildSmbFileDownloadUrl,
  buildSmbFolderAutoLoadKey,
  buildSmbThumbnailUrl,
  formatSmbUncPath,
  mapSmbEntriesToGalleryItems,
  parseSavedSmbPreferences,
  parseSmbConnectionInput,
  serializeSavedSmbPreferences,
  shouldAutoLoadSmbFolder,
  upsertRecentSmbProfile,
  type LanInterfaceKind,
  type SavedSmbConnectionProfile,
  type SmbDiscoveredDevice,
  type SmbRemoteFileRecord,
  type SmbRemoteFolderRecord,
  type SmbRemoteImageRecord,
  type SmbShareProbeResult,
} from '@/utils/smb/smbGalleryLogic';
import { getVirtualSmbDemoExhibition } from '@/utils/smb/smbDemoFixture';
import { resolveFolderItemBlob } from '@/utils/gallery/folderThumbnailCache';
import {
  buildGalleryMetaKey,
  buildSmbMetaScope,
  extractAvailableTags,
  hydrateGalleryMetadataFromSqlite,
  hydrateItemsWithMetadata,
  setGalleryItemRating,
  setGalleryItemStarred,
  setGalleryItemTags,
  setGalleryItemsStarredBatch,
} from '@/utils/gallery/galleryMetadataStore';
import {
  deleteWorkspaceSettingsFromSqlite,
  fetchWorkspaceStateFromSqlite,
  getCachedSqliteSetting,
  saveWorkspaceSettingToSqlite,
} from '@/utils/core/workspaceSqliteClient';
import {
  SQLITE_KV_KEYS,
  sanitizeSmbGalleryCatalogSnapshot,
  sanitizeSmbGallerySessionSnapshot,
} from '@/utils/core/workspacePersistenceLogic';
import { formatGallerySummaryLine } from '@/utils/gallery/galleryToolbarLogic';
import { formatBytesCompact } from '@/utils/editor/imageTransformLogic';
import {
  classifyResolution,
  detectFormat,
  type ScrapedImage,
} from '@/utils/scraper/scraperLogic';
import { FolderGalleryCard } from '@/components/gallery/FolderGalleryCard';
import { FolderLightboxModal } from '@/components/gallery/FolderLightboxModal';
import {
  FolderCardGrid,
  FolderTreeSidebar,
  OtherFilesSection,
} from '@/components/smb-gallery/SmbFolderExplorer';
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
} from '@/utils/gallery/folderTreeLogic';
import {
  buildSmbFolderZipFilename,
  collectSmbFolderDownloadEntries,
  formatDownloadErrorMessage,
  resolveSmbMediaSharePath,
  sanitizeDownloadFilename,
  triggerBrowserFileDownload,
} from '@/utils/smb/smbDownloadLogic';
import { useExplorerSelection } from '@/hooks/useExplorerSelection';
import { useVirtualAlbums } from '@/hooks/useVirtualAlbums';
import { MarqueeSelectionBox } from '@/components/gallery/MarqueeSelectionBox';
import { GalleryReadyDownloadBanner, type ReadyGalleryDownload } from '@/components/gallery/GalleryReadyDownloadBanner';
import { GallerySmartFilterBar } from '@/components/gallery/GallerySmartFilterBar';
import { GalleryListTable } from '@/components/gallery/GalleryListTable';
import { VirtualAlbumsBar } from '@/components/gallery/VirtualAlbumsPanel';
import type { GalleryToolsTab } from '@/components/gallery/GalleryToolsModal';

const GalleryToolsModal = dynamic(
  () => import('@/components/gallery/GalleryToolsModal').then((m) => m.GalleryToolsModal),
  { ssr: false }
);
const GalleryCompareModal = dynamic(
  () => import('@/components/gallery/GalleryCompareModal').then((m) => m.GalleryCompareModal),
  { ssr: false }
);
const ContactSheetModal = dynamic(
  () => import('@/components/gallery/ContactSheetModal').then((m) => m.ContactSheetModal),
  { ssr: false }
);
import {
  DEFAULT_SMART_FILTER_STATE,
  countActiveSmartFilters,
  type BulkRenamePlan,
  type SmartGalleryFilterState,
} from '@/utils/gallery/galleryToolsLogic';

import { SmbConnectionWorkbench, type LanInterfaceInfo, type LanRuntimeContextInfo } from '@/components/smb-gallery/SmbConnectionWorkbench';
import { SmbGalleryToolbar, toSmbScrapedImages } from '@/components/smb-gallery/SmbGalleryToolbar';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import { SmbGalleryViewport } from '@/components/smb-gallery/SmbGalleryViewport';
import { SmbGalleryModals } from '@/components/smb-gallery/SmbGalleryModals';
import { useSmbShareConnection } from '@/components/smb-gallery/hooks/useSmbShareConnection';
import { useSmbDownloads } from '@/components/smb-gallery/hooks/useSmbDownloads';

interface SmbGalleryStudioProps {
  embedded?: boolean;
  onNotify?: (msg: string) => void;
  onOpenLocalGallery?: () => void;
  onSendToImageEditor?: (images: ScrapedImage[]) => void;
  onSendToGifMaker?: (images: ScrapedImage[]) => void;
  onSendToHumanClassifier?: (images: ScrapedImage[]) => void;
  onSendToGemmaCaptioner?: (images: ScrapedImage[]) => void;
  onSendToImageGen?: (target: ScrapedImage | ScrapedImage[]) => void;
  onSendToPixelBlast?: (target: ScrapedImage | ScrapedImage[], sourceLabel?: string) => void;
  onStageInTray?: (images: ScrapedImage[]) => void;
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
  onSendToPixelBlast,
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
  const [authMode, setAuthMode] = useState<'guest' | 'credentials'>('guest');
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
  const [smartFilters, setSmartFilters] = useState<SmartGalleryFilterState>(
    DEFAULT_SMART_FILTER_STATE
  );
  const [showSmartFilters, setShowSmartFilters] = useState<boolean>(false);
  const [toolsModalTab, setToolsModalTab] = useState<GalleryToolsTab | null>(null);
  const [isCompareOpen, setIsCompareOpen] = useState<boolean>(false);
  const [isContactSheetOpen, setIsContactSheetOpen] = useState<boolean>(false);
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [browseMode, setBrowseMode] = useState<FolderBrowseMode>('folders');
  const [currentFolderPath, setCurrentFolderPath] = useState<string>('');
  const [includeNestedInFolder, setIncludeNestedInFolder] = useState<boolean>(false);
  const [showFolderSidebar, setShowFolderSidebar] = useState<boolean>(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 1024
  );
  const [expandedFolderPaths, setExpandedFolderPaths] = useState<Set<string>>(
    () => new Set([''])
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [lightboxItemId, setLightboxItemId] = useState<string | null>(null);
  const [visibleLimit, setVisibleLimit] = useState<number>(60);
  const [isExportingZip, setIsExportingZip] = useState<boolean>(false);
  const [downloadingItemId, setDownloadingItemId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [readyDownload, setReadyDownload] = useState<ReadyGalleryDownload | null>(null);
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
  const actionTargetsRef = useRef<FolderGalleryItem[]>([]);
  const getMetaScope = useCallback(() => metaScopeRef.current, []);
  const handleApplyFocusFilter = useCallback(
    ({ tag, query }: { albumId: string | null; tag: string | null; query: string }) => {
      if (tag) setTagFilter(tag);
      if (query) setSearchQuery(query);
    },
    []
  );
  const {
    albums,
    setAlbums,
    activeAlbumId,
    setActiveAlbumId,
    activeAlbum,
    activeAlbumKeySet,
    handleCreateAlbum,
    handleDeleteAlbum,
    handleAddSelectionToAlbum,
  } = useVirtualAlbums({
    source: 'smb',
    getScope: getMetaScope,
    actionTargetsRef,
    onNotify,
    onApplyFocusFilter: handleApplyFocusFilter,
    skipInitialFetch: true,
  });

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
  const hasHydratedSmbSessionRef = useRef<boolean>(false);
  const skipNextSmbSessionSaveRef = useRef<boolean>(false);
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
      folderDownloadAbortRef.current?.abort();
      folderDownloadAbortRef.current = null;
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

  // Restore saved non-secret SMB hostname, connection settings, and full SMB Gallery session from SQLite
  useEffect(() => {
    let cancelled = false;
    void fetchWorkspaceStateFromSqlite()
      .then((state) => {
        if (cancelled) return;
        const raw = state?.settings?.[SMB_SAVED_SETTINGS_STORAGE_KEY];
        const saved =
          raw !== undefined && raw !== null
            ? parseSavedSmbPreferences(typeof raw === 'string' ? raw : JSON.stringify(raw))
            : null;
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
        if (Array.isArray(state?.albums)) {
          setAlbums(state.albums);
        }

        const savedSmb = sanitizeSmbGallerySessionSnapshot(
          state?.settings?.[SQLITE_KV_KEYS.smbGallerySession] ??
            getCachedSqliteSetting(SQLITE_KV_KEYS.smbGallerySession)
        );
        if (savedSmb) {
          skipNextSmbSessionSaveRef.current = true;
          setLayoutMode(savedSmb.layoutMode);
          setGridZoom(savedSmb.gridZoom);
          setGridFitMode(savedSmb.gridFitMode);
          setSortField(savedSmb.sortField);
          setSortDirection(savedSmb.sortDirection);
          setSearchQuery(savedSmb.searchQuery);
          setSubfolderFilter(savedSmb.subfolderFilter);
          setFormatFilter(savedSmb.formatFilter);
          setMediaKindFilter(savedSmb.mediaKindFilter);
          setOrientationFilter(savedSmb.orientationFilter);
          setFavoritesOnly(savedSmb.favoritesOnly);
          setRatingFilter(savedSmb.ratingFilter);
          setTagFilter(savedSmb.tagFilter);
          setSmartFilters(savedSmb.smartFilters);
          setShowSmartFilters(savedSmb.showSmartFilters);
          setBrowseMode(savedSmb.browseMode);
          setCurrentFolderPath(savedSmb.currentFolderPath);
          setIncludeNestedInFolder(savedSmb.includeNestedInFolder);
          if (typeof window === 'undefined' || window.innerWidth >= 1024) {
            setShowFolderSidebar(savedSmb.showFolderSidebar);
          }
          setActiveAlbumId(savedSmb.activeAlbumId);
          setVisibleLimit(savedSmb.visibleLimit);

          if (savedSmb.isConnected && savedSmb.isVirtualDemo) {
            const demo = getVirtualSmbDemoExhibition();
            const activeShare =
              savedSmb.share && demo.itemsByShare[savedSmb.share]
                ? savedSmb.share
                : demo.shares[0].share;
            let demoItems = demo.itemsByShare[activeShare] || [];
            if (savedSmb.subPath.trim()) {
              const cleanFilter = savedSmb.subPath.trim().toLowerCase().replace(/\\/g, '/');
              demoItems = demoItems.filter((it) =>
                it.subfolder.toLowerCase().includes(cleanFilter)
              );
            }
            const demoScope = buildSmbMetaScope(demo.device.hostname, activeShare);
            metaScopeRef.current = demoScope;
            const hydratedDemoItems = hydrateItemsWithMetadata(demoItems, demoScope);
            const demoTree = buildFolderTree(hydratedDemoItems, activeShare);
            const validIds = new Set(hydratedDemoItems.map((it) => it.id));
            const restoredSelected = new Set(
              savedSmb.selectedIds.filter((id) => validIds.has(id))
            );
            const restoredLightboxId =
              savedSmb.lightboxItemId && validIds.has(savedSmb.lightboxItemId)
                ? savedSmb.lightboxItemId
                : null;

            setIsVirtualDemo(true);
            setDiscoveredDevices([demo.device]);
            setProbedShares(demo.shares);
            setHost(demo.device.ip);
            setPort(demo.device.port);
            setShare(activeShare);
            setSubPath(savedSmb.subPath);
            setUncInput(formatSmbUncPath(demo.device.ip, activeShare, savedSmb.subPath));
            setSessionId(`virtual-${activeShare}`);
            setItems(hydratedDemoItems);
            setOtherFiles([]);
            setRemoteFolders([]);
            setConnectedUnc(formatSmbUncPath(demo.device.hostname, activeShare, savedSmb.subPath));
            setConnectedDialect(demo.device.dialect);
            setTruncatedNotice(false);
            setFoldersTruncatedNotice(false);
            setExpandedFolderPaths(
              savedSmb.expandedFolderPaths.length > 0
                ? new Set(['', ...savedSmb.expandedFolderPaths])
                : getDefaultExpandedFolderPaths(demoTree, 2)
            );
            setSelectedIds(restoredSelected);
            setLightboxItemId(restoredLightboxId);
            setShowConnectionWorkbench(savedSmb.showConnectionWorkbench);

            void hydrateGalleryMetadataFromSqlite(demoScope).then((map) => {
              if (!cancelled) {
                setItems((prev) => hydrateItemsWithMetadata(prev, demoScope, map));
              }
            });
          } else {
            if (savedSmb.authMode === 'credentials' || savedSmb.authMode === 'guest') {
              setAuthMode(savedSmb.authMode);
            }
            if (savedSmb.expandedFolderPaths.length > 0) {
              setExpandedFolderPaths(new Set(['', ...savedSmb.expandedFolderPaths]));
            }
            const resolvedHost = saved?.host || savedSmb.host;
            const resolvedPort = saved?.port || savedSmb.port || 445;
            const resolvedShare = saved?.share || savedSmb.share;
            const resolvedSubPath = saved?.subPath ?? savedSmb.subPath;
            const resolvedUsername = saved?.username ?? savedSmb.username;
            const resolvedDomain = saved?.domain ?? savedSmb.domain;
            const resolvedRecursive = saved?.recursive ?? savedSmb.recursive;

            if (!saved?.host && savedSmb.host) {
              setHost(savedSmb.host);
              setPort(savedSmb.port || 445);
              setShare(savedSmb.share);
              setSubPath(savedSmb.subPath);
              setUsername(savedSmb.username);
              setDomain(savedSmb.domain);
              setRecursive(savedSmb.recursive);
              setUncInput(formatSmbUncPath(savedSmb.host, savedSmb.share, savedSmb.subPath));
            }

            const savedCatalog = sanitizeSmbGalleryCatalogSnapshot(
              state?.settings?.[SQLITE_KV_KEYS.smbGalleryCatalog] ??
                getCachedSqliteSetting(SQLITE_KV_KEYS.smbGalleryCatalog)
            );
            const hasMatchingCatalog = Boolean(
              savedSmb.isConnected &&
                savedCatalog &&
                resolvedHost &&
                resolvedShare &&
                savedCatalog.host.toLowerCase() === resolvedHost.toLowerCase() &&
                savedCatalog.share.toLowerCase() === resolvedShare.toLowerCase()
            );

            if (hasMatchingCatalog && savedCatalog) {
              const catalogScope = buildSmbMetaScope(savedCatalog.host, savedCatalog.share);
              metaScopeRef.current = catalogScope;
              const hydratedCatalogItems = hydrateItemsWithMetadata(
                savedCatalog.items,
                catalogScope
              );
              const validIds = new Set(hydratedCatalogItems.map((it) => it.id));
              setItems(hydratedCatalogItems);
              setOtherFiles(savedCatalog.otherFiles);
              setRemoteFolders(savedCatalog.remoteFolders);
              setConnectedUnc(
                savedCatalog.connectedUnc ||
                  formatSmbUncPath(savedCatalog.host, savedCatalog.share, savedCatalog.subPath)
              );
              setConnectedDialect(savedCatalog.connectedDialect || 'SMB2 / SMB3');
              setTruncatedNotice(savedCatalog.truncatedNotice);
              setFoldersTruncatedNotice(savedCatalog.foldersTruncatedNotice);
              setSelectedIds(new Set(savedSmb.selectedIds.filter((id) => validIds.has(id))));
              setLightboxItemId(
                savedSmb.lightboxItemId && validIds.has(savedSmb.lightboxItemId)
                  ? savedSmb.lightboxItemId
                  : null
              );
              setShowConnectionWorkbench(savedSmb.showConnectionWorkbench);

              void hydrateGalleryMetadataFromSqlite(catalogScope).then((map) => {
                if (!cancelled) {
                  setItems((prev) => hydrateItemsWithMetadata(prev, catalogScope, map));
                }
              });

              if (savedSmb.authMode === 'guest') {
                setScanSummaryText(
                  `Restored cached index for ${formatSmbUncPath(resolvedHost, resolvedShare)} — reconnecting guest share in background...`
                );
                void (async () => {
                  try {
                    const res = await fetch('/api/smb/browse', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        host: resolvedHost,
                        port: resolvedPort,
                        share: resolvedShare,
                        subPath: resolvedSubPath.trim(),
                        domain: resolvedDomain.trim(),
                        username: resolvedUsername.trim() || 'guest',
                        password: '',
                        recursive: resolvedRecursive,
                        maxImages: DEFAULT_SMB_MAX_IMAGES,
                        maxDirs: DEFAULT_SMB_MAX_DIRS,
                        includeOtherFiles: true,
                      }),
                    });
                    if (cancelled || !res.ok) {
                      if (!cancelled) {
                        setScanSummaryText(
                          `Restored cached catalog for ${formatSmbUncPath(resolvedHost, resolvedShare)} — click Connect to refresh live previews.`
                        );
                      }
                      return;
                    }
                    const data = await res.json();
                    if (cancelled) return;
                    const sid = String(data.sessionId || '');
                    const records: SmbRemoteImageRecord[] = Array.isArray(data.items)
                      ? data.items
                      : [];
                    const fileRecords: SmbRemoteFileRecord[] = Array.isArray(data.otherFiles)
                      ? data.otherFiles
                      : [];
                    const folderRecords: SmbRemoteFolderRecord[] = Array.isArray(data.folders)
                      ? data.folders
                      : [];
                    const mapped = mapSmbEntriesToGalleryItems(records, {
                      sessionId: sid,
                      share: resolvedShare,
                    });
                    const hydratedLive = hydrateItemsWithMetadata(mapped, catalogScope);
                    setSessionId(sid);
                    setItems(hydratedLive);
                    setOtherFiles(fileRecords);
                    setRemoteFolders(folderRecords);
                    setConnectedUnc(
                      formatSmbUncPath(resolvedHost, resolvedShare, resolvedSubPath)
                    );
                    setTruncatedNotice(Boolean(data.truncated));
                    setFoldersTruncatedNotice(Boolean(data.foldersTruncated));
                    setScanSummaryText(null);
                  } catch {
                    if (!cancelled) {
                      setScanSummaryText(
                        `Restored cached catalog for ${formatSmbUncPath(resolvedHost, resolvedShare)} — click Connect to refresh live previews.`
                      );
                    }
                  }
                })();
              } else {
                setScanSummaryText(
                  `Restored cached catalog for ${formatSmbUncPath(resolvedHost, resolvedShare)} — re-enter credentials and click Connect to refresh live previews.`
                );
              }
            } else {
              setShowConnectionWorkbench(
                savedSmb.isConnected ? true : savedSmb.showConnectionWorkbench
              );
              if (savedSmb.isConnected && !savedSmb.isVirtualDemo && savedSmb.host) {
                setScanSummaryText(
                  `Restored settings for ${formatSmbUncPath(savedSmb.host, savedSmb.share)} — enter credentials and click Connect to re-open the live share.`
                );
              }
            }
          }
        }
      })
      .finally(() => {
        if (!cancelled) {
          hasHydratedSettingsRef.current = true;
          hasHydratedSmbSessionRef.current = true;
        }
      });
    return () => {
      cancelled = true;
    };
  }, [setActiveAlbumId, setAlbums]);

  // Auto-save non-secret SMB hostname & settings to SQLite whenever they change
  useEffect(() => {
    if (!hasHydratedSettingsRef.current || isVirtualDemoRef.current) return;
    const timer = window.setTimeout(() => {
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
        saveWorkspaceSettingToSqlite(SMB_SAVED_SETTINGS_STORAGE_KEY, null, 0);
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
      saveWorkspaceSettingToSqlite(SMB_SAVED_SETTINGS_STORAGE_KEY, serialized, 0);
      setHasSavedSettings(hasAny);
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

  // Persist non-secret SMB gallery session, active Virtual NAS connection, folder path, filters, selection, & lightbox
  useEffect(() => {
    if (!hasHydratedSmbSessionRef.current) return;
    if (skipNextSmbSessionSaveRef.current) {
      skipNextSmbSessionSaveRef.current = false;
      return;
    }
    const snap = sanitizeSmbGallerySessionSnapshot({
      isConnected: Boolean(sessionId || connectedUnc),
      isVirtualDemo,
      authMode,
      host,
      port,
      share,
      subPath,
      username,
      domain,
      recursive,
      showConnectionWorkbench,
      browseMode,
      currentFolderPath,
      includeNestedInFolder,
      showFolderSidebar,
      expandedFolderPaths: Array.from(expandedFolderPaths),
      layoutMode,
      gridZoom,
      gridFitMode,
      sortField,
      sortDirection,
      searchQuery,
      subfolderFilter,
      formatFilter,
      mediaKindFilter,
      orientationFilter,
      favoritesOnly,
      ratingFilter,
      tagFilter,
      smartFilters,
      showSmartFilters,
      activeAlbumId,
      selectedIds: Array.from(selectedIds),
      lightboxItemId,
      visibleLimit,
      savedAt: Date.now(),
    });
    if (snap) {
      saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.smbGallerySession, snap, 140, 500);
    }
  }, [
    sessionId,
    connectedUnc,
    isVirtualDemo,
    authMode,
    host,
    port,
    share,
    subPath,
    username,
    domain,
    recursive,
    showConnectionWorkbench,
    browseMode,
    currentFolderPath,
    includeNestedInFolder,
    showFolderSidebar,
    expandedFolderPaths,
    layoutMode,
    gridZoom,
    gridFitMode,
    sortField,
    sortDirection,
    searchQuery,
    subfolderFilter,
    formatFilter,
    mediaKindFilter,
    orientationFilter,
    favoritesOnly,
    ratingFilter,
    tagFilter,
    smartFilters,
    showSmartFilters,
    activeAlbumId,
    selectedIds,
    lightboxItemId,
    visibleLimit,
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
    setSmartFilters(DEFAULT_SMART_FILTER_STATE);
    setActiveAlbumId(null);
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
    saveWorkspaceSettingToSqlite(SMB_SAVED_SETTINGS_STORAGE_KEY, null, 0);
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

  const {
    handleSelectDevice,
    handleScanLan,
    handleProbeDirectHost,
    handleSimulateVirtualNas,
    handleProbeShares,
    handleConnectShare,
    handleLoadFullFolder,
    handleDisconnectShare,
  } = useSmbShareConnection({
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
  });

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

  const autoLoadedFolderKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!sessionId) {
      autoLoadedFolderKeysRef.current.clear();
      return;
    }
    if (
      !shouldAutoLoadSmbFolder({
        sessionId,
        isVirtualDemo,
        browseMode,
        folderPath: currentFolderPath,
        folderTruncated: currentFolderNode.folderTruncated,
        folderSkipped: currentFolderNode.folderSkipped,
        isLoadingFolder,
        attemptedKeys: autoLoadedFolderKeysRef.current,
      })
    ) {
      return;
    }
    const key = buildSmbFolderAutoLoadKey(sessionId, currentFolderPath);
    autoLoadedFolderKeysRef.current.add(key);
    void handleLoadFullFolder(currentFolderPath);
  }, [
    sessionId,
    isVirtualDemo,
    browseMode,
    currentFolderPath,
    currentFolderNode.folderTruncated,
    currentFolderNode.folderSkipped,
    isLoadingFolder,
    handleLoadFullFolder,
  ]);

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

  const activeSmartFilterCount = useMemo(
    () => countActiveSmartFilters(smartFilters),
    [smartFilters]
  );

  const hasAttributeOrSearchFilter = useMemo(
    () =>
      Boolean(deferredSearchQuery.trim()) ||
      formatFilter !== 'all' ||
      mediaKindFilter !== 'all' ||
      orientationFilter !== 'all' ||
      favoritesOnly ||
      ratingFilter > 0 ||
      tagFilter !== 'all' ||
      activeSmartFilterCount > 0 ||
      activeAlbumId !== null,
    [
      deferredSearchQuery,
      formatFilter,
      mediaKindFilter,
      orientationFilter,
      favoritesOnly,
      ratingFilter,
      tagFilter,
      activeSmartFilterCount,
      activeAlbumId,
    ]
  );

  const visibleChildFolders = useMemo(() => {
    if (browseMode !== 'folders') return [];
    return filterChildFoldersByQuery(currentFolderNode, deferredSearchQuery);
  }, [browseMode, currentFolderNode, deferredSearchQuery]);

  const visibleItems = useMemo(() => {
    const scopeNested = includeNestedInFolder || hasAttributeOrSearchFilter;
    // O(1) lookup for direct folder browsing on large 10k+ image shares
    const baseScoped =
      browseMode === 'folders' && !scopeNested
        ? itemsByFolderMap.get(normalizeFolderNodePath(currentFolderPath)) || []
        : filterItemsForFolderView(items, {
            currentFolderPath,
            mode: browseMode,
            includeNestedInFolder: scopeNested,
          });
    const folderScoped = activeAlbumKeySet
      ? baseScoped.filter((it) =>
          activeAlbumKeySet.has(buildGalleryMetaKey(metaScopeRef.current, it))
        )
      : baseScoped;
    const filtered = filterFolderGalleryItems(folderScoped, {
      query: deferredSearchQuery,
      subfolder: subfolderFilter,
      formatFilter,
      mediaKindFilter,
      orientation: orientationFilter,
      favoritesOnly,
      minRating: ratingFilter,
      tagFilter,
      tagFilters: smartFilters.tagFilters,
      datePreset: smartFilters.datePreset,
      dateFrom: smartFilters.dateFrom,
      dateTo: smartFilters.dateTo,
      sizePreset: smartFilters.sizePreset,
    });
    return sortFolderGalleryItems(filtered, sortField, sortDirection);
  }, [
    items,
    itemsByFolderMap,
    currentFolderPath,
    browseMode,
    includeNestedInFolder,
    hasAttributeOrSearchFilter,
    activeAlbumKeySet,
    deferredSearchQuery,
    subfolderFilter,
    formatFilter,
    mediaKindFilter,
    orientationFilter,
    favoritesOnly,
    ratingFilter,
    tagFilter,
    smartFilters,
    sortField,
    sortDirection,
  ]);

  const visibleOtherFiles = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    const base =
      browseMode === 'flat'
        ? otherFiles
        : otherFilesByFolderMap.get(normalizeFolderNodePath(currentFolderPath)) || [];
    if (!q) return base;
    return base.filter(
      (f) => f.filename.toLowerCase().includes(q) || f.ext.toLowerCase().includes(q)
    );
  }, [otherFiles, otherFilesByFolderMap, browseMode, currentFolderPath, deferredSearchQuery]);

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
        tagFilters: smartFilters.tagFilters,
        datePreset: smartFilters.datePreset,
        dateFrom: smartFilters.dateFrom,
        dateTo: smartFilters.dateTo,
        sizePreset: smartFilters.sizePreset,
      }),
    [
      searchQuery,
      subfolderFilter,
      formatFilter,
      mediaKindFilter,
      orientationFilter,
      favoritesOnly,
      ratingFilter,
      tagFilter,
      smartFilters,
    ]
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
  actionTargetsRef.current = actionTargets;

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

  const compareTargets = useMemo(
    () => (photoActionTargets.length >= 2 ? photoActionTargets : items.filter((it) => getGalleryMediaKind(it) === 'image')),
    [photoActionTargets, items]
  );

  const {
    handleExportSelectionZip,
    handleDownloadSingleItem,
    handleCardDownload,
    handleDownloadDemoOtherFile,
    handleCancelFolderDownload,
    handleDownloadFolder,
  } = useSmbDownloads({
    actionTargets,
    items,
    otherFiles,
    isVirtualDemo,
    sessionId,
    share,
    isExportingZip,
    setIsExportingZip,
    downloadingItemId,
    setDownloadingItemId,
    folderDownloadProgress,
    setFolderDownloadProgress,
    folderDownloadAbortRef,
    setDownloadError,
    publishReadyDownload,
    onNotify,
  });

  const handleApplyBulkRename = useCallback(
    (plan: BulkRenamePlan) => {
      const changes = new Map(
        plan.entries
          .filter((entry) => entry.changed)
          .map((entry) => [entry.id, entry.nextFilename])
      );
      if (changes.size === 0) return;
      setItems((prev) =>
        prev.map((item) => {
          const nextName = changes.get(item.id);
          if (!nextName) return item;
          const parts = item.relativePath.split('/');
          parts[parts.length - 1] = nextName;
          return {
            ...item,
            filename: nextName,
            relativePath: parts.join('/'),
          };
        })
      );
      onNotify?.(`Renamed ${changes.size} file(s) in the gallery view.`);
    },
    [onNotify]
  );

  const accessibleShares = useMemo(
    () => probedShares.filter((s) => s.accessible),
    [probedShares]
  );

  const isConnected = Boolean(sessionId);
  const setHeaderFolderNav = useWorkspaceStore((s) => s.setHeaderFolderNav);
  const hasLoadedSmbFolder =
    isConnected && (items.length > 0 || otherFiles.length > 0 || totalFolderCount > 0);

  useEffect(() => {
    if (!hasLoadedSmbFolder) {
      setHeaderFolderNav('smb', null);
      return;
    }
    setHeaderFolderNav('smb', {
      source: 'smb',
      rootLabel: share || 'Share Root',
      currentFolderPath,
      browseMode,
      totalCount: items.length,
      itemNoun: hasNonImageMedia ? 'items' : 'photos',
      onNavigateFolder: handleNavigateFolder,
    });
  }, [
    hasLoadedSmbFolder,
    share,
    currentFolderPath,
    browseMode,
    items.length,
    hasNonImageMedia,
    handleNavigateFolder,
    setHeaderFolderNav,
  ]);

  useEffect(() => {
    return () => {
      setHeaderFolderNav('smb', null);
    };
  }, [setHeaderFolderNav]);

  return (
    <section aria-label="Online SMB Gallery Studio" className="space-y-5">
      {/* Studio Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-0.5">
        <div className="space-y-0.5 min-w-0">
          {embedded ? (
            <h2 className="font-display text-lg sm:text-xl font-semibold text-[#111113] dark:text-[#F4F4F6] tracking-tight truncate">
              {isConnected ? share || 'Network Share' : 'Online SMB'}
            </h2>
          ) : (
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight truncate">
              {isConnected ? share || 'Network Share' : 'Online SMB Gallery'}
            </h1>
          )}
          <p className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400 truncate">
            {isConnected
              ? formatGallerySummaryLine({
                  visibleCount:
                    browseMode === 'flat' ? visibleItems.length : folderTree.totalCount || items.length,
                  totalCount: browseMode === 'flat' ? items.length : folderTree.totalCount || items.length,
                  itemNoun: hasNonImageMedia ? 'items' : 'photos',
                  folderCount: totalFolderCount || subfolders.length,
                  otherFilesCount: otherFiles.length,
                  totalBytes,
                  starredCount,
                  isPartialIndex: truncatedNotice || foldersTruncatedNotice,
                })
              : 'Browse local network folders and media'}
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
        <SmbConnectionWorkbench
          interfaces={interfaces}
          runtimeContext={runtimeContext}
          subnetCidr={subnetCidr}
          setSubnetCidr={setSubnetCidr}
          isDiscovering={isDiscovering}
          handleScanLan={handleScanLan}
          handleSimulateVirtualNas={handleSimulateVirtualNas}
          includePort139={includePort139}
          setIncludePort139={setIncludePort139}
          directProbeHost={directProbeHost}
          setDirectProbeHost={setDirectProbeHost}
          isProbingDirectHost={isProbingDirectHost}
          handleProbeDirectHost={handleProbeDirectHost}
          scanSummaryText={scanSummaryText}
          discoveredDevices={discoveredDevices}
          handleSelectDevice={handleSelectDevice}
          hasSavedSettings={hasSavedSettings}
          handleClearSavedSettings={handleClearSavedSettings}
          recentProfiles={recentProfiles}
          handleApplySavedProfile={handleApplySavedProfile}
          uncInput={uncInput}
          handleUncInputChange={handleUncInputChange}
          host={host}
          setHost={setHost}
          port={port}
          setPort={setPort}
          share={share}
          setShare={setShare}
          subPath={subPath}
          setSubPath={setSubPath}
          domain={domain}
          setDomain={setDomain}
          username={username}
          setUsername={setUsername}
          password={password}
          setPassword={setPassword}
          showPassword={showPassword}
          setShowPassword={setShowPassword}
          recursive={recursive}
          setRecursive={setRecursive}
          isProbingShares={isProbingShares}
          handleProbeShares={handleProbeShares}
          accessibleShares={accessibleShares}
          isConnecting={isConnecting}
          handleConnectShare={handleConnectShare}
          smbError={smbError}
          setSmbError={setSmbError}
        />
      )}

      {/* Connected Online Gallery Content */}
      {isConnected && (items.length > 0 || otherFiles.length > 0 || totalFolderCount > 0) && (
        <>
          <SmbGalleryToolbar
            share={share}
            browseMode={browseMode}
            includeNestedInFolder={includeNestedInFolder}
            currentFolderNode={currentFolderNode}
            showFolderSidebar={showFolderSidebar}
            setShowFolderSidebar={setShowFolderSidebar}
            totalItemsCount={items.length}
            handleChangeBrowseMode={handleChangeBrowseMode}
            setIncludeNestedInFolder={setIncludeNestedInFolder}
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            hasNonImageMedia={hasNonImageMedia}
            mediaKindFilter={mediaKindFilter}
            setMediaKindFilter={setMediaKindFilter}
            mediaCounts={mediaCounts}
            availableFormats={availableFormats}
            formatFilter={formatFilter}
            setFormatFilter={setFormatFilter}
            orientationFilter={orientationFilter}
            setOrientationFilter={setOrientationFilter}
            favoritesOnly={favoritesOnly}
            setFavoritesOnly={setFavoritesOnly}
            starredCount={starredCount}
            ratingFilter={ratingFilter}
            setRatingFilter={setRatingFilter}
            availableTags={availableTags}
            tagFilter={tagFilter}
            setTagFilter={setTagFilter}
            showSmartFilters={showSmartFilters}
            setShowSmartFilters={setShowSmartFilters}
            activeSmartFilterCount={activeSmartFilterCount}
            smartFilters={smartFilters}
            setSmartFilters={setSmartFilters}
            activeFiltersApplied={activeFiltersApplied}
            resetGalleryFilters={resetGalleryFilters}
            sortField={sortField}
            setSortField={setSortField}
            sortDirection={sortDirection}
            setSortDirection={setSortDirection}
            layoutMode={layoutMode}
            setLayoutMode={setLayoutMode}
            gridZoom={gridZoom}
            setGridZoom={setGridZoom}
            gridFitMode={gridFitMode}
            setGridFitMode={setGridFitMode}
            albums={albums}
            activeAlbumId={activeAlbumId}
            setActiveAlbumId={setActiveAlbumId}
            handleCreateAlbum={handleCreateAlbum}
            handleDeleteAlbum={handleDeleteAlbum}
            handleAddSelectionToAlbum={handleAddSelectionToAlbum}
            visibleItems={visibleItems}
            selectedIds={selectedIds}
            setSelectedIds={setSelectedIds}
            selectionStats={selectionStats}
            actionTargets={actionTargets}
            photoActionTargets={photoActionTargets}
            compareTargets={compareTargets}
            handleBatchStarSelected={handleBatchStarSelected}
            handleBatchRotateSelected={handleBatchRotateSelected}
            setToolsModalTab={setToolsModalTab}
            setIsCompareOpen={setIsCompareOpen}
            setIsContactSheetOpen={setIsContactSheetOpen}
            isExportingZip={isExportingZip}
            handleExportSelectionZip={handleExportSelectionZip}
            onStageInTray={onStageInTray}
            onSendToImageEditor={onSendToImageEditor}
            onSendToGifMaker={onSendToGifMaker}
            onSendToHumanClassifier={onSendToHumanClassifier}
            onSendToGemmaCaptioner={onSendToGemmaCaptioner}
            onSendToImageGen={onSendToImageGen}
            onSendToPixelBlast={onSendToPixelBlast}
          />

          {/* Folder Tree Sidebar + Subfolder Cards & Marquee Gallery */}
          <SmbGalleryViewport
            showFolderSidebar={showFolderSidebar}
            folderTree={folderTree}
            currentFolderPath={currentFolderPath}
            browseMode={browseMode}
            expandedFolderPaths={expandedFolderPaths}
            handleNavigateFolder={handleNavigateFolder}
            handleChangeBrowseMode={handleChangeBrowseMode}
            handleToggleExpandFolder={handleToggleExpandFolder}
            isLoadingFolder={isLoadingFolder}
            currentFolderNode={currentFolderNode}
            isVirtualDemo={isVirtualDemo}
            handleLoadFullFolder={handleLoadFullFolder}
            folderDownloadProgress={folderDownloadProgress}
            downloadError={downloadError}
            readyDownload={readyDownload}
            handleCancelFolderDownload={handleCancelFolderDownload}
            setDownloadError={setDownloadError}
            dismissReadyDownload={dismissReadyDownload}
            visibleChildFolders={visibleChildFolders}
            handleDownloadFolder={handleDownloadFolder}
            visibleItems={visibleItems}
            renderedItems={renderedItems}
            visibleOtherFiles={visibleOtherFiles}
            activeFiltersApplied={activeFiltersApplied}
            resetGalleryFilters={resetGalleryFilters}
            includeNestedInFolder={includeNestedInFolder}
            hasAttributeOrSearchFilter={hasAttributeOrSearchFilter}
            galleryContainerRef={galleryContainerRef}
            handleContainerMouseDown={handleContainerMouseDown}
            handleContainerClickCapture={handleContainerClickCapture}
            dragBox={dragBox}
            selectedIds={selectedIds}
            activeModifier={activeModifier}
            isDraggingMarquee={isDraggingMarquee}
            layoutMode={layoutMode}
            gridZoom={gridZoom}
            gridFitMode={gridFitMode}
            setLightboxItemId={setLightboxItemId}
            handleToggleSelect={handleToggleSelect}
            handleToggleStar={handleToggleStar}
            handleRotateItem={handleRotateItem}
            handleCardDownload={handleCardDownload}
            downloadingItemId={downloadingItemId}
            sortField={sortField}
            sortDirection={sortDirection}
            handleListColumnSort={handleListColumnSort}
            handleExplorerItemClick={handleExplorerItemClick}
            share={share}
            onSendToImageEditor={onSendToImageEditor}
            hasMoreToRender={hasMoreToRender}
            loadMoreSentinelRef={loadMoreSentinelRef}
            setVisibleLimit={setVisibleLimit}
            sessionId={sessionId}
            handleDownloadDemoOtherFile={handleDownloadDemoOtherFile}
          />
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

      <SmbGalleryModals
        activeLightboxItem={activeLightboxItem}
        visibleItems={visibleItems}
        items={items}
        actionTargets={actionTargets}
        compareTargets={compareTargets}
        selectedIds={selectedIds}
        setSelectedIds={setSelectedIds}
        setLightboxItemId={setLightboxItemId}
        handleToggleSelect={handleToggleSelect}
        handleToggleStar={handleToggleStar}
        handleSetRating={handleSetRating}
        handleSetTags={handleSetTags}
        availableTags={availableTags}
        handleRotateItem={handleRotateItem}
        handleCardDownload={handleCardDownload}
        downloadingItemId={downloadingItemId}
        readyDownload={readyDownload}
        handleMediaMetadata={handleMediaMetadata}
        share={share}
        toolsModalTab={toolsModalTab}
        setToolsModalTab={setToolsModalTab}
        isCompareOpen={isCompareOpen}
        setIsCompareOpen={setIsCompareOpen}
        isContactSheetOpen={isContactSheetOpen}
        setIsContactSheetOpen={setIsContactSheetOpen}
        handleApplyBulkRename={handleApplyBulkRename}
        handleExportSelectionZip={handleExportSelectionZip}
        onSendToImageEditor={onSendToImageEditor}
        onSendToGifMaker={onSendToGifMaker}
        onSendToHumanClassifier={onSendToHumanClassifier}
        onSendToGemmaCaptioner={onSendToGemmaCaptioner}
        onSendToImageGen={onSendToImageGen}
        onSendToPixelBlast={onSendToPixelBlast}
        onStageInTray={onStageInTray}
        onNotify={onNotify}
      />
    </section>
  );
};
