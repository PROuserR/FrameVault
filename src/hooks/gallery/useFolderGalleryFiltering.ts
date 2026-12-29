'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  FolderGalleryItem,
  GalleryLayoutMode,
  GalleryMediaKindFilter,
  GalleryOrientationFilter,
  GallerySortDirection,
  GallerySortField,
  computeProgressiveRenderCount,
  extractAvailableFormats,
  filterFolderGalleryItems,
  hasActiveGalleryFilters,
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
  filterChildFoldersByQuery,
  filterItemsForFolderView,
  findFolderNode,
  getAncestorFolderPaths,
  indexItemsByFolder,
  normalizeFolderNodePath,
  type FolderBrowseMode,
  type LocalOtherFileRecord,
} from '@/utils/gallery/folderTreeLogic';
import { buildGalleryMetaKey, extractAvailableTags } from '@/utils/gallery/galleryMetadataStore';
import {
  DEFAULT_SMART_FILTER_STATE,
  countActiveSmartFilters,
  type SmartGalleryFilterState,
} from '@/utils/gallery/galleryToolsLogic';
import type { FaceScanResult } from '@/utils/scraper/scraperLogic';
import type { VisualSearchMatch } from '@/utils/gallery/visualSearchLogic';
import type { LocalGalleryViewStateSnapshot } from '@/utils/core/workspacePersistenceLogic';

export interface UseFolderGalleryFilteringParams {
  items: FolderGalleryItem[];
  otherFiles: LocalOtherFileRecord[];
  folderName: string;
  selectedIds: Set<string>;
  setSelectedIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  browseMode: FolderBrowseMode;
  setBrowseMode: React.Dispatch<React.SetStateAction<FolderBrowseMode>>;
  includeNestedInFolder: boolean;
  setIncludeNestedInFolder: React.Dispatch<React.SetStateAction<boolean>>;
  activeAlbumId: string | null;
  activeAlbumKeySet: Set<string> | null;
  onlyHumanFaces: boolean;
  faceScanMap: Record<string, FaceScanResult>;
  visualMatches: VisualSearchMatch[] | null;
}

