'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { motion } from 'motion/react';
import {
  FolderOpen,
  ImagePlus,
  Sparkles,
  Search,
  X,
  ArrowUpNarrowWide,
  ArrowDownWideNarrow,
  LayoutGrid,
  Columns2,
  Columns3,
  Copy,
  Grid3X3,
  List as ListIcon,
  Star,
  ZoomIn,
  ZoomOut,
  SlidersHorizontal,
  PenLine,
  Film,
  Maximize,
  Minimize,
  Layers,
  Users,
  ScanFace,
  RotateCw,
  RotateCcw,
  Loader2,
  Download,
  FolderX,
  Gamepad2,
  Network,
  ScanSearch,
} from 'lucide-react';
import {
  FolderGalleryItem,
  GalleryLayoutMode,
  GalleryMediaKindFilter,
  GalleryOrientationFilter,
  GallerySortDirection,
  GallerySortField,
  buildFolderFileSignature,
  buildUniqueFolderArchivePaths,
  computeProgressiveRenderCount,
  extractAvailableFormats,
  extractMediaFormat,
  extractSubfolderPath,
  filterFolderGalleryItems,
  getGalleryMediaKind,
  getGridColumnClasses,
  getMasonryColumnClasses,
  getMediaMimeTypeByFilename,
  hasActiveGalleryFilters,
  isSupportedGalleryMediaFile,
  shouldStoreArchiveEntry,
  sortFolderGalleryItems,
  summarizeMediaKinds,
  summarizeSelectionStats,
  toggleListSortColumn,
} from '@/utils/gallery/folderGalleryLogic';
import {
  buildFolderTree,
  buildLocalFolderSeeds,
  collectAllExpandableFolderPaths,
  collectVisibleOtherFiles,
  countFolderTreeNodes,
  extractLocalFileExtension,
  filterChildFoldersByQuery,
  filterItemsForFolderView,
  findFolderNode,
  getAncestorFolderPaths,
  getDefaultExpandedFolderPaths,
  indexItemsByFolder,
  normalizeFolderNodePath,
  type FolderBrowseMode,
  type LocalOtherFileRecord,
} from '@/utils/gallery/folderTreeLogic';
import {
  clearLocalFolderBlobs,
  extractDimensionsAndThumbnail,
  getCachedThumbnailMeta,
  registerLocalFolderBlob,
  resolveFolderItemBlob,
} from '@/utils/gallery/folderThumbnailCache';
import { setCachedImageBlob } from '@/utils/core/clientImageCache';
import {
  buildGalleryMetaKey,
  extractAvailableTags,
  hydrateGalleryMetadataFromSqlite,
  hydrateItemsWithMetadata,
  setGalleryItemRating,
  setGalleryItemStarred,
  setGalleryItemTags,
  setGalleryItemsStarredBatch,
} from '@/utils/gallery/galleryMetadataStore';
import { formatBytesCompact } from '@/utils/editor/imageTransformLogic';
import {
  loadCustomLlmSettings,
  usesCustomEndpointLlm,
} from '@/utils/assistant/customLlmConfig';
import {
  ensureImageDataUrlInBrowser,
  scanHumanFaceWithCustomLlm,
} from '@/utils/assistant/customLlmClient';
import { fetchApiJson } from '@/utils/core/safeFetchJson';
import {
  FaceScanResult,
  ScrapedImage,
  classifyResolution,
  detectFormat,
} from '@/utils/scraper/scraperLogic';
import { FolderGalleryCard } from '@/components/gallery/FolderGalleryCard';
import { FolderLightboxModal } from '@/components/gallery/FolderLightboxModal';
import {
  FolderBreadcrumbBar,
  FolderCardGrid,
  FolderTreeSidebar,
  LocalOtherFilesSection,
} from '@/components/smb-gallery/SmbFolderExplorer';
import { useExplorerSelection } from '@/hooks/useExplorerSelection';
import { useVirtualAlbums } from '@/hooks/useVirtualAlbums';
import { MarqueeSelectionBox } from '@/components/gallery/MarqueeSelectionBox';
import { GalleryReadyDownloadBanner, type ReadyGalleryDownload } from '@/components/gallery/GalleryReadyDownloadBanner';
import { GallerySmartFilterBar } from '@/components/gallery/GallerySmartFilterBar';
import {
  GalleryVisualSearchBar,
  type VisualReferencePreview,
  type VisualSearchActiveSummary,
} from '@/components/gallery/GalleryVisualSearchBar';
import {
  clearVisualSearchIndex,
  extractGalleryFileIdFromUrl,
  fetchVisualIndexStats,
  prepareGalleryItemsForVisualSearch,
  runVisualSearchRequest,
} from '@/utils/gallery/visualSearchClient';
import type {
  VisualSearchEngine,
  VisualSearchIndexStats,
  VisualSearchMatch,
  VisualSearchMode,
} from '@/utils/gallery/visualSearchLogic';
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
import {
  sanitizeDownloadFilename,
  triggerBrowserFileDownload,
} from '@/utils/smb/smbDownloadLogic';

import {
  ARTISTIC_SAMPLE_COLLECTION,
  type ArtisticSampleAsset,
} from '@/utils/gallery/artisticGalleryAssets';
import {
  SQLITE_KV_KEYS,
  sanitizeLocalGallerySessionSnapshot,
} from '@/utils/core/workspacePersistenceLogic';
import {
  GALLERY_CACHE_CLEARED_EVENT,
  clearGalleryFolderFilesFromSqlite,
  deleteWorkspaceSettingsFromSqlite,
  fetchWorkspaceStateFromSqlite,
  getCachedSqliteSetting,
  saveGalleryFolderFilesToSqlite,
  saveWorkspaceSettingToSqlite,
} from '@/utils/core/workspaceSqliteClient';

interface FolderGalleryStudioProps {
  embedded?: boolean;
  onNotify?: (msg: string) => void;
  onOpenSmbGallery?: () => void;
  onSendToImageEditor?: (images: ScrapedImage[]) => void;
  onSendToGifMaker?: (images: ScrapedImage[]) => void;
  onSendToHumanClassifier?: (images: ScrapedImage[]) => void;
  onSendToGemmaCaptioner?: (images: ScrapedImage[]) => void;
  onSendToImageGen?: (target: ScrapedImage | ScrapedImage[]) => void;
  onSendToPixelBlast?: (target: ScrapedImage | ScrapedImage[], sourceLabel?: string) => void;
  onStageInTray?: (images: ScrapedImage[]) => void;
}

interface DropFileWithPath {
  file: File;
  relativePath: string;
}

const SAMPLE_FOLDER_BLUEPRINT: ArtisticSampleAsset[] = ARTISTIC_SAMPLE_COLLECTION;

async function readAllDirectoryEntries(
  reader: FileSystemDirectoryReader
): Promise<FileSystemEntry[]> {
  const entries: FileSystemEntry[] = [];
  while (true) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (!batch || batch.length === 0) break;
    entries.push(...batch);
  }
  return entries;
}

async function collectDroppedEntryFiles(
  entry: FileSystemEntry,
  parentPath: string
): Promise<DropFileWithPath[]> {
  if (entry.isFile) {
    const fileEntry = entry as FileSystemFileEntry;
    const file = await new Promise<File>((resolve, reject) => {
      fileEntry.file(resolve, reject);
    });
    const rel = parentPath ? `${parentPath}/${file.name}` : file.name;
    return [{ file, relativePath: rel }];
  }
  if (entry.isDirectory) {
    const dirEntry = entry as FileSystemDirectoryEntry;
    const reader = dirEntry.createReader();
    const children = await readAllDirectoryEntries(reader);
    const nextPath = parentPath ? `${parentPath}/${entry.name}` : entry.name;
    const results: DropFileWithPath[] = [];
    for (const child of children) {
      const nested = await collectDroppedEntryFiles(child, nextPath);
      results.push(...nested);
    }
    return results;
  }
  return [];
}

function toScrapedImages(items: FolderGalleryItem[]): ScrapedImage[] {
  return items.map((item) => ({
    id: item.id,
    thumbnailUrl: item.previewUrl,
    fullUrl: item.previewUrl,
    altText: item.filename,
    filename: item.filename,
    format: detectFormat(item.filename),
    isUnshrunk: true,
    unshrinkMethod: 'Local Folder Master',
    resolutionTier: classifyResolution(item.width, item.height),
    width: item.width,
    height: item.height,
  }));
}

