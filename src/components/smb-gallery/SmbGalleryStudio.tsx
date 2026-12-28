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
import { formatBytesCompact } from '@/utils/editor/imageTransformLogic';
import {
  classifyResolution,
  detectFormat,
  type ScrapedImage,
} from '@/utils/scraper/scraperLogic';
import { FolderGalleryCard } from '@/components/gallery/FolderGalleryCard';
import { FolderLightboxModal } from '@/components/gallery/FolderLightboxModal';
import {
  FolderBreadcrumbBar,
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
    deleteWorkspaceSettingsFromSqlite([SQLITE_KV_KEYS.smbGalleryCatalog]);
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

  const handleExportSelectionZip = async (renamePlan?: BulkRenamePlan) => {
    if (actionTargets.length === 0 || isExportingZip) return;
    setIsExportingZip(true);
    setDownloadError(null);
    const renameMap = renamePlan
      ? new Map(renamePlan.entries.map((entry) => [entry.id, entry.nextFilename]))
      : null;
    try {
      const JSZip = (await import('jszip')).default;
      const zip = new JSZip();
      const archiveTargets = renameMap
        ? actionTargets.map((t) => ({
            ...t,
            filename: renameMap.get(t.id) || t.filename,
          }))
        : actionTargets;
      const archivePaths = buildUniqueFolderArchivePaths(archiveTargets);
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
        const entryPath = archivePaths[i] || archiveTargets[i].filename;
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
      const suffix = renameMap ? 'renamed' : 'smb_images';
      const zipFilename = sanitizeDownloadFilename(`${safeName}_${added}_${suffix}.zip`, 'smb_export.zip');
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

  const downloadSingleItemRef = useRef(handleDownloadSingleItem);
  downloadSingleItemRef.current = handleDownloadSingleItem;
  const handleCardDownload = useCallback((it: FolderGalleryItem) => {
    void downloadSingleItemRef.current(it);
  }, []);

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
            currentFolderPath={currentFolderPath}
            browseMode={browseMode}
            includeNestedInFolder={includeNestedInFolder}
            currentFolderNode={currentFolderNode}
            showFolderSidebar={showFolderSidebar}
            setShowFolderSidebar={setShowFolderSidebar}
            totalItemsCount={items.length}
            handleNavigateFolder={handleNavigateFolder}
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
          <div
            className={`grid grid-cols-1 gap-5 items-start ${
              showFolderSidebar ? 'lg:grid-cols-[248px_minmax(0,1fr)]' : ''
            }`}
          >
            {showFolderSidebar && (
              <div className="min-w-0">
                <FolderTreeSidebar
                  root={folderTree}
                  currentFolderPath={currentFolderPath}
                  browseMode={browseMode}
                  expandedPaths={expandedFolderPaths}
                  onSelectFolder={handleNavigateFolder}
                  onSelectAllFlat={() => handleChangeBrowseMode('flat')}
                  onToggleExpand={handleToggleExpandFolder}
                />
              </div>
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

              <GalleryReadyDownloadBanner
                progress={folderDownloadProgress}
                error={downloadError}
                readyDownload={readyDownload}
                testIdPrefix="smb"
                onCancelProgress={handleCancelFolderDownload}
                onDismissError={() => setDownloadError(null)}
                onDismissReady={dismissReadyDownload}
              />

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
                      onDownloadItem={handleCardDownload}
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
                      onDownloadItem={handleCardDownload}
                      isDownloading={downloadingItemId === item.id}
                    />
                  ))}
                </div>
              )}

              {layoutMode === 'list' && (
                <GalleryListTable
                  testId="smb-gallery-list"
                  items={renderedItems}
                  selectedIds={selectedIds}
                  sortField={sortField}
                  sortDirection={sortDirection}
                  downloadingItemId={downloadingItemId}
                  onSortColumn={handleListColumnSort}
                  onRowClick={handleExplorerItemClick}
                  onToggleSelect={handleToggleSelect}
                  onOpenLightbox={setLightboxItemId}
                  onDownloadItem={handleCardDownload}
                  onRotateItem={handleRotateItem}
                  onToggleStar={handleToggleStar}
                  onSendToImageEditor={
                    onSendToImageEditor
                      ? (it) => onSendToImageEditor(toSmbScrapedImages([it], share))
                      : undefined
                  }
                />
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
          onDownloadItem={handleCardDownload}
          isDownloadingItem={downloadingItemId === activeLightboxItem.id}
          readyDownload={readyDownload}
          onMediaMetadata={handleMediaMetadata}
          onSendToImageEditor={
            onSendToImageEditor
              ? (it) => onSendToImageEditor(toSmbScrapedImages([it], share))
              : undefined
          }
          onSendToGifMaker={
            onSendToGifMaker
              ? (it) => onSendToGifMaker(toSmbScrapedImages([it], share))
              : undefined
          }
          onSendToHumanClassifier={
            onSendToHumanClassifier
              ? (it) => onSendToHumanClassifier(toSmbScrapedImages([it], share))
              : undefined
          }
          onSendToGemmaCaptioner={
            onSendToGemmaCaptioner
              ? (it) => onSendToGemmaCaptioner(toSmbScrapedImages([it], share))
              : undefined
          }
          onSendToImageGen={
            onSendToImageGen
              ? (it) => onSendToImageGen(toSmbScrapedImages([it], share)[0])
              : undefined
          }
          onSendToPixelBlast={
            onSendToPixelBlast
              ? (it) => onSendToPixelBlast(toSmbScrapedImages([it], share)[0], 'SMB Gallery')
              : undefined
          }
          onStageInTray={
            onStageInTray ? (it) => onStageInTray(toSmbScrapedImages([it], share)) : undefined
          }
        />
      )}

      {toolsModalTab !== null && (
        <GalleryToolsModal
          isOpen={true}
          initialTab={toolsModalTab}
          allItems={items}
          targetItems={actionTargets.length > 0 ? actionTargets : items}
          selectedCount={selectedIds.size}
          scope="smb"
          onClose={() => setToolsModalTab(null)}
          onSelectIds={(ids, summary) => {
            setSelectedIds(ids);
            onNotify?.(summary);
          }}
          onCompareIds={(ids) => {
            setSelectedIds(ids);
            setIsCompareOpen(true);
          }}
          onApplyRename={handleApplyBulkRename}
          onExportRenamedZip={(plan) => void handleExportSelectionZip(plan)}
          onNotify={onNotify}
        />
      )}

      {isCompareOpen && (
        <GalleryCompareModal
          isOpen={true}
          items={compareTargets}
          onClose={() => setIsCompareOpen(false)}
        />
      )}

      {isContactSheetOpen && (
        <ContactSheetModal
          isOpen={true}
          items={compareTargets}
          defaultTitle={share || 'SMB Contact Sheet'}
          onClose={() => setIsContactSheetOpen(false)}
          onNotify={onNotify}
        />
      )}
    </section>
  );
};