export function useFolderGalleryFiltering({
  items,
  otherFiles,
  folderName,
  selectedIds,
  setSelectedIds,
  browseMode,
  setBrowseMode,
  includeNestedInFolder,
  setIncludeNestedInFolder,
  activeAlbumId,
  activeAlbumKeySet,
  onlyHumanFaces,
  faceScanMap,
  visualMatches,
}: UseFolderGalleryFilteringParams) {
  const [currentFolderPath, setCurrentFolderPath] = useState<string>('');
  const [showFolderSidebar, setShowFolderSidebar] = useState<boolean>(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 1024
  );
  const [expandedFolderPaths, setExpandedFolderPaths] = useState<Set<string>>(
    () => new Set([''])
  );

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
  const [visibleLimit, setVisibleLimit] = useState<number>(60);

  const deferredSearchQuery = useDeferredValue(searchQuery);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const expandedFolderPathsRef = useRef<Set<string>>(expandedFolderPaths);
  expandedFolderPathsRef.current = expandedFolderPaths;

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

  const handleNavigateFolder = useCallback(
    (targetPath: string) => {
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
    },
    [setSelectedIds]
  );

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

  const handleChangeBrowseMode = useCallback(
    (nextMode: FolderBrowseMode) => {
      setBrowseMode(nextMode);
      setSelectedIds(new Set());
      setVisibleLimit(60);
    },
    [setSelectedIds]
  );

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
    [
      otherFiles,
      currentFolderPath,
      browseMode,
      includeNestedInFolder,
      hasAttributeOrSearchFilter,
      deferredSearchQuery,
    ]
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
    return visualMatches
      ? (() => {
          const matchRank = new Map<string, number>();
          visualMatches.forEach((m, idx) => matchRank.set(m.id, idx));
          return filtered
            .filter((it) => matchRank.has(it.id))
            .sort((a, b) => (matchRank.get(a.id) ?? 9999) - (matchRank.get(b.id) ?? 9999));
        })()
      : sortFolderGalleryItems(filtered, sortField, sortDirection);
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

  const orderedVisibleIds = useMemo(() => visibleItems.map((it) => it.id), [visibleItems]);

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

  const handleListColumnSort = useCallback(
    (clickedField: GallerySortField) => {
      const next = toggleListSortColumn(sortField, sortDirection, clickedField);
      setSortField(next.field);
      setSortDirection(next.direction);
    },
    [sortField, sortDirection]
  );

  const resetIngestViewState = useCallback((resetAllFilters = false) => {
    setSubfolderFilter('all');
    setCurrentFolderPath('');
    setBrowseMode('folders');
    setIncludeNestedInFolder(false);
    setFormatFilter('all');
    setMediaKindFilter('all');
    setVisibleLimit(60);
    if (resetAllFilters) {
      setSearchQuery('');
      setOrientationFilter('all');
      setFavoritesOnly(false);
      setRatingFilter(0);
      setTagFilter('all');
      setSmartFilters({ ...DEFAULT_SMART_FILTER_STATE, tagFilters: [] });
      setShowSmartFilters(false);
      setExpandedFolderPaths(new Set(['']));
    }
  }, [setBrowseMode, setIncludeNestedInFolder]);

  const resetFilterCriteriaOnly = useCallback(() => {
    setSearchQuery('');
    setSubfolderFilter('all');
    setFormatFilter('all');
    setMediaKindFilter('all');
    setOrientationFilter('all');
    setFavoritesOnly(false);
    setRatingFilter(0);
    setTagFilter('all');
    setSmartFilters({ ...DEFAULT_SMART_FILTER_STATE, tagFilters: [] });
  }, []);

  const applyRestoredSnapshotView = useCallback((savedSession: LocalGalleryViewStateSnapshot) => {
    setBrowseMode(savedSession.browseMode);
    setCurrentFolderPath(savedSession.currentFolderPath);
    setIncludeNestedInFolder(savedSession.includeNestedInFolder);
    if (typeof window === 'undefined' || window.innerWidth >= 1024) {
      setShowFolderSidebar(savedSession.showFolderSidebar);
    }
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
    setSmartFilters(savedSession.smartFilters);
    setShowSmartFilters(savedSession.showSmartFilters);
    setVisibleLimit(savedSession.visibleLimit || 60);
  }, [setBrowseMode, setIncludeNestedInFolder]);

  return {
    browseMode,
    setBrowseMode,
    currentFolderPath,
    includeNestedInFolder,
    setIncludeNestedInFolder,
    showFolderSidebar,
    setShowFolderSidebar,
    expandedFolderPaths,
    setExpandedFolderPaths,
    expandedFolderPathsRef,
    layoutMode,
    setLayoutMode,
    gridZoom,
    setGridZoom,
    gridFitMode,
    setGridFitMode,
    sortField,
    setSortField,
    sortDirection,
    setSortDirection,
    searchQuery,
    setSearchQuery,
    subfolderFilter,
    formatFilter,
    setFormatFilter,
    mediaKindFilter,
    setMediaKindFilter,
    orientationFilter,
    setOrientationFilter,
    favoritesOnly,
    setFavoritesOnly,
    ratingFilter,
    setRatingFilter,
    tagFilter,
    setTagFilter,
    smartFilters,
    setSmartFilters,
    showSmartFilters,
    setShowSmartFilters,
    visibleLimit,
    setVisibleLimit,
    loadMoreSentinelRef,
    folderTree,
    totalFolderCount,
    currentFolderNode,
    mediaCounts,
    hasNonImageMedia,
    availableFormats,
    availableTags,
    starredCount,
    cachedThumbsCount,
    totalBytes,
    activeSmartFilterCount,
    hasAttributeOrSearchFilter,
    visibleChildFolders,
    visibleOtherFiles,
    visibleItems,
    orderedVisibleIds,
    renderedCount,
    renderedItems,
    hasMoreToRender,
    activeFiltersApplied,
    selectionStats,
    handleNavigateFolder,
    handleToggleExpandFolder,
    handleExpandAllFolders,
    handleCollapseAllFolders,
    handleChangeBrowseMode,
    handleListColumnSort,
    resetIngestViewState,
    resetFilterCriteriaOnly,
    applyRestoredSnapshotView,
  };
}