export const FolderGalleryStudio: React.FC<FolderGalleryStudioProps> = ({
  embedded = false,
  onNotify,
  onOpenSmbGallery,
  onSendToImageEditor,
  onSendToGifMaker,
  onSendToHumanClassifier,
  onSendToGemmaCaptioner,
  onSendToImageGen,
  onSendToPixelBlast,
  onStageInTray,
}) => {
  const [items, setItems] = useState<FolderGalleryItem[]>([]);
  const [otherFiles, setOtherFiles] = useState<LocalOtherFileRecord[]>([]);
  const [folderName, setFolderName] = useState<string>('');
  const [isReadingFolder, setIsReadingFolder] = useState<boolean>(false);
  const [isDragActive, setIsDragActive] = useState<boolean>(false);

  // Folder Tree Explorer Navigation State
  const [browseMode, setBrowseMode] = useState<FolderBrowseMode>('folders');
  const [currentFolderPath, setCurrentFolderPath] = useState<string>('');
  const [includeNestedInFolder, setIncludeNestedInFolder] = useState<boolean>(false);
  const [showFolderSidebar, setShowFolderSidebar] = useState<boolean>(true);
  const [expandedFolderPaths, setExpandedFolderPaths] = useState<Set<string>>(
    () => new Set([''])
  );

  // Gallery View, Zoom & Sort State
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
  const [showVisualSearch, setShowVisualSearch] = useState<boolean>(false);
  const [visualQuery, setVisualQuery] = useState<string>('');
  const [visualMode, setVisualMode] = useState<VisualSearchMode>('semantic');
  const [visualEngine, setVisualEngine] = useState<VisualSearchEngine>('hybrid');
  const [visualMinScore, setVisualMinScore] = useState<number>(0);
  const [visualReference, setVisualReference] = useState<VisualReferencePreview | null>(null);
  const [visualMatches, setVisualMatches] = useState<VisualSearchMatch[] | null>(null);
  const [visualSummary, setVisualSummary] = useState<VisualSearchActiveSummary | null>(null);
  const [visualError, setVisualError] = useState<string | null>(null);
  const [visualIndexStats, setVisualIndexStats] = useState<VisualSearchIndexStats | null>(null);
  const [isVisualSearching, setIsVisualSearching] = useState<boolean>(false);
  const [isVisualIndexing, setIsVisualIndexing] = useState<boolean>(false);
  const visualSearchAbortRef = useRef<AbortController | null>(null);
  const [toolsModalTab, setToolsModalTab] = useState<GalleryToolsTab | null>(null);
  const [isCompareOpen, setIsCompareOpen] = useState<boolean>(false);
  const [isContactSheetOpen, setIsContactSheetOpen] = useState<boolean>(false);
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [downloadingItemId, setDownloadingItemId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [readyDownload, setReadyDownload] = useState<ReadyGalleryDownload | null>(null);
  const readyDownloadBlobUrlRef = useRef<string | null>(null);
  const [onlyHumanFaces, setOnlyHumanFaces] = useState<boolean>(false);
  const [faceScanMap, setFaceScanMap] = useState<Record<string, FaceScanResult>>({});
  const [faceScanStatus, setFaceScanStatus] = useState<{
    isScanning: boolean;
    scanned: number;
    total: number;
    error: string | null;
  }>({ isScanning: false, scanned: 0, total: 0, error: null });
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [lightboxItemId, setLightboxItemId] = useState<string | null>(null);
  const [visibleLimit, setVisibleLimit] = useState<number>(60);
  const [isExportingZip, setIsExportingZip] = useState<boolean>(false);

  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const galleryContainerRef = useRef<HTMLDivElement | null>(null);
  const objectUrlsRef = useRef<string[]>([]);
  const ingestGenerationRef = useRef<number>(0);
  const faceScanAbortRef = useRef<AbortController | null>(null);
  const itemsRef = useRef<FolderGalleryItem[]>([]);
  itemsRef.current = items;
  const otherFilesRef = useRef<LocalOtherFileRecord[]>([]);
  otherFilesRef.current = otherFiles;
  const folderNameRef = useRef<string>('');
  folderNameRef.current = folderName;
  const expandedFolderPathsRef = useRef<Set<string>>(expandedFolderPaths);
  expandedFolderPathsRef.current = expandedFolderPaths;
  const hasHydratedSessionRef = useRef<boolean>(false);
  const suppressAutoSaveRef = useRef<boolean>(false);

  const revokeStoredObjectUrls = useCallback(() => {
    for (const url of objectUrlsRef.current) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
    }
    objectUrlsRef.current = [];
    clearLocalFolderBlobs();
  }, []);

  const actionTargetsRef = useRef<FolderGalleryItem[]>([]);
  const getLocalScope = useCallback(() => 'local', []);
  const handleApplyFocusFilter = useCallback(
    ({ tag, query }: { albumId: string | null; tag: string | null; query: string }) => {
      if (tag) setTagFilter(tag);
      if (query) setSearchQuery(query);
    },
    []
  );
  const {
    albums,
    activeAlbumId,
    setActiveAlbumId,
    activeAlbum,
    activeAlbumKeySet,
    handleCreateAlbum,
    handleDeleteAlbum,
    handleAddSelectionToAlbum,
  } = useVirtualAlbums({
    source: 'local',
    getScope: getLocalScope,
    actionTargetsRef,
    onNotify,
    onApplyFocusFilter: handleApplyFocusFilter,
  });

  const buildCurrentSessionSnapshot = useCallback(
    (overrides?: {
      folderName?: string;
      items?: FolderGalleryItem[];
      otherFiles?: LocalOtherFileRecord[];
      expandedFolderPaths?: string[];
    }) =>
      sanitizeLocalGallerySessionSnapshot({
        folderName: overrides?.folderName ?? folderNameRef.current,
        items: overrides?.items ?? itemsRef.current,
        otherFiles: overrides?.otherFiles ?? otherFilesRef.current,
        browseMode,
        currentFolderPath,
        includeNestedInFolder,
        showFolderSidebar,
        expandedFolderPaths: overrides?.expandedFolderPaths ?? Array.from(expandedFolderPaths),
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
        savedAt: Date.now(),
      }),
    [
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
    ]
  );

  // Hydrate saved local folder session & metadata from SQLite on mount
  useEffect(() => {
    let cancelled = false;
    const mountGenId = ingestGenerationRef.current;
    void Promise.all([
      fetchWorkspaceStateFromSqlite(),
      hydrateGalleryMetadataFromSqlite('local'),
    ]).then(([ws, metaMap]) => {
      if (cancelled) return;
      const savedSession = sanitizeLocalGallerySessionSnapshot(
        ws?.settings?.[SQLITE_KV_KEYS.localGallerySession] ??
          getCachedSqliteSetting(SQLITE_KV_KEYS.localGallerySession)
      );

      if (savedSession && ingestGenerationRef.current === mountGenId && itemsRef.current.length === 0) {
        const restoredItems = hydrateItemsWithMetadata(savedSession.items, 'local', metaMap);
        suppressAutoSaveRef.current = true;
        setFolderName(savedSession.folderName);
        setItems(restoredItems);
        setOtherFiles(savedSession.otherFiles);
        setBrowseMode(savedSession.browseMode);
        setCurrentFolderPath(savedSession.currentFolderPath);
        setIncludeNestedInFolder(savedSession.includeNestedInFolder);
        setShowFolderSidebar(savedSession.showFolderSidebar);
        setExpandedFolderPaths(
          new Set(
            savedSession.expandedFolderPaths.length > 0
              ? savedSession.expandedFolderPaths
              : ['']
          )
        );
        setLayoutMode(savedSession.layoutMode);
        setGridZoom(savedSession.gridZoom);
        setGridFitMode(savedSession.gridFitMode);
        setSortField(savedSession.sortField);
        setSortDirection(savedSession.sortDirection);
        setSearchQuery(savedSession.searchQuery);
        setSubfolderFilter(savedSession.subfolderFilter);
        setFormatFilter(savedSession.formatFilter);
        setMediaKindFilter(savedSession.mediaKindFilter);
        setOrientationFilter(savedSession.orientationFilter);
        setFavoritesOnly(savedSession.favoritesOnly);
        setRatingFilter(savedSession.ratingFilter);
        setTagFilter(savedSession.tagFilter);
        queueMicrotask(() => {
          suppressAutoSaveRef.current = false;
        });
      } else if (itemsRef.current.length > 0) {
        setItems((prev) =>
          prev.length > 0 ? hydrateItemsWithMetadata(prev, 'local', metaMap) : prev
        );
      }
      hasHydratedSessionRef.current = true;
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-save local gallery folder session state whenever view, navigation, or durable items change
  useEffect(() => {
    if (!hasHydratedSessionRef.current || suppressAutoSaveRef.current) return;
    if (!folderName && items.length === 0 && otherFiles.length === 0) return;
    const snap = buildCurrentSessionSnapshot({
      folderName,
      items,
      otherFiles,
      expandedFolderPaths: Array.from(expandedFolderPaths),
    });
    if (!snap || (snap.items.length === 0 && snap.otherFiles.length === 0)) return;
    saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.localGallerySession, snap, 250, 1000);
  }, [
    folderName,
    items,
    otherFiles,
    expandedFolderPaths,
    buildCurrentSessionSnapshot,
  ]);

  useEffect(() => {
    return () => {
      ingestGenerationRef.current += 1;
      faceScanAbortRef.current?.abort();
      revokeStoredObjectUrls();
    };
  }, [revokeStoredObjectUrls]);

  const runThumbnailHydration = useCallback(
    async (
      targets: Array<{ item: FolderGalleryItem; file?: Blob }>,
      genId: number
    ) => {
      const batchSize = 8;
      for (let i = 0; i < targets.length; i += batchSize) {
        if (ingestGenerationRef.current !== genId) return;
        const slice = targets.slice(i, i + batchSize);
        const resolved = await Promise.all(
          slice.map(async ({ item, file }) => {
            const signature = item.fileSignature || item.relativePath || item.id;
            const meta = await extractDimensionsAndThumbnail({
              file,
              previewUrl: item.previewUrl,
              filename: item.filename,
              signature,
            });
            return { id: item.id, meta };
          })
        );
        if (ingestGenerationRef.current !== genId) return;
        setItems((prev) => {
          const map = new Map(resolved.map((r) => [r.id, r.meta]));
          let changed = false;
          const next = prev.map((it) => {
            const match = map.get(it.id);
            if (!match) return it;
            const hasDims = match.width > 0 && match.height > 0;
            const hasThumb = Boolean(match.thumbnailUrl);
            if (!hasDims && !hasThumb) return it;
            changed = true;
            return {
              ...it,
              width: hasDims ? match.width : it.width,
              height: hasDims ? match.height : it.height,
              thumbnailUrl: match.thumbnailUrl || it.thumbnailUrl,
            };
          });
          return changed ? next : prev;
        });
      }
    },
    []
  );

  const ingestFileList = useCallback(
    async (fileEntries: DropFileWithPath[], labelHint?: string) => {
      const mediaEntries: DropFileWithPath[] = [];
      const nonMediaEntries: DropFileWithPath[] = [];
      for (const entry of fileEntries) {
        if (isSupportedGalleryMediaFile(entry.file)) {
          mediaEntries.push(entry);
        } else {
          nonMediaEntries.push(entry);
        }
      }

      if (mediaEntries.length === 0 && nonMediaEntries.length === 0) {
        onNotify?.('No files found in that folder.');
        return;
      }

      const genId = ++ingestGenerationRef.current;
      faceScanAbortRef.current?.abort();
      setIsReadingFolder(true);
      revokeStoredObjectUrls();
      setSelectedIds(new Set());
      setLightboxItemId(null);
      setSubfolderFilter('all');
      setCurrentFolderPath('');
      setBrowseMode('folders');
      setIncludeNestedInFolder(false);
      setFormatFilter('all');
      setMediaKindFilter('all');
      setOnlyHumanFaces(false);
      setFaceScanMap({});
      setFaceScanStatus({ isScanning: false, scanned: 0, total: 0, error: null });
      setVisibleLimit(60);

      const firstPath = mediaEntries[0]?.relativePath || nonMediaEntries[0]?.relativePath || '';
      const rootSegment = firstPath.includes('/') ? firstPath.split('/')[0] : '';
      const resolvedLabel = labelHint || rootSegment || 'Local Folder';

      const stamp = Date.now();
      const createdUrls: string[] = [];
      const pendingDecode: Array<{ item: FolderGalleryItem; file: Blob }> = [];
      let cacheHits = 0;

      const initialItems: FolderGalleryItem[] = mediaEntries.map(({ file, relativePath }, idx) => {
        const objUrl = URL.createObjectURL(file);
        createdUrls.push(objUrl);
        const rel = relativePath || file.name;
        const sizeBytes = file.size || 0;
        const lastModified = file.lastModified || stamp;
        const mediaKind = getGalleryMediaKind({ name: file.name, type: file.type });
        const signature = buildFolderFileSignature(rel, sizeBytes, lastModified);
        const cachedMeta = mediaKind === 'image' ? getCachedThumbnailMeta(signature) : null;
        if (cachedMeta && cachedMeta.width > 0 && cachedMeta.height > 0) {
          cacheHits++;
        }

        const item: FolderGalleryItem = {
          id: `fg_${stamp}_${idx}`,
          filename: file.name,
          relativePath: rel,
          subfolder: extractSubfolderPath(rel),
          previewUrl: objUrl,
          thumbnailUrl: cachedMeta?.thumbnailUrl,
          fileSignature: signature,
          objectUrlToRevoke: objUrl,
          width: cachedMeta?.width || 0,
          height: cachedMeta?.height || 0,
          sizeBytes,
          lastModified,
          format: extractMediaFormat(file.name, file.type),
          mediaKind,
          mimeType: file.type || getMediaMimeTypeByFilename(file.name),
          starred: false,
          rotationDeg: 0,
        };

        registerLocalFolderBlob(item.id, file);
        if (mediaKind === 'image') {
          setCachedImageBlob(objUrl, file);
          if (!cachedMeta || cachedMeta.width <= 0 || cachedMeta.height <= 0) {
            pendingDecode.push({ item, file });
          }
        }
        return item;
      });

      const initialOtherFiles: LocalOtherFileRecord[] = nonMediaEntries.map(
        ({ file, relativePath }, idx) => {
          const objUrl = URL.createObjectURL(file);
          createdUrls.push(objUrl);
          const rel = relativePath || file.name;
          return {
            id: `fg_other_${stamp}_${idx}`,
            filename: file.name,
            relativePath: rel,
            subfolder: normalizeFolderNodePath(extractSubfolderPath(rel)),
            sizeBytes: file.size || 0,
            lastModified: file.lastModified || stamp,
            ext: extractLocalFileExtension(file.name),
            mimeType: file.type || 'application/octet-stream',
            downloadUrl: objUrl,
          };
        }
      );

      objectUrlsRef.current = createdUrls;
      const hydratedItems = hydrateItemsWithMetadata(initialItems, 'local');
      const nextTree = buildFolderTree(
        hydratedItems,
        resolvedLabel,
        buildLocalFolderSeeds(initialOtherFiles)
      );
      setFolderName(resolvedLabel);
      setItems(hydratedItems);
      setOtherFiles(initialOtherFiles);
      const defaultExpanded = getDefaultExpandedFolderPaths(nextTree, 2);
      setExpandedFolderPaths(defaultExpanded);
      setIsReadingFolder(false);
      onNotify?.(
        `Loaded ${initialItems.length} media item${initialItems.length === 1 ? '' : 's'}${
          initialOtherFiles.length > 0
            ? ` and ${initialOtherFiles.length} other file${initialOtherFiles.length === 1 ? '' : 's'}`
            : ''
        } from "${resolvedLabel}"${
          cacheHits > 0 ? ` (${cacheHits} restored from thumbnail cache)` : ''
        }.`
      );

      // Persist files into local SQLite in batches so the folder survives reloads & restarts
      const MAX_PERSIST_FILES = 200;
      const MAX_PERSIST_BYTES = 25 * 1024 * 1024;
      const persistCandidates: Array<{
        id: string;
        kind: 'media' | 'other';
        file: Blob;
        filename: string;
        relativePath: string;
      }> = [];
      mediaEntries.forEach(({ file }, idx) => {
        const it = hydratedItems[idx];
        if (it && file.size > 0 && file.size <= MAX_PERSIST_BYTES && persistCandidates.length < MAX_PERSIST_FILES) {
          persistCandidates.push({
            id: it.id,
            kind: 'media',
            file,
            filename: it.filename,
            relativePath: it.relativePath,
          });
        }
      });
      nonMediaEntries.forEach(({ file }, idx) => {
        const other = initialOtherFiles[idx];
        if (other && file.size > 0 && file.size <= MAX_PERSIST_BYTES && persistCandidates.length < MAX_PERSIST_FILES) {
          persistCandidates.push({
            id: other.id,
            kind: 'other',
            file,
            filename: other.filename,
            relativePath: other.relativePath,
          });
        }
      });

      const persistBinaryPromise = (async () => {
        if (persistCandidates.length === 0) return;
        const UPLOAD_BATCH_SIZE = 10;
        const allDurableUrlMap = new Map<string, string>();
        for (let start = 0; start < persistCandidates.length; start += UPLOAD_BATCH_SIZE) {
          if (ingestGenerationRef.current !== genId) return;
          const chunk = persistCandidates.slice(start, start + UPLOAD_BATCH_SIZE);
          const saved = await saveGalleryFolderFilesToSqlite(
            chunk.map(({ id, file, filename, relativePath }) => ({
              id,
              file,
              filename,
              relativePath,
            })),
            resolvedLabel,
            start === 0
          );
          if (ingestGenerationRef.current !== genId || !saved || saved.length === 0) {
            continue;
          }
          const urlMap = new Map(saved.map((entry) => [entry.id, entry.url]));
          for (const [k, v] of urlMap.entries()) {
            allDurableUrlMap.set(k, v);
          }
          for (const entry of chunk) {
            const durableUrl = urlMap.get(entry.id);
            if (durableUrl && entry.kind === 'media') {
              setCachedImageBlob(durableUrl, entry.file);
            }
          }
          setItems((prev) =>
            prev.map((it) => {
              const durableUrl = urlMap.get(it.id);
              return durableUrl ? { ...it, previewUrl: durableUrl } : it;
            })
          );
          setOtherFiles((prev) =>
            prev.map((of) => {
              const durableUrl = urlMap.get(of.id);
              return durableUrl ? { ...of, downloadUrl: durableUrl } : of;
            })
          );
        }

        if (ingestGenerationRef.current !== genId) return;
        const finalItems = itemsRef.current.map((it) => {
          const durable = allDurableUrlMap.get(it.id);
          return durable ? { ...it, previewUrl: durable } : it;
        });
        const finalOthers = otherFilesRef.current.map((of) => {
          const durable = allDurableUrlMap.get(of.id);
          return durable ? { ...of, downloadUrl: durable } : of;
        });
        const finalSnap = buildCurrentSessionSnapshot({
          folderName: resolvedLabel,
          items: finalItems,
          otherFiles: finalOthers,
          expandedFolderPaths: Array.from(expandedFolderPathsRef.current),
        });
        if (finalSnap && (finalSnap.items.length > 0 || finalSnap.otherFiles.length > 0)) {
          saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.localGallerySession, finalSnap, 0);
        }
      })();

      if (pendingDecode.length > 0) {
        await Promise.all([runThumbnailHydration(pendingDecode, genId), persistBinaryPromise]);
      } else {
        await persistBinaryPromise;
      }
    },
    [buildCurrentSessionSnapshot, onNotify, revokeStoredObjectUrls, runThumbnailHydration]
  );

  const handleFolderInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const entries: DropFileWithPath[] = Array.from(fileList).map((file) => ({
      file,
      relativePath:
        (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
    }));
    await ingestFileList(entries);
    e.target.value = '';
  };

  const handleFilesInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const entries: DropFileWithPath[] = Array.from(fileList).map((file) => ({
      file,
      relativePath: file.name,
    }));
    await ingestFileList(entries, 'Selected Images');
    e.target.value = '';
  };

  const handleLoadSampleFolder = async () => {
    const genId = ++ingestGenerationRef.current;
    faceScanAbortRef.current?.abort();
    revokeStoredObjectUrls();
    setSelectedIds(new Set());
    setLightboxItemId(null);
    setSubfolderFilter('all');
    setCurrentFolderPath('');
    setBrowseMode('folders');
    setIncludeNestedInFolder(false);
    setFormatFilter('all');
    setMediaKindFilter('all');
    setSearchQuery('');
    setOrientationFilter('all');
    setFavoritesOnly(false);
    setRatingFilter(0);
    setTagFilter('all');
    setOnlyHumanFaces(false);
    setFaceScanMap({});
    setFaceScanStatus({ isScanning: false, scanned: 0, total: 0, error: null });
    setVisibleLimit(60);

    const nestedFolderMap: Record<string, string> = {
      'Light & Glass': '2026/Light & Glass',
      Horizons: '2026/Horizons',
      Architecture: 'Exhibitions/Architecture',
      'Atelier Portraits': 'Exhibitions/Atelier Portraits',
    };

    const now = Date.now();
    const dayMs = 86_400_000;
    const sampleItems: FolderGalleryItem[] = SAMPLE_FOLDER_BLUEPRINT.map((bp, idx) => {
      const nestedFolder = nestedFolderMap[bp.subfolder] || bp.subfolder;
      const rel = `Curated_Atelier/${nestedFolder}/${bp.filename}`;
      const lastModified = now - bp.lastModifiedOffsetDays * dayMs;
      const signature = buildFolderFileSignature(rel, bp.sizeBytes, 1);
      const cachedMeta = getCachedThumbnailMeta(signature);
      return {
        id: `sample_fg_${idx + 1}`,
        filename: bp.filename,
        relativePath: rel,
        subfolder: nestedFolder,
        previewUrl: bp.previewUrl,
        thumbnailUrl: cachedMeta?.thumbnailUrl,
        fileSignature: signature,
        width: cachedMeta?.width || bp.width,
        height: cachedMeta?.height || bp.height,
        sizeBytes: bp.sizeBytes,
        lastModified,
        format: bp.format,
        starred: Boolean(bp.starred),
        rotationDeg: 0,
      };
    });

    const sampleNoteContent =
      'Curated Atelier Exhibition\n\nFolders:\n- 2026/Light & Glass\n- 2026/Horizons\n- Exhibitions/Architecture\n- Exhibitions/Atelier Portraits\n';
    const sampleSpecContent =
      '# 2026 Lighting Spec\n\n- Color Temp: 5400K daylight balance\n- Exposure Bias: +0.3 EV\n';
    const noteBlob = new Blob([sampleNoteContent], { type: 'text/plain;charset=utf-8' });
    const specBlob = new Blob([sampleSpecContent], { type: 'text/markdown;charset=utf-8' });
    const noteUrl = URL.createObjectURL(noteBlob);
    const specUrl = URL.createObjectURL(specBlob);
    objectUrlsRef.current = [noteUrl, specUrl];

    const sampleOtherFiles: LocalOtherFileRecord[] = [
      {
        id: 'sample_other_1',
        filename: 'exhibition_notes.txt',
        relativePath: 'Curated_Atelier/exhibition_notes.txt',
        subfolder: '',
        sizeBytes: noteBlob.size,
        lastModified: now - dayMs,
        ext: 'TXT',
        mimeType: 'text/plain',
        downloadUrl: noteUrl,
      },
      {
        id: 'sample_other_2',
        filename: 'lighting_spec.md',
        relativePath: 'Curated_Atelier/2026/lighting_spec.md',
        subfolder: '2026',
        sizeBytes: specBlob.size,
        lastModified: now - 2 * dayMs,
        ext: 'MD',
        mimeType: 'text/markdown',
        downloadUrl: specUrl,
      },
    ];

    const hydratedSamples = hydrateItemsWithMetadata(sampleItems, 'local');
    const nextTree = buildFolderTree(
      hydratedSamples,
      'Curated_Atelier',
      buildLocalFolderSeeds(sampleOtherFiles)
    );
    const defaultExpanded = getDefaultExpandedFolderPaths(nextTree, 2);
    setFolderName('Curated_Atelier');
    setItems(hydratedSamples);
    setOtherFiles(sampleOtherFiles);
    setExpandedFolderPaths(defaultExpanded);
    onNotify?.(`Loaded ${hydratedSamples.length} works and ${sampleOtherFiles.length} companion files across nested folders.`);

    // Persist companion text/markdown files into SQLite & clear stale local folder binary cache
    const persistSamplePromise = (async () => {
      const saved = await saveGalleryFolderFilesToSqlite(
        [
          {
            id: 'sample_other_1',
            file: noteBlob,
            filename: 'exhibition_notes.txt',
            relativePath: 'Curated_Atelier/exhibition_notes.txt',
          },
          {
            id: 'sample_other_2',
            file: specBlob,
            filename: 'lighting_spec.md',
            relativePath: 'Curated_Atelier/2026/lighting_spec.md',
          },
        ],
        'Curated_Atelier',
        true
      );
      if (ingestGenerationRef.current !== genId) return;
      const urlMap = new Map((saved || []).map((entry) => [entry.id, entry.url]));
      const durableOthers = sampleOtherFiles.map((of) => ({
        ...of,
        downloadUrl: urlMap.get(of.id) || of.downloadUrl,
      }));
      if (saved && saved.length > 0) {
        setOtherFiles(durableOthers);
      }
      const snap = buildCurrentSessionSnapshot({
        folderName: 'Curated_Atelier',
        items: hydratedSamples,
        otherFiles: durableOthers,
        expandedFolderPaths: Array.from(defaultExpanded),
      });
      if (snap) {
        saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.localGallerySession, snap, 0);
      }
    })();

    const uncached = sampleItems
      .filter((it) => !it.thumbnailUrl)
      .map((item) => ({ item }));
    if (uncached.length > 0) {
      await Promise.all([runThumbnailHydration(uncached, genId), persistSamplePromise]);
    } else {
      await persistSamplePromise;
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);

    const dataItems = e.dataTransfer?.items;
    if (dataItems && dataItems.length > 0) {
      const collected: DropFileWithPath[] = [];
      let usedEntries = false;
      for (const dtItem of Array.from(dataItems)) {
        const getEntry = (dtItem as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null })
          .webkitGetAsEntry;
        if (typeof getEntry === 'function') {
          const entry = getEntry.call(dtItem);
          if (entry) {
            usedEntries = true;
            const nested = await collectDroppedEntryFiles(entry, '');
            collected.push(...nested);
          }
        }
      }
      if (usedEntries && collected.length > 0) {
        await ingestFileList(collected);
        return;
      }
    }

    const files = e.dataTransfer?.files;
    if (files && files.length > 0) {
      await ingestFileList(
        Array.from(files).map((file) => ({
          file,
          relativePath: file.name,
        })),
        'Dropped Images'
      );
    }
  };

  const resetGalleryUiState = useCallback(() => {
    ingestGenerationRef.current += 1;
    faceScanAbortRef.current?.abort();
    revokeStoredObjectUrls();
    setItems([]);
    setOtherFiles([]);
    setFolderName('');
    setSelectedIds(new Set());
    setLightboxItemId(null);
    setSearchQuery('');
    setSubfolderFilter('all');
    setCurrentFolderPath('');
    setBrowseMode('folders');
    setIncludeNestedInFolder(false);
    setExpandedFolderPaths(new Set(['']));
    setFormatFilter('all');
    setOrientationFilter('all');
    setFavoritesOnly(false);
    setRatingFilter(0);
    setTagFilter('all');
    setOnlyHumanFaces(false);
    setFaceScanMap({});
    setFaceScanStatus({ isScanning: false, scanned: 0, total: 0, error: null });
    setVisibleLimit(60);
    deleteWorkspaceSettingsFromSqlite([SQLITE_KV_KEYS.localGallerySession]);
  }, [revokeStoredObjectUrls]);

  const handleClearGallery = () => {
    resetGalleryUiState();
    void clearGalleryFolderFilesFromSqlite();
  };

  useEffect(() => {
    const handleExternalClear = () => {
      resetGalleryUiState();
    };
    window.addEventListener(GALLERY_CACHE_CLEARED_EVENT, handleExternalClear);
    return () => {
      window.removeEventListener(GALLERY_CACHE_CLEARED_EVENT, handleExternalClear);
    };
  }, [resetGalleryUiState]);

  const handleToggleStar = useCallback((id: string) => {
    const target = itemsRef.current.find((item) => item.id === id);
    if (!target) return;
    const nextStarred = !target.starred;
    setGalleryItemStarred('local', target, nextStarred);
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, starred: nextStarred } : item))
    );
  }, []);

  const handleSetRating = useCallback((id: string, rating: number) => {
    const target = itemsRef.current.find((item) => item.id === id);
    if (!target) return;
    const safeRating = Math.max(0, Math.min(5, Math.round(rating)));
    setGalleryItemRating('local', target, safeRating);
    setItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, rating: safeRating > 0 ? safeRating : undefined } : item
      )
    );
  }, []);

  const handleSetTags = useCallback((id: string, tags: string[]) => {
    const target = itemsRef.current.find((item) => item.id === id);
    if (!target) return;
    setGalleryItemTags('local', target, tags);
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

  const folderSeeds = useMemo(() => buildLocalFolderSeeds(otherFiles), [otherFiles]);
  const folderTree = useMemo(
    () => buildFolderTree(items, folderName || 'Root', folderSeeds),
    [items, folderName, folderSeeds]
  );
  const totalFolderCount = useMemo(() => countFolderTreeNodes(folderTree), [folderTree]);
  const currentFolderNode = useMemo(
    () => findFolderNode(folderTree, currentFolderPath) || folderTree,
    [folderTree, currentFolderPath]
  );
  const itemsByFolderMap = useMemo(() => indexItemsByFolder(items), [items]);
  const mediaCounts = useMemo(() => summarizeMediaKinds(items), [items]);
  const hasNonImageMedia = mediaCounts.video > 0 || mediaCounts.audio > 0;
  const availableFormats = useMemo(() => extractAvailableFormats(items), [items]);
  const availableTags = useMemo(() => extractAvailableTags(items), [items]);
  const starredCount = useMemo(() => items.filter((i) => i.starred).length, [items]);
  const cachedThumbsCount = useMemo(
    () => items.filter((i) => Boolean(i.thumbnailUrl)).length,
    [items]
  );
  const totalBytes = useMemo(
    () =>
      folderTree.totalBytes > 0
        ? folderTree.totalBytes
        : items.reduce((acc, it) => acc + (it.sizeBytes || 0), 0),
    [folderTree.totalBytes, items]
  );
  const humanFaceCount = useMemo(
    () =>
      items.filter((it) => {
        const scan = faceScanMap[it.id];
        return Boolean(scan && !scan.error && scan.hasHumanFace);
      }).length,
    [items, faceScanMap]
  );
  const scannedFaceCount = useMemo(
    () => items.filter((it) => Boolean(faceScanMap[it.id])).length,
    [items, faceScanMap]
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

  const handleExpandAllFolders = useCallback(() => {
    setExpandedFolderPaths(collectAllExpandableFolderPaths(folderTree));
  }, [folderTree]);

  const handleCollapseAllFolders = useCallback(() => {
    setExpandedFolderPaths(new Set(['']));
  }, []);

  const handleChangeBrowseMode = useCallback((mode: FolderBrowseMode) => {
    setBrowseMode(mode);
    setSelectedIds(new Set());
    setVisibleLimit(60);
  }, []);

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
      onlyHumanFaces ||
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
      onlyHumanFaces,
      activeSmartFilterCount,
      activeAlbumId,
    ]
  );

  const visibleChildFolders = useMemo(() => {
    if (browseMode !== 'folders') return [];
    return filterChildFoldersByQuery(currentFolderNode, deferredSearchQuery);
  }, [browseMode, currentFolderNode, deferredSearchQuery]);

  const visibleOtherFiles = useMemo(
    () =>
      collectVisibleOtherFiles(otherFiles, {
        currentFolderPath,
        mode: browseMode,
        includeNestedInFolder: includeNestedInFolder || hasAttributeOrSearchFilter,
        query: deferredSearchQuery,
      }),
    [otherFiles, currentFolderPath, browseMode, includeNestedInFolder, hasAttributeOrSearchFilter, deferredSearchQuery]
  );

  const visibleItems = useMemo(() => {
    const scopeNested = includeNestedInFolder || hasAttributeOrSearchFilter;
    const baseScoped =
      browseMode === 'folders' && !scopeNested
        ? itemsByFolderMap.get(normalizeFolderNodePath(currentFolderPath)) || []
        : filterItemsForFolderView(items, {
            currentFolderPath,
            mode: browseMode,
            includeNestedInFolder: scopeNested,
          });
    const folderScoped = activeAlbumKeySet
      ? baseScoped.filter((it) => activeAlbumKeySet.has(buildGalleryMetaKey('local', it)))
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
      onlyHumanFaces,
      faceScanMap,
    });
    const visualFilteredAndSorted = visualMatches
      ? (() => {
          const matchRank = new Map<string, number>();
          visualMatches.forEach((m, idx) => matchRank.set(m.id, idx));
          return filtered
            .filter((it) => matchRank.has(it.id))
            .sort((a, b) => (matchRank.get(a.id) ?? 9999) - (matchRank.get(b.id) ?? 9999));
        })()
      : sortFolderGalleryItems(filtered, sortField, sortDirection);
    return visualFilteredAndSorted;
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
    onlyHumanFaces,
    faceScanMap,
    visualMatches,
    sortField,
    sortDirection,
  ]);

  const visualMatchById = useMemo(() => {
    const map = new Map<string, VisualSearchMatch>();
    if (visualMatches) {
      for (const m of visualMatches) map.set(m.id, m);
    }
    return map;
  }, [visualMatches]);

  const totalPhotoCount = useMemo(
    () => items.filter((it) => getGalleryMediaKind(it) === 'image').length,
    [items]
  );

  useEffect(() => {
    if (!showVisualSearch) return;
    let cancelled = false;
    void fetchVisualIndexStats('local').then((stats) => {
      if (!cancelled && stats) setVisualIndexStats(stats);
    });
    return () => {
      cancelled = true;
    };
  }, [showVisualSearch]);

  useEffect(() => {
    return () => {
      visualSearchAbortRef.current?.abort();
    };
  }, []);

  const handleClearVisualSearch = useCallback(() => {
    visualSearchAbortRef.current?.abort();
    setVisualQuery('');
    setVisualReference(null);
    setVisualMatches(null);
    setVisualSummary(null);
    setVisualError(null);
  }, []);

  const handleExecuteVisualSearch = useCallback(
    async (override?: {
      query?: string;
      mode?: VisualSearchMode;
      engine?: VisualSearchEngine;
      reference?: VisualReferencePreview | null;
      minScore?: number;
    }) => {
      const nextQuery = (override?.query !== undefined ? override.query : visualQuery).trim();
      const nextMode = override?.mode ?? visualMode;
      const nextEngine = override?.engine ?? visualEngine;
      const nextRef = override?.reference !== undefined ? override.reference : visualReference;
      const nextMinScore = override?.minScore ?? visualMinScore;

      if (!nextQuery && !nextRef) {
        setVisualError('Enter a description or choose a reference image to search.');
        return;
      }

      const photoPool = itemsRef.current.filter((it) => getGalleryMediaKind(it) === 'image');
      if (photoPool.length === 0) {
        setVisualError('Load a folder with photos first to run visual search.');
        return;
      }

      visualSearchAbortRef.current?.abort();
      const controller = new AbortController();
      visualSearchAbortRef.current = controller;

      setIsVisualSearching(true);
      setVisualError(null);
      setShowVisualSearch(true);

      try {
        const prepared = await prepareGalleryItemsForVisualSearch(photoPool, 48);
        if (controller.signal.aborted) return;

        let referenceItemId: string | undefined;
        let referenceGalleryFileId: string | undefined;
        let referenceImageDataUrl: string | undefined;

        if (nextRef) {
          if (nextRef.kind === 'gallery' && nextRef.galleryItemId) {
            referenceItemId = nextRef.galleryItemId;
            const refItem = photoPool.find((it) => it.id === nextRef.galleryItemId);
            referenceGalleryFileId = extractGalleryFileIdFromUrl(refItem?.previewUrl);
          } else if (nextRef.uploadedDataUrl) {
            referenceImageDataUrl = nextRef.uploadedDataUrl;
          }
        }

        const res = await runVisualSearchRequest({
          action: nextRef && !nextQuery ? 'similar' : 'search',
          scope: 'local',
          query: nextQuery,
          mode: nextMode,
          engine: nextEngine,
          useAiRerank: nextEngine === 'hybrid' && nextMode !== 'visual',
          minScore: nextMinScore,
          referenceItemId,
          referenceGalleryFileId,
          referenceImageDataUrl,
          items: prepared,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;
        if (res.ok === false) {
          setVisualError(res.error);
          return;
        }

        setVisualMatches(res.data.matches);
        setVisualIndexStats(res.data.indexStats);
        setVisualSummary({
          querySummary: res.data.querySummary,
          matchCount: res.data.matches.length,
          durationMs: res.data.durationMs,
          engineUsed: res.data.engineUsed,
          aiReranked: res.data.aiReranked,
          newlyEmbeddedCount: res.data.newlyEmbeddedCount,
          reusedFromCacheCount: res.data.reusedFromCacheCount,
          warning: res.data.warning,
        });
        // Show ranked visual matches immediately in a flat grid without folder tiles above them
        if (res.data.matches.length > 0 && browseMode === 'folders') {
          setBrowseMode('flat');
          setIncludeNestedInFolder(true);
        }
        onNotify?.(
          `Found ${res.data.matches.length} visual ${res.data.matches.length === 1 ? 'match' : 'matches'}${res.data.aiReranked ? ' (AI verified)' : ''}.`
        );
      } catch (err) {
        if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        setVisualError(err instanceof Error ? err.message : 'Visual search failed. Please retry.');
      } finally {
        if (!controller.signal.aborted) {
          setIsVisualSearching(false);
        }
      }
    },
    [
      visualQuery,
      visualMode,
      visualEngine,
      visualReference,
      visualMinScore,
      browseMode,
      includeNestedInFolder,
      onNotify,
    ]
  );

  const handleFindSimilarById = useCallback(
    (id: string) => {
      const target = itemsRef.current.find((it) => it.id === id);
      if (!target || getGalleryMediaKind(target) !== 'image') return;
      const ref: VisualReferencePreview = {
        kind: 'gallery',
        label: target.filename,
        previewUrl: target.thumbnailUrl || target.previewUrl,
        galleryItemId: target.id,
      };
      setShowVisualSearch(true);
      setVisualReference(ref);
      setVisualQuery('');
      void handleExecuteVisualSearch({ reference: ref, query: '' });
    },
    [handleExecuteVisualSearch]
  );

  const handlePreIndexVisualSearch = useCallback(async () => {
    const photoPool = itemsRef.current.filter((it) => getGalleryMediaKind(it) === 'image');
    if (photoPool.length === 0) return;
    setIsVisualIndexing(true);
    setVisualError(null);
    try {
      const prepared = await prepareGalleryItemsForVisualSearch(photoPool, 48);
      const res = await runVisualSearchRequest({
        action: 'index',
        scope: 'local',
        mode: visualMode,
        engine: visualEngine,
        useAiRerank: false,
        items: prepared,
      });
      if (res.ok === false) {
        setVisualError(res.error);
        return;
      }
      setVisualIndexStats(res.data.indexStats);
      onNotify?.(res.data.querySummary);
    } finally {
      setIsVisualIndexing(false);
    }
  }, [visualMode, visualEngine, onNotify]);

  const handleClearVisualIndex = useCallback(async () => {
    const stats = await clearVisualSearchIndex('local');
    if (stats) {
      setVisualIndexStats(stats);
      onNotify?.('Cleared cached visual search index.');
    }
  }, [onNotify]);

  const orderedVisibleIds = useMemo(
    () => visibleItems.map((it) => it.id),
    [visibleItems]
  );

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
        onlyHumanFaces,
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
      onlyHumanFaces,
    ]
  );

  const selectionStats = useMemo(
    () => summarizeSelectionStats(items, selectedIds),
    [items, selectedIds]
  );

  const handleResetFilters = useCallback(() => {
    setSearchQuery('');
    setSubfolderFilter('all');
    setFormatFilter('all');
    setMediaKindFilter('all');
    setOrientationFilter('all');
    setFavoritesOnly(false);
    setRatingFilter(0);
    setTagFilter('all');
    setSmartFilters(DEFAULT_SMART_FILTER_STATE);
    setOnlyHumanFaces(false);
    setActiveAlbumId(null);
    handleClearVisualSearch();
  }, [handleClearVisualSearch]);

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
    onNotify?.(`Rotated ${actionTargets.length} image(s) by 90°.`);
  };

  const handleBatchStarSelected = () => {
    if (actionTargets.length === 0) return;
    const targetSet = new Set(actionTargets.map((it) => it.id));
    const allStarred = actionTargets.every((it) => it.starred);
    const nextStarred = !allStarred;
    setGalleryItemsStarredBatch('local', actionTargets, nextStarred);
    setItems((prev) =>
      prev.map((it) => (targetSet.has(it.id) ? { ...it, starred: nextStarred } : it))
    );
    onNotify?.(
      allStarred
        ? `Removed star from ${actionTargets.length} image(s).`
        : `Starred ${actionTargets.length} image(s).`
    );
  };

  const compareTargets = useMemo(
    () => (photoActionTargets.length >= 2 ? photoActionTargets : items.filter((it) => getGalleryMediaKind(it) === 'image')),
    [photoActionTargets, items]
  );

  const publishReadyDownload = useCallback((next: ReadyGalleryDownload) => {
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
    setReadyDownload(next);
  }, []);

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

  const handleDownloadSingleItem = useCallback(
    async (target: FolderGalleryItem) => {
      if (!target || downloadingItemId) return;
      const safeName = sanitizeDownloadFilename(target.filename, 'media_file');
      setDownloadingItemId(target.id);
      setDownloadError(null);
      try {
        const blob = await resolveFolderItemBlob(target.id, target.previewUrl);
        if (!blob || blob.size === 0) {
          throw new Error(`Could not read bytes for ${target.filename}.`);
        }
        const url = URL.createObjectURL(blob);
        publishReadyDownload({
          url,
          filename: safeName,
          isBlobUrl: true,
          itemId: target.id,
          detail: formatBytesCompact(blob.size),
        });
        triggerBrowserFileDownload(url, safeName);
        onNotify?.(`Ready to save ${safeName}.`);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : `Could not download ${target.filename}.`;
        setDownloadError(msg);
        onNotify?.(msg);
      } finally {
        setDownloadingItemId(null);
      }
    },
    [downloadingItemId, publishReadyDownload, onNotify]
  );

  const downloadSingleItemRef = useRef(handleDownloadSingleItem);
  downloadSingleItemRef.current = handleDownloadSingleItem;
  const handleCardDownload = useCallback((it: FolderGalleryItem) => {
    void downloadSingleItemRef.current(it);
  }, []);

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

      for (let i = 0; i < actionTargets.length; i++) {
        const target = actionTargets[i];
        const blob = await resolveFolderItemBlob(target.id, target.previewUrl);
        if (!blob || blob.size === 0) continue;
        const entryPath = archivePaths[i] || archiveTargets[i].filename;
        zip.file(entryPath, blob, {
          compression: shouldStoreArchiveEntry(entryPath) ? 'STORE' : 'DEFLATE',
        });
        added++;
      }

      if (added === 0) {
        const msg = 'No readable image bytes found to package into a .ZIP archive.';
        setDownloadError(msg);
        onNotify?.(msg);
        return;
      }

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(zipBlob);
      const safeName = (folderName || 'folder_gallery').replace(/[^a-zA-Z0-9._-]+/g, '_');
      const suffix = renameMap ? 'renamed' : 'images';
      const zipFilename = sanitizeDownloadFilename(`${safeName}_${added}_${suffix}.zip`, 'folder_export.zip');
      publishReadyDownload({
        url,
        filename: zipFilename,
        isBlobUrl: true,
        detail: `${added} file(s) ready`,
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

  const handleScanHumanFaces = async () => {
    if (faceScanStatus.isScanning) {
      faceScanAbortRef.current?.abort();
      faceScanAbortRef.current = null;
      setFaceScanStatus((prev) => ({ ...prev, isScanning: false }));
      return;
    }

    const targets = items.filter((it) => !faceScanMap[it.id] || Boolean(faceScanMap[it.id].error));
    if (targets.length === 0) {
      setOnlyHumanFaces((prev) => !prev);
      return;
    }

    faceScanAbortRef.current?.abort();
    const controller = new AbortController();
    faceScanAbortRef.current = controller;

    const customLlm = loadCustomLlmSettings();
    const accumulated: Record<string, FaceScanResult> = { ...faceScanMap };
    setFaceScanStatus({ isScanning: true, scanned: 0, total: targets.length, error: null });

    let scannedSoFar = 0;
    const BATCH_SIZE = 6;

    try {
      for (let i = 0; i < targets.length; i += BATCH_SIZE) {
        if (controller.signal.aborted) break;
        const chunk = targets.slice(i, i + BATCH_SIZE);

        if (usesCustomEndpointLlm(customLlm.provider)) {
          for (const item of chunk) {
            if (controller.signal.aborted) break;
            try {
              const dataUrl = await ensureImageDataUrlInBrowser(
                item.thumbnailUrl || item.previewUrl,
                512
              );
              const verdict = await scanHumanFaceWithCustomLlm(customLlm, {
                id: item.id,
                imageDataUrl: dataUrl,
                signal: controller.signal,
              });
              accumulated[item.id] = {
                hasHumanFace: verdict.hasHumanFace,
                faceCount: verdict.faceCount,
                confidence: verdict.confidence,
                subjectSummary: verdict.subjectSummary,
                error: verdict.error,
              };
            } catch (err: any) {
              accumulated[item.id] = {
                hasHumanFace: false,
                faceCount: 0,
                confidence: 0,
                subjectSummary: '',
                error: err?.message || 'LLM face scan failed',
              };
            }
          }
          setFaceScanMap({ ...accumulated });
        } else {
          const payloadImages = await Promise.all(
            chunk.map(async (item) => {
              let previewDataUrl: string | undefined;
              try {
                previewDataUrl = await ensureImageDataUrlInBrowser(
                  item.thumbnailUrl || item.previewUrl,
                  512
                );
              } catch {
                previewDataUrl = undefined;
              }
              return {
                id: item.id,
                url: item.previewUrl,
                thumbnailUrl: item.thumbnailUrl,
                filename: item.filename,
                previewDataUrl,
              };
            })
          );

          const { ok, data, error } = await fetchApiJson('/api/ai/human-face-filter', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ images: payloadImages }),
            signal: controller.signal,
          });

          if (controller.signal.aborted) break;
          if (!ok || !data || !Array.isArray(data.results)) {
            throw new Error(data?.error || error || 'AI face detection failed.');
          }
          for (const row of data.results as Array<FaceScanResult & { id: string }>) {
            if (row && typeof row.id === 'string') {
              accumulated[row.id] = {
                hasHumanFace: Boolean(row.hasHumanFace),
                faceCount: Number(row.faceCount || 0),
                confidence: Number(row.confidence || 0),
                subjectSummary: String(row.subjectSummary || ''),
                error: row.error,
              };
            }
          }
          setFaceScanMap({ ...accumulated });
        }

        scannedSoFar += chunk.length;
        setFaceScanStatus({
          isScanning: true,
          scanned: Math.min(scannedSoFar, targets.length),
          total: targets.length,
          error: null,
        });
      }

      if (controller.signal.aborted) return;

      const matched = items.filter((it) => {
        const scan = accumulated[it.id];
        return Boolean(scan && !scan.error && scan.hasHumanFace);
      }).length;
      setFaceScanStatus({
        isScanning: false,
        scanned: targets.length,
        total: targets.length,
        error: null,
      });
      if (matched > 0) {
        setOnlyHumanFaces(true);
      }
      onNotify?.(`AI person scan complete: ${matched} photo(s) with human faces.`);
    } catch (err: any) {
      if (controller.signal.aborted || err?.name === 'AbortError') return;
      const msg = err?.message || 'AI person scan failed.';
      setFaceScanStatus({
        isScanning: false,
        scanned: scannedSoFar,
        total: targets.length,
        error: msg,
      });
      onNotify?.(msg);
    } finally {
      if (faceScanAbortRef.current === controller) {
        faceScanAbortRef.current = null;
      }
    }
  };

  return (
    <section
      aria-label="Local Folder Gallery Studio"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragActive(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDragActive(false);
        }
      }}
      onDrop={handleDrop}
      className="space-y-5"
    >
      {/* Hidden native inputs for reliable iframe & desktop folder/file picking */}
      <input
        ref={folderInputRef}
        type="file"
        multiple
        onChange={handleFolderInputChange}
        className="hidden"
        aria-hidden="true"
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*,audio/*"
        multiple
        onChange={handleFilesInputChange}
        className="hidden"
        aria-hidden="true"
      />

      {/* Empty State: Single Unified Studio Intake Stage */}
      {items.length === 0 && otherFiles.length === 0 ? (
        <motion.div
          animate={{ scale: isDragActive ? 1.008 : 1 }}
          transition={{ type: 'spring', stiffness: 360, damping: 28 }}
          className={`fv-surface border rounded-2xl p-6 sm:p-8 lg:p-10 transition-colors ${
            isDragActive
              ? 'border-blue-600 ring-2 ring-blue-600/20 bg-blue-50/30 dark:bg-blue-950/20'
              : 'border-[#E2E2DF] dark:border-white/[0.08]'
          }`}
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-10 items-center">
            {/* Left: Editorial Heading, Metadata & Folder/File Actions */}
            <div className="lg:col-span-7 space-y-5">
              <div className="space-y-2.5">
                {embedded ? (
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight leading-[1.15]">
                    Local Folder
                  </h2>
                ) : (
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight leading-[1.15]">
                    Folder Gallery
                  </h1>
                )}
                <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-xl">
                  Open any local directory or drop folders anywhere here to inspect photos, videos, and audio with live grid zooming, multi-field sorting, AI face isolation, and a fullscreen media viewer.
                </p>
              </div>

              <p className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                Subfolders · JPG · PNG · WebP · MP4 · WebM · MOV · MP3 · WAV · 100% browser-private
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => folderInputRef.current?.click()}
                  disabled={isReadingFolder}
                  className="fv-press inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FolderOpen className="w-4 h-4" />
                  <span>Pick Folder</span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isReadingFolder}
                  className="fv-press inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20 text-[#111113] dark:text-[#F4F4F6] rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ImagePlus className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Pick Files</span>
                </button>

                {!embedded && onOpenSmbGallery && (
                  <button
                    type="button"
                    onClick={onOpenSmbGallery}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-white dark:bg-[#141418] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/60 text-[#111113] dark:text-[#F4F4F6] rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Network className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span>Online SMB Gallery</span>
                  </button>
                )}
              </div>
            </div>

            {/* Right: Integrated Drop Target & Sample Contact Sheet */}
            <div
              className={`lg:col-span-5 rounded-xl border border-dashed p-5 space-y-4 transition-colors ${
                isDragActive
                  ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/25'
                  : 'border-[#D5D5D0] dark:border-white/[0.14] bg-[#F6F6F4]/70 dark:bg-[#09090B]/60'
              }`}
            >
              <div className="flex items-center gap-3">
                <motion.div
                  animate={{
                    y: isDragActive ? -3 : 0,
                    scale: isDragActive ? 1.06 : 1,
                  }}
                  transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                  className={`w-10 h-10 rounded-xl bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0 ${
                    isDragActive ? '' : 'fv-ambient-float'
                  }`}
                >
                  <FolderOpen className="w-5 h-5" />
                </motion.div>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-semibold text-[#111113] dark:text-[#F4F4F6]">
                    Drop a folder or images here
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Or explore the gallery with a curated fine-art collection
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2" aria-hidden="true">
                {SAMPLE_FOLDER_BLUEPRINT.slice(0, 4).map((sample) => (
                  <div
                    key={sample.filename}
                    className="aspect-[4/3] rounded-lg overflow-hidden bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF]/70 dark:border-white/[0.06]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={sample.previewUrl}
                      alt=""
                      className="w-full h-full object-cover"
                      loading="eager"
                    />
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={handleLoadSampleFolder}
                className="fv-press w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/60 dark:hover:border-blue-500/50 text-[#111113] dark:text-[#F4F4F6] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>Try Sample Exhibition (6 Works)</span>
              </button>
            </div>
          </div>
          {isReadingFolder && (
            <div className="mt-6 space-y-2" role="status" aria-live="polite">
              <div className="flex items-center gap-2 text-xs font-medium text-blue-600 dark:text-blue-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span>Loading files and folders…</span>
              </div>
              <div className="h-1 w-full rounded-full bg-blue-500/15 fv-loading-bar" />
            </div>
          )}
        </motion.div>
      ) : (
        /* Loaded State: Unboxed Studio Header + Single Streamlined Toolbar */
        <>
          <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 px-0.5">
            <div className="space-y-1 min-w-0">
              {embedded ? (
                <h2 className="font-display text-lg sm:text-xl font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight">
                  Local Folder
                </h2>
              ) : (
                <h1 className="font-display text-xl sm:text-2xl font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight">
                  Folder Gallery
                </h1>
              )}
              <p className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400 leading-relaxed break-words">
                {folderName} · {visibleItems.length}
                {visibleItems.length !== items.length ? ` of ${items.length}` : ''}{' '}
                {hasNonImageMedia ? 'items' : 'images'}
                {otherFiles.length > 0
                  ? ` · ${otherFiles.length} other file${otherFiles.length === 1 ? '' : 's'}`
                  : ''}{' '}
                · {totalFolderCount} folder{totalFolderCount === 1 ? '' : 's'}
                {totalBytes > 0 ? ` · ${formatBytesCompact(totalBytes)}` : ''}
                {cachedThumbsCount > 0 ? ` · ${cachedThumbsCount} cached` : ''}
                {starredCount > 0 ? ` · ${starredCount} starred` : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => folderInputRef.current?.click()}
                disabled={isReadingFolder}
                className="fv-press inline-flex items-center gap-2 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Change Folder</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isReadingFolder}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20 text-[#111113] dark:text-[#F4F4F6] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ImagePlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>Pick Files</span>
              </button>

              <button
                type="button"
                onClick={handleClearGallery}
                aria-label="Close loaded folder"
                className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FolderX className="w-3.5 h-3.5" />
                <span>Close Folder</span>
              </button>
            </div>
          </header>

          <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl divide-y divide-[#E2E2DF]/70 dark:divide-white/[0.06] overflow-hidden">
            {/* Folder Explorer Breadcrumbs, Tree Sidebar Toggle & Nested/Flat Switch */}
            <FolderBreadcrumbBar
              rootLabel={folderName || 'Local Folder'}
              currentFolderPath={currentFolderPath}
              browseMode={browseMode}
              includeNestedInFolder={includeNestedInFolder}
              currentHasSubfolders={currentFolderNode.children.length > 0}
              showSidebar={showFolderSidebar}
              totalCount={items.length}
              ariaLabel="Local folder breadcrumbs"
              itemNoun={hasNonImageMedia ? 'items' : 'photos'}
              nestedToggleLabel={hasNonImageMedia ? 'Show nested items' : 'Show nested photos'}
              nestedToggleShortLabel="Nested"
              onToggleSidebar={() => setShowFolderSidebar((s) => !s)}
              onNavigateFolder={handleNavigateFolder}
              onChangeBrowseMode={handleChangeBrowseMode}
              onToggleIncludeNested={() => setIncludeNestedInFolder((v) => !v)}
            />

            {/* Row 1: Search, Filters, Sort, Zoom & View Switch */}
            <div className="p-3 sm:px-3.5 flex flex-wrap items-center justify-between gap-2">
              {/* Search & Filter Group */}
              <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0 basis-full xl:basis-auto">
                <div className="relative w-full sm:w-44 lg:w-52">
                  <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search name or tag..."
                    aria-label="Search gallery images"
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
                    className="h-8.5 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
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
                    className="h-8.5 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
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
                  className="h-8.5 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
                >
                  <option value="all">All Ratios</option>
                  <option value="landscape">Landscape</option>
                  <option value="portrait">Portrait</option>
                  <option value="square">Square</option>
                </select>

                <button
                  type="button"
                  onClick={() => setFavoritesOnly((f) => !f)}
                  aria-pressed={favoritesOnly}
                  aria-label="Filter starred favorites"
                  className={`h-8.5 px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    favoritesOnly
                      ? 'bg-amber-500/15 border-amber-400/60 text-amber-700 dark:text-amber-300'
                      : 'bg-[#F6F6F4] dark:bg-[#09090B] border-[#E2E2DF] dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-white/20'
                  }`}
                >
                  <Star className={`w-3.5 h-3.5 ${favoritesOnly ? 'fill-amber-400' : ''}`} />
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

                <button
                  type="button"
                  onClick={() => {
                    if (scannedFaceCount >= items.length && !faceScanStatus.isScanning) {
                      setOnlyHumanFaces((prev) => !prev);
                    } else {
                      void handleScanHumanFaces();
                    }
                  }}
                  aria-pressed={onlyHumanFaces}
                  title="Scan images with AI to isolate photos with human faces"
                  className={`h-8.5 px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    onlyHumanFaces
                      ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                      : faceScanStatus.isScanning
                        ? 'bg-blue-600/10 border-blue-500/40 text-blue-700 dark:text-blue-300'
                        : 'bg-[#F6F6F4] dark:bg-[#09090B] border-[#E2E2DF] dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-white/20'
                  }`}
                >
                  {faceScanStatus.isScanning ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
                      <span className="font-mono tabular-nums">
                        {faceScanStatus.scanned}/{faceScanStatus.total}
                      </span>
                    </>
                  ) : (
                    <>
                      <ScanFace
                        className={`w-3.5 h-3.5 ${
                          onlyHumanFaces
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-blue-600 dark:text-blue-400'
                        }`}
                      />
                      <span>
                        {scannedFaceCount > 0 ? `Person (${humanFaceCount})` : 'AI Person'}
                      </span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  aria-expanded={showVisualSearch}
                  data-testid="local-visual-search-toggle"
                  onClick={() => setShowVisualSearch((prev) => !prev)}
                  className={`h-8.5 inline-flex items-center gap-1.5 px-2.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    showVisualSearch || visualMatches !== null
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'bg-[#F6F6F4] dark:bg-[#09090B] border-[#E2E2DF] dark:border-white/[0.08] text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500/60'
                  }`}
                >
                  <ScanSearch className="w-3.5 h-3.5" />
                  <span>Visual Search</span>
                  {visualMatches !== null && (
                    <span className="font-mono tabular-nums text-[10px] px-1 rounded bg-white/20">
                      {visualMatches.length}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  aria-expanded={showSmartFilters}
                  data-testid="local-smart-filters-toggle"
                  onClick={() => setShowSmartFilters((prev) => !prev)}
                  className={`h-8.5 inline-flex items-center gap-1.5 px-2.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    showSmartFilters || activeSmartFilterCount > 0
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'bg-[#F6F6F4] dark:bg-[#09090B] border-[#E2E2DF] dark:border-white/[0.08] text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500/60'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Filters</span>
                  {activeSmartFilterCount > 0 && (
                    <span className="font-mono tabular-nums text-[10px] px-1 rounded bg-white/20">
                      {activeSmartFilterCount}
                    </span>
                  )}
                </button>

                {(activeFiltersApplied || visualMatches !== null) && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    aria-label="Reset all gallery filters"
                    className="h-8.5 px-2.5 rounded-xl text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                )}
              </div>

              {/* Sort, Thumbnail Zoom & Layout Group */}
              <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
                <div className="inline-flex items-center gap-1 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] rounded-xl p-0.5">
                  <select
                    aria-label="Sort gallery by"
                    value={sortField}
                    onChange={(e) => setSortField(e.target.value as GallerySortField)}
                    className="h-7 px-2 bg-transparent text-xs font-medium text-[#111113] dark:text-[#F4F4F6] focus:outline-none cursor-pointer"
                  >
                    <option value="name">Name</option>
                    <option value="date">Date</option>
                    <option value="size">Size</option>
                    <option value="resolution">Resolution</option>
                    <option value="aspect">Aspect</option>
                    <option value="rating">Rating</option>
                    <option value="folder">Folder</option>
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'))
                    }
                    aria-label={`Sort direction: ${sortDirection === 'asc' ? 'Ascending' : 'Descending'}`}
                    title={sortDirection === 'asc' ? 'Ascending' : 'Descending'}
                    className="h-7 px-2 rounded-lg bg-white dark:bg-[#27272F] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    {sortDirection === 'asc' ? (
                      <>
                        <ArrowUpNarrowWide className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        <span>Asc</span>
                      </>
                    ) : (
                      <>
                        <ArrowDownWideNarrow className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        <span>Desc</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Grid Zoom Density Slider (Left = Compact, Right = Large) */}
                {layoutMode !== 'list' && (
                  <div className="inline-flex items-center gap-1.5 h-8.5 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => setGridZoom((z) => Math.min(5, z + 1))}
                      aria-label="Smaller thumbnails"
                      title="Smaller thumbnails (more columns)"
                      className="text-zinc-500 hover:text-[#111113] dark:hover:text-white cursor-pointer"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="range"
                      min={1}
                      max={5}
                      step={1}
                      value={6 - gridZoom}
                      onChange={(e) => setGridZoom(6 - Number(e.target.value))}
                      aria-label="Thumbnail zoom size"
                      className="w-14 accent-blue-600 cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => setGridZoom((z) => Math.max(1, z - 1))}
                      aria-label="Larger thumbnails"
                      title="Larger thumbnails"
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
                    className="h-8.5 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    {gridFitMode === 'cover' ? (
                      <>
                        <Maximize className="w-3.5 h-3.5 text-zinc-500" />
                        <span>Fill</span>
                      </>
                    ) : (
                      <>
                        <Minimize className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        <span>Fit</span>
                      </>
                    )}
                  </button>
                )}

                {/* Layout Mode Segmented Control */}
                <div
                  role="group"
                  aria-label="Gallery layout mode"
                  className="inline-flex items-center p-0.5 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] rounded-xl"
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
                        aria-pressed={active}
                        className={`relative inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                            : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-zinc-200'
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

            {showVisualSearch && (
              <GalleryVisualSearchBar
                query={visualQuery}
                mode={visualMode}
                engine={visualEngine}
                minScore={visualMinScore}
                reference={visualReference}
                availableTags={availableTags.map((t) => t.tag)}
                totalPhotoCount={totalPhotoCount}
                isSearching={isVisualSearching}
                isIndexing={isVisualIndexing}
                error={visualError}
                activeSummary={visualSummary}
                indexStats={visualIndexStats}
                onChangeQuery={setVisualQuery}
                onChangeMode={setVisualMode}
                onChangeEngine={setVisualEngine}
                onChangeMinScore={(next) => {
                  setVisualMinScore(next);
                  if (visualMatches !== null) {
                    void handleExecuteVisualSearch({ minScore: next });
                  }
                }}
                onSetReference={setVisualReference}
                onSubmitSearch={(override) => void handleExecuteVisualSearch(override)}
                onIndexAll={() => void handlePreIndexVisualSearch()}
                onClearIndex={() => void handleClearVisualIndex()}
                onClearSearch={handleClearVisualSearch}
                onClosePanel={() => setShowVisualSearch(false)}
              />
            )}

            {showSmartFilters && (
              <GallerySmartFilterBar
                state={smartFilters}
                availableTags={availableTags}
                onChange={setSmartFilters}
                onReset={() => setSmartFilters(DEFAULT_SMART_FILTER_STATE)}
              />
            )}

            <VirtualAlbumsBar
              albums={albums}
              activeAlbumId={activeAlbumId}
              selectedItemCount={selectedIds.size > 0 ? actionTargets.length : 0}
              onSelectAlbum={setActiveAlbumId}
              onCreateAlbum={handleCreateAlbum}
              onDeleteAlbum={handleDeleteAlbum}
              onAddSelectionToAlbum={handleAddSelectionToAlbum}
            />

            {/* Row 2: Selection & Studio Handoff Dock */}
            <div className="px-3.5 sm:px-4 py-2 bg-[#F6F6F4]/60 dark:bg-white/[0.015] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    if (
                      visibleItems.length > 0 &&
                      visibleItems.every((it) => selectedIds.has(it.id))
                    ) {
                      setSelectedIds(new Set());
                    } else {
                      setSelectedIds(new Set(visibleItems.map((it) => it.id)));
                    }
                  }}
                  className="font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap"
                >
                  {visibleItems.length > 0 &&
                  visibleItems.every((it) => selectedIds.has(it.id))
                    ? 'Deselect All'
                    : `Select Visible (${visibleItems.length})`}
                </button>
                {selectionStats.count > 0 && (
                  <span className="inline-flex items-center gap-1.5 animate-fadeIn">
                    <span
                      data-testid="folder-selection-summary"
                      className="font-mono tabular-nums text-slate-700 dark:text-slate-200 font-medium"
                    >
                      · {selectionStats.count} selected
                      {selectionStats.totalBytes > 0
                        ? ` (${formatBytesCompact(selectionStats.totalBytes)})`
                        : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedIds(new Set())}
                      className="text-rose-600 dark:text-rose-400 hover:underline font-medium cursor-pointer"
                    >
                      Clear
                    </button>
                  </span>
                )}

                {actionTargets.length > 0 && (
                  <div className="inline-flex items-center gap-0.5 sm:pl-2 sm:border-l border-[#E2E2DF] dark:border-white/[0.1]">
                    <button
                      type="button"
                      onClick={handleBatchStarSelected}
                      title="Toggle star on selected or visible images"
                      className="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-300 font-medium cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <Star className="w-3 h-3 text-amber-500" />
                      <span className="hidden sm:inline">Star</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleBatchRotateSelected}
                      title="Rotate selected or visible images 90° clockwise"
                      className="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-300 font-medium cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <RotateCw className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                      <span className="hidden sm:inline">Rotate 90°</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setToolsModalTab('duplicates')}
                      data-testid="local-open-duplicates-btn"
                      title="Find duplicate files in this folder"
                      className="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-300 font-medium cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <Copy className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                      <span className="hidden sm:inline">Duplicates</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setToolsModalTab('rename')}
                      data-testid="local-open-rename-btn"
                      title="Bulk rename selected or visible items"
                      className="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-300 font-medium cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <PenLine className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                      <span className="hidden sm:inline">Rename</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsCompareOpen(true)}
                      disabled={compareTargets.length < 2}
                      data-testid="local-open-compare-btn"
                      title="Compare two images side by side or split wipe"
                      className="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-300 font-medium cursor-pointer whitespace-nowrap disabled:opacity-40"
                    >
                      <Columns2 className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                      <span className="hidden sm:inline">Compare</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsContactSheetOpen(true)}
                      disabled={compareTargets.length === 0}
                      data-testid="local-open-contact-sheet-btn"
                      title="Build and export a contact sheet grid"
                      className="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-300 font-medium cursor-pointer whitespace-nowrap disabled:opacity-40"
                    >
                      <Grid3X3 className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                      <span className="hidden sm:inline">Contact Sheet</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1 min-w-0">
                <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mr-1">
                  Send {selectedIds.size > 0 ? `${actionTargets.length}` : `visible (${actionTargets.length})`} to:
                </span>
                {onStageInTray && (
                  <button
                    type="button"
                    onClick={() => onStageInTray(toScrapedImages(photoActionTargets))}
                    disabled={photoActionTargets.length === 0}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/60 text-[#111113] dark:text-[#F4F4F6] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
                    title="Stage images into cross-studio Working Tray"
                  >
                    <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>+ Tray</span>
                  </button>
                )}

                {onSendToImageEditor && (
                  <button
                    type="button"
                    onClick={() => onSendToImageEditor(toScrapedImages(photoActionTargets))}
                    disabled={photoActionTargets.length === 0}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-[#111113] dark:text-[#F4F4F6] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Edit Photo</span>
                  </button>
                )}

                {onSendToGifMaker && (
                  <button
                    type="button"
                    onClick={() => onSendToGifMaker(toScrapedImages(photoActionTargets))}
                    disabled={photoActionTargets.length === 0}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-[#111113] dark:text-[#F4F4F6] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
                  >
                    <Film className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>GIF89a</span>
                  </button>
                )}

                {onSendToHumanClassifier && (
                  <button
                    type="button"
                    onClick={() => onSendToHumanClassifier(toScrapedImages(photoActionTargets))}
                    disabled={photoActionTargets.length === 0}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-[#111113] dark:text-[#F4F4F6] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
                  >
                    <Users className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Face Sort</span>
                  </button>
                )}

                {onSendToGemmaCaptioner && (
                  <button
                    type="button"
                    onClick={() => onSendToGemmaCaptioner(toScrapedImages(photoActionTargets))}
                    disabled={photoActionTargets.length === 0}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-[#111113] dark:text-[#F4F4F6] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>AI Assistant</span>
                  </button>
                )}

                {onSendToImageGen && (
                  <button
                    type="button"
                    onClick={() => {
                      const mapped = toScrapedImages(photoActionTargets);
                      if (mapped.length > 1) {
                        onSendToImageGen(mapped);
                      } else if (mapped[0]) {
                        onSendToImageGen(mapped[0]);
                      }
                    }}
                    disabled={photoActionTargets.length === 0}
                    title="Send selected or visible photos to AI Edit (single or Batch Queue)"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-[#111113] dark:text-[#F4F4F6] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
                  >
                    <ImagePlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>{photoActionTargets.length > 1 ? 'Batch AI Edit' : 'AI Edit'}</span>
                  </button>
                )}

                {onSendToPixelBlast && (
                  <button
                    type="button"
                    onClick={() => {
                      const mapped = toScrapedImages(photoActionTargets);
                      if (mapped[0]) {
                        onSendToPixelBlast(mapped[0], 'Local Gallery');
                      }
                    }}
                    disabled={photoActionTargets.length === 0}
                    title="Play Pixel Blast with the selected or first visible photo"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-[#111113] dark:text-[#F4F4F6] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
                  >
                    <Gamepad2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Pixel Blast</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void handleExportSelectionZip()}
                  disabled={actionTargets.length === 0 || isExportingZip}
                  title="Download selected or visible images as a clean .ZIP archive preserving subfolder structure"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#111113] dark:bg-white text-white dark:text-[#111113] hover:opacity-90 font-semibold transition-opacity whitespace-nowrap cursor-pointer disabled:opacity-40"
                >
                  {isExportingZip ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>Export .ZIP</span>
                </button>
              </div>
            </div>
          </div>

          {/* Folder Tree Sidebar + Nested Subfolder Cards, Media Gallery & Other Files */}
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
                  ariaLabel="Local folder structure"
                  allLabel={hasNonImageMedia ? 'All Media' : 'All Photos'}
                  onSelectFolder={handleNavigateFolder}
                  onSelectAllFlat={() => handleChangeBrowseMode('flat')}
                  onToggleExpand={handleToggleExpandFolder}
                  onExpandAll={handleExpandAllFolders}
                  onCollapseAll={handleCollapseAllFolders}
                />
              </div>
            )}

            <div className="min-w-0 space-y-5">
              {isReadingFolder && (
                <div className="fv-surface border border-blue-500/25 rounded-xl px-4 py-3 space-y-2" role="status" aria-live="polite">
                  <div className="flex items-center gap-2 text-xs font-medium text-blue-600 dark:text-blue-400">
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    <span>Loading files and folders…</span>
                  </div>
                  <div className="h-1 w-full rounded-full bg-blue-500/15 fv-loading-bar" />
                </div>
              )}

              <GalleryReadyDownloadBanner
                error={downloadError}
                readyDownload={readyDownload}
                testIdPrefix="local"
                onDismissError={() => setDownloadError(null)}
                onDismissReady={dismissReadyDownload}
              />
              {browseMode === 'folders' && visibleChildFolders.length > 0 && (
                <FolderCardGrid
                  testId="local-folder-grid"
                  folders={visibleChildFolders}
                  onOpenFolder={handleNavigateFolder}
                />
              )}

              {visibleItems.length === 0 ? (
                visibleChildFolders.length === 0 && visibleOtherFiles.length === 0 ? (
                  <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-10 text-center space-y-3">
                    <p className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6]">
                      {activeFiltersApplied
                        ? 'No items match the current filter criteria.'
                        : 'This folder has no media files directly inside.'}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {activeFiltersApplied && (
                        <button
                          type="button"
                          onClick={handleResetFilters}
                          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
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
                          Back to Root Folder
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
                        ? `Matching ${hasNonImageMedia ? 'Items' : 'Photos'}`
                        : `${hasNonImageMedia ? 'Items' : 'Photos'} in this Folder`}{' '}
                      <span className="font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                        ({visibleItems.length})
                      </span>
                    </h2>
                  )}

                  <div
                    ref={galleryContainerRef}
                    data-testid="folder-marquee-zone"
                    onMouseDown={handleContainerMouseDown}
                    onClickCapture={handleContainerClickCapture}
                    className={`p-2 -m-2 rounded-2xl ${isDraggingMarquee ? 'select-none' : ''}`}
                  >
              {layoutMode === 'grid' ? (
                /* GRID VIEW */
                <div
                  data-testid="folder-gallery-grid"
                  className={`grid gap-4 ${getGridColumnClasses(gridZoom)}`}
                >
                  {renderedItems.map((item, cardIndex) => (
                    <FolderGalleryCard
                      key={item.id}
                      item={item}
                      cardIndex={cardIndex}
                      variant="grid"
                      gridFitMode={gridFitMode}
                      isSelected={selectedIds.has(item.id)}
                      faceScan={faceScanMap[item.id]}
                      visualMatch={visualMatchById.get(item.id)}
                      onFindSimilar={handleFindSimilarById}
                      onOpenLightbox={setLightboxItemId}
                      onToggleSelect={handleToggleSelect}
                      onToggleStar={handleToggleStar}
                      onRotateItem={handleRotateItem}
                      onDownloadItem={handleCardDownload}
                      isDownloading={downloadingItemId === item.id}
                    />
                  ))}
                </div>
              ) : layoutMode === 'masonry' ? (
                /* MASONRY WATERFALL VIEW */
                <div
                  data-testid="folder-gallery-masonry"
                  className={`gap-4 ${getMasonryColumnClasses(gridZoom)}`}
                >
                  {renderedItems.map((item, cardIndex) => (
                    <FolderGalleryCard
                      key={item.id}
                      item={item}
                      cardIndex={cardIndex}
                      variant="masonry"
                      gridFitMode={gridFitMode}
                      isSelected={selectedIds.has(item.id)}
                      faceScan={faceScanMap[item.id]}
                      visualMatch={visualMatchById.get(item.id)}
                      onFindSimilar={handleFindSimilarById}
                      onOpenLightbox={setLightboxItemId}
                      onToggleSelect={handleToggleSelect}
                      onToggleStar={handleToggleStar}
                      onRotateItem={handleRotateItem}
                      onDownloadItem={handleCardDownload}
                      isDownloading={downloadingItemId === item.id}
                    />
                  ))}
                </div>
              ) : (
                /* LIST DETAILS VIEW (Shared Sortable Table + Row Actions) */
                <GalleryListTable
                  testId="folder-gallery-list"
                  items={renderedItems}
                  selectedIds={selectedIds}
                  sortField={sortField}
                  sortDirection={sortDirection}
                  downloadingItemId={downloadingItemId}
                  showMpColumn
                  onSortColumn={handleListColumnSort}
                  onRowClick={(id, e) => {
                    if (e.ctrlKey || e.metaKey || e.shiftKey) {
                      e.preventDefault();
                      handleToggleSelect(id, e);
                    }
                  }}
                  onToggleSelect={handleToggleSelect}
                  onOpenLightbox={setLightboxItemId}
                  onDownloadItem={handleCardDownload}
                  onRotateItem={handleRotateItem}
                  onToggleStar={handleToggleStar}
                  onSendToImageEditor={
                    onSendToImageEditor
                      ? (it) => onSendToImageEditor(toScrapedImages([it]))
                      : undefined
                  }
                />
              )}
                  </div>
                </div>
              )}

              {visibleOtherFiles.length > 0 && (
                <LocalOtherFilesSection
                  files={visibleOtherFiles}
                  showFolderColumn={
                    browseMode === 'flat' ||
                    includeNestedInFolder ||
                    hasAttributeOrSearchFilter
                  }
                />
              )}

              <MarqueeSelectionBox
                box={dragBox}
                selectedCount={selectedIds.size}
                modifier={activeModifier}
              />

              {/* Progressive batch loader sentinel for large directories */}
              {hasMoreToRender && (
                <div
                  ref={loadMoreSentinelRef}
                  className="flex items-center justify-center gap-3 py-4 text-xs text-zinc-500 dark:text-zinc-400"
                >
                  <span className="font-mono tabular-nums">
                    Showing {renderedCount} of {visibleItems.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((prev) => prev + 120)}
                    className="px-3.5 py-1.5 rounded-lg bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] font-semibold text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500 transition-colors cursor-pointer"
                  >
                    Load More
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibleLimit(visibleItems.length)}
                    className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold transition-colors cursor-pointer"
                  >
                    Show All ({visibleItems.length})
                  </button>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Fullscreen Lightbox Modal with Zoom, Pan, Rotate, Matte, Slideshow & Studio Handoff */}
      <FolderLightboxModal
        item={activeLightboxItem}
        items={visibleItems}
        selectedIds={selectedIds}
        faceScan={activeLightboxItem ? faceScanMap[activeLightboxItem.id] : undefined}
        onClose={() => setLightboxItemId(null)}
        onSelectItem={(next) => setLightboxItemId(next.id)}
        onToggleSelect={(id) => handleToggleSelect(id)}
        onToggleStar={handleToggleStar}
        onSetRating={handleSetRating}
        onSetTags={handleSetTags}
        availableTags={availableTags}
        onRotateItem={handleRotateItem}
        onDownloadItem={handleCardDownload}
        isDownloadingItem={activeLightboxItem ? downloadingItemId === activeLightboxItem.id : false}
        readyDownload={readyDownload}
        onMediaMetadata={handleMediaMetadata}
        onSendToImageEditor={
          onSendToImageEditor ? (it) => onSendToImageEditor(toScrapedImages([it])) : undefined
        }
        onSendToGifMaker={
          onSendToGifMaker ? (it) => onSendToGifMaker(toScrapedImages([it])) : undefined
        }
        onSendToHumanClassifier={
          onSendToHumanClassifier
            ? (it) => onSendToHumanClassifier(toScrapedImages([it]))
            : undefined
        }
        onSendToGemmaCaptioner={
          onSendToGemmaCaptioner ? (it) => onSendToGemmaCaptioner(toScrapedImages([it])) : undefined
        }
        onSendToImageGen={
          onSendToImageGen ? (it) => onSendToImageGen(toScrapedImages([it])[0]) : undefined
        }
        onSendToPixelBlast={
          onSendToPixelBlast
            ? (it) => onSendToPixelBlast(toScrapedImages([it])[0], 'Local Gallery')
            : undefined
        }
        onStageInTray={
          onStageInTray ? (it) => onStageInTray(toScrapedImages([it])) : undefined
        }
        onFindSimilar={(it) => handleFindSimilarById(it.id)}
      />

      {toolsModalTab !== null && (
        <GalleryToolsModal
          isOpen={true}
          initialTab={toolsModalTab}
          allItems={items}
          targetItems={actionTargets.length > 0 ? actionTargets : items}
          selectedCount={selectedIds.size}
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
          defaultTitle="Local Gallery Contact Sheet"
          onClose={() => setIsContactSheetOpen(false)}
          onNotify={onNotify}
        />
      )}
    </section>
  );
};
