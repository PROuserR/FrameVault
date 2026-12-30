'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FolderGalleryItem,
  GalleryLayoutMode,
  GalleryMediaKindFilter,
  GalleryOrientationFilter,
  GallerySortDirection,
  GallerySortField,
  buildFolderFileSignature,
  extractMediaFormat,
  extractSubfolderPath,
  getGalleryMediaKind,
  getMediaMimeTypeByFilename,
  isSupportedGalleryMediaFile,
} from '@/utils/gallery/folderGalleryLogic';
import {
  buildFolderTree,
  buildLocalFolderSeeds,
  extractLocalFileExtension,
  getDefaultExpandedFolderPaths,
  normalizeFolderNodePath,
  type FolderBrowseMode,
  type LocalOtherFileRecord,
} from '@/utils/gallery/folderTreeLogic';
import {
  clearLocalFolderBlobs,
  extractDimensionsAndThumbnail,
  getCachedThumbnailMeta,
  registerLocalFolderBlob,
} from '@/utils/gallery/folderThumbnailCache';
import {
  hydrateGalleryMetadataFromSqlite,
  hydrateItemsWithMetadata,
} from '@/utils/gallery/galleryMetadataStore';
import {
  SQLITE_KV_KEYS,
  mergeLocalGallerySessionWithView,
  sanitizeLocalGallerySessionSnapshot,
  sanitizeLocalGalleryViewStateSnapshot,
  type LocalGalleryViewStateSnapshot,
} from '@/utils/core/workspacePersistenceLogic';
import {
  GALLERY_CACHE_CLEARED_EVENT,
  clearGalleryFolderFilesFromSqlite,
  deleteWorkspaceSettingsFromSqlite,
  fetchWorkspaceStateFromSqlite,
  getCachedSqliteSetting,
  saveWorkspaceSettingToSqlite,
} from '@/utils/core/workspaceSqliteClient';
import {
  SAMPLE_FOLDER_BLUEPRINT,
  collectDroppedEntryFiles,
  type DropFileWithPath,
} from '@/utils/gallery/folderGalleryHelpers';
import {
  canUseDirectoryPicker,
  clearLocalFolderHandle,
  isAbortError,
  loadLocalFolderHandle,
  queryHandleReadPermission,
  readDirectoryHandleEntries,
  requestHandleReadPermission,
  resolveReloadRecoveryPlan,
  saveLocalFolderHandle,
  shouldFallbackFromPickerError,
  type MinimalDirectoryHandle,
} from '@/utils/gallery/localFolderHandleStore';
import type { SmartGalleryFilterState } from '@/utils/gallery/galleryToolsLogic';
import type { FaceScanResult } from '@/utils/scraper/scraperLogic';

export type PendingFolderReconnect =
  | { kind: 'handle'; folderName: string; handle: MinimalDirectoryHandle }
  | { kind: 'repick'; folderName: string };

export interface GallerySessionViewSnapshotFields {
  browseMode: FolderBrowseMode;
  currentFolderPath: string;
  includeNestedInFolder: boolean;
  showFolderSidebar: boolean;
  expandedFolderPaths: Set<string>;
  layoutMode: GalleryLayoutMode;
  gridZoom: number;
  gridFitMode: 'cover' | 'contain';
  sortField: GallerySortField;
  sortDirection: GallerySortDirection;
  searchQuery: string;
  subfolderFilter: string;
  formatFilter: string;
  mediaKindFilter: GalleryMediaKindFilter;
  orientationFilter: GalleryOrientationFilter;
  favoritesOnly: boolean;
  ratingFilter: number;
  tagFilter: string;
  smartFilters: SmartGalleryFilterState;
  showSmartFilters: boolean;
  onlyHumanFaces: boolean;
  activeAlbumId: string | null;
  selectedIds: Set<string>;
  lightboxItemId: string | null;
  visibleLimit: number;
}

export interface UseFolderGallerySessionParams {
  items: FolderGalleryItem[];
  setItems: React.Dispatch<React.SetStateAction<FolderGalleryItem[]>>;
  otherFiles: LocalOtherFileRecord[];
  setOtherFiles: React.Dispatch<React.SetStateAction<LocalOtherFileRecord[]>>;
  folderName: string;
  setFolderName: React.Dispatch<React.SetStateAction<string>>;
  setSelectedIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  setLightboxItemId: React.Dispatch<React.SetStateAction<string | null>>;
  setActiveAlbumId: React.Dispatch<React.SetStateAction<string | null>>;
  setOnlyHumanFaces: React.Dispatch<React.SetStateAction<boolean>>;
  faceScanMap: Record<string, FaceScanResult>;
  setFaceScanMap: React.Dispatch<React.SetStateAction<Record<string, FaceScanResult>>>;
  viewFields: GallerySessionViewSnapshotFields;
  expandedFolderPathsRef: React.MutableRefObject<Set<string>>;
  setExpandedFolderPaths: React.Dispatch<React.SetStateAction<Set<string>>>;
  applyRestoredSnapshotView: (snapshot: LocalGalleryViewStateSnapshot) => void;
  resetIngestViewState: (resetAllFilters?: boolean) => void;
  abortFaceScanAndReset: () => void;
  onNotify?: (msg: string) => void;
}

const SAMPLE_FOLDER_NAME = 'Curated_Atelier';
const MAX_INLINE_THUMB_HYDRATION = 250;

export function useFolderGallerySession({
  items,
  setItems,
  otherFiles,
  setOtherFiles,
  folderName,
  setFolderName,
  setSelectedIds,
  setLightboxItemId,
  setActiveAlbumId,
  setOnlyHumanFaces,
  faceScanMap,
  setFaceScanMap,
  viewFields,
  expandedFolderPathsRef,
  setExpandedFolderPaths,
  applyRestoredSnapshotView,
  resetIngestViewState,
  abortFaceScanAndReset,
  onNotify,
}: UseFolderGallerySessionParams) {
  const [isReadingFolder, setIsReadingFolder] = useState<boolean>(false);
  const [isDragActive, setIsDragActive] = useState<boolean>(false);
  const [pendingReconnect, setPendingReconnect] = useState<PendingFolderReconnect | null>(null);
  const [hasActiveHandle, setHasActiveHandle] = useState<boolean>(false);

  const objectUrlsRef = useRef<string[]>([]);
  const activeHandleRef = useRef<MinimalDirectoryHandle | null>(null);
  const ingestGenerationRef = useRef<number>(0);
  const hydrationAbortRef = useRef<AbortController | null>(null);
  const itemsRef = useRef<FolderGalleryItem[]>(items);
  itemsRef.current = items;
  const otherFilesRef = useRef<LocalOtherFileRecord[]>(otherFiles);
  otherFilesRef.current = otherFiles;
  const folderNameRef = useRef<string>(folderName);
  folderNameRef.current = folderName;
  const faceScanMapRef = useRef<Record<string, FaceScanResult>>(faceScanMap);
  faceScanMapRef.current = faceScanMap;
  const hasHydratedSessionRef = useRef<boolean>(false);
  const skipNextViewSaveRef = useRef<boolean>(false);
  const isSampleFolderRef = useRef<boolean>(false);

  const revokeStoredObjectUrls = useCallback(() => {
    hydrationAbortRef.current?.abort();
    hydrationAbortRef.current = null;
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

  const buildCurrentViewSnapshot = useCallback(
    (overrides?: { folderName?: string; expandedFolderPaths?: string[] }) =>
      sanitizeLocalGalleryViewStateSnapshot({
        folderName: overrides?.folderName ?? folderNameRef.current,
        browseMode: viewFields.browseMode,
        currentFolderPath: viewFields.currentFolderPath,
        includeNestedInFolder: viewFields.includeNestedInFolder,
        showFolderSidebar: viewFields.showFolderSidebar,
        expandedFolderPaths:
          overrides?.expandedFolderPaths ?? Array.from(viewFields.expandedFolderPaths),
        layoutMode: viewFields.layoutMode,
        gridZoom: viewFields.gridZoom,
        gridFitMode: viewFields.gridFitMode,
        sortField: viewFields.sortField,
        sortDirection: viewFields.sortDirection,
        searchQuery: viewFields.searchQuery,
        subfolderFilter: viewFields.subfolderFilter,
        formatFilter: viewFields.formatFilter,
        mediaKindFilter: viewFields.mediaKindFilter,
        orientationFilter: viewFields.orientationFilter,
        favoritesOnly: viewFields.favoritesOnly,
        ratingFilter: viewFields.ratingFilter,
        tagFilter: viewFields.tagFilter,
        smartFilters: viewFields.smartFilters,
        showSmartFilters: viewFields.showSmartFilters,
        onlyHumanFaces: viewFields.onlyHumanFaces,
        activeAlbumId: viewFields.activeAlbumId,
        selectedIds: Array.from(viewFields.selectedIds),
        lightboxItemId: viewFields.lightboxItemId,
        visibleLimit: viewFields.visibleLimit,
        savedAt: Date.now(),
      }),
    [viewFields]
  );

  useEffect(() => {
    return () => {
      ingestGenerationRef.current += 1;
      hydrationAbortRef.current?.abort();
      hydrationAbortRef.current = null;
      revokeStoredObjectUrls();
    };
  }, [revokeStoredObjectUrls]);

  // Light non-blocking dimension decoding for small/medium folders only;
  // large folders decode compact <=480px thumbnails lazily per visible card.
  const runThumbnailHydration = useCallback(
    async (targets: Array<{ item: FolderGalleryItem; file?: Blob }>, genId: number) => {
      hydrationAbortRef.current?.abort();
      const controller = new AbortController();
      hydrationAbortRef.current = controller;

      try {
        const capped = targets.slice(0, MAX_INLINE_THUMB_HYDRATION);
        const batchSize = 6;
        for (let i = 0; i < capped.length; i += batchSize) {
          if (controller.signal.aborted || ingestGenerationRef.current !== genId) return;
          const slice = capped.slice(i, i + batchSize);
          const resolved = await Promise.all(
            slice.map(async ({ item, file }) => {
              const signature = item.fileSignature || item.relativePath || item.id;
              const meta = await extractDimensionsAndThumbnail({
                file,
                previewUrl: item.previewUrl,
                filename: item.filename,
                signature,
                signal: controller.signal,
              });
              return { id: item.id, meta };
            })
          );
          if (controller.signal.aborted || ingestGenerationRef.current !== genId) return;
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
      } finally {
        if (hydrationAbortRef.current === controller) {
          hydrationAbortRef.current = null;
        }
      }
    },
    [setItems]
  );

  const ingestFileList = useCallback(
    async (
      fileEntries: DropFileWithPath[],
      labelHint?: string,
      options?: {
        preserveView?: LocalGalleryViewStateSnapshot | null;
        isFromHandle?: boolean;
        silent?: boolean;
      }
    ) => {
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
        setIsReadingFolder(false);
        onNotify?.('No files found in that folder.');
        return;
      }

      const genId = ++ingestGenerationRef.current;
      isSampleFolderRef.current = false;
      setPendingReconnect(null);
      abortFaceScanAndReset();
      setIsReadingFolder(true);
      revokeStoredObjectUrls();

      const preserveView = options?.preserveView || null;
      if (!preserveView) {
        setSelectedIds(new Set());
        setLightboxItemId(null);
        setActiveAlbumId(null);
        resetIngestViewState(false);
      }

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
          id: `fg_${signature.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100)}_${idx}`,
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
        if (mediaKind === 'image' && (!cachedMeta || cachedMeta.width <= 0 || cachedMeta.height <= 0)) {
          pendingDecode.push({ item, file });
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

      const defaultExpanded = getDefaultExpandedFolderPaths(nextTree, 2);
      const shouldRestoreView = Boolean(
        preserveView && (!preserveView.folderName || preserveView.folderName === resolvedLabel)
      );

      if (shouldRestoreView && preserveView) {
        const validIds = new Set(hydratedItems.map((it) => it.id));
        skipNextViewSaveRef.current = true;
        setActiveAlbumId(preserveView.activeAlbumId);
        setOnlyHumanFaces(preserveView.onlyHumanFaces);
        setSelectedIds(new Set(preserveView.selectedIds.filter((id) => validIds.has(id))));
        setLightboxItemId(
          preserveView.lightboxItemId && validIds.has(preserveView.lightboxItemId)
            ? preserveView.lightboxItemId
            : null
        );
        applyRestoredSnapshotView(preserveView);
        if (preserveView.expandedFolderPaths.length > 0) {
          setExpandedFolderPaths(new Set(preserveView.expandedFolderPaths));
        } else {
          setExpandedFolderPaths(defaultExpanded);
        }
      } else {
        setExpandedFolderPaths(defaultExpanded);
      }

      setFolderName(resolvedLabel);
      setItems(hydratedItems);
      setOtherFiles(initialOtherFiles);
      setIsReadingFolder(false);

      // Persist ONLY lightweight view state (folder name, layout, sort, zoom, subfolder) — never image bytes.
      const viewSnap = buildCurrentViewSnapshot({
        folderName: resolvedLabel,
        expandedFolderPaths: Array.from(
          shouldRestoreView && preserveView && preserveView.expandedFolderPaths.length > 0
            ? preserveView.expandedFolderPaths
            : defaultExpanded
        ),
      });
      if (viewSnap) {
        saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.localGalleryViewState, viewSnap, 0);
      }

      if (!options?.silent) {
        onNotify?.(
          `Loaded ${initialItems.length} media item${initialItems.length === 1 ? '' : 's'}${
            initialOtherFiles.length > 0
              ? ` and ${initialOtherFiles.length} other file${initialOtherFiles.length === 1 ? '' : 's'}`
              : ''
          } from "${resolvedLabel}"${
            cacheHits > 0 ? ` (${cacheHits} instant dimensions)` : ''
          }.`
        );
      }

      // Skip background thumbnail re-encoding for large folders so everything renders directly from disk.
      if (pendingDecode.length > 0 && initialItems.length <= MAX_INLINE_THUMB_HYDRATION) {
        void runThumbnailHydration(pendingDecode, genId);
      }
    },
    [
      abortFaceScanAndReset,
      applyRestoredSnapshotView,
      buildCurrentViewSnapshot,
      onNotify,
      resetIngestViewState,
      revokeStoredObjectUrls,
      runThumbnailHydration,
      setActiveAlbumId,
      setExpandedFolderPaths,
      setFolderName,
      setItems,
      setLightboxItemId,
      setOnlyHumanFaces,
      setOtherFiles,
      setSelectedIds,
    ]
  );

  const loadFromDirectoryHandle = useCallback(
    async (
      handle: MinimalDirectoryHandle,
      options?: {
        preserveView?: LocalGalleryViewStateSnapshot | null;
        persistHandle?: boolean;
        silent?: boolean;
      }
    ) => {
      const loadGen = ++ingestGenerationRef.current;
      setIsReadingFolder(true);
      setPendingReconnect(null);
      try {
        if (options?.persistHandle !== false) {
          await saveLocalFolderHandle(handle);
        }
        activeHandleRef.current = handle;
        setHasActiveHandle(true);
        // Clear any stale legacy sample session entry when switching to a real folder
        if (isSampleFolderRef.current) {
          isSampleFolderRef.current = false;
        }
        deleteWorkspaceSettingsFromSqlite([SQLITE_KV_KEYS.localGallerySession]);

        const entries = await readDirectoryHandleEntries(handle, {
          shouldAbort: () => ingestGenerationRef.current !== loadGen,
        });
        if (ingestGenerationRef.current !== loadGen) return;
        await ingestFileList(entries, handle.name || 'Local Folder', {
          preserveView: options?.preserveView,
          isFromHandle: true,
          silent: options?.silent,
        });
      } catch (err) {
        if (ingestGenerationRef.current === loadGen) {
          setIsReadingFolder(false);
          onNotify?.(
            err instanceof Error
              ? `Could not read "${handle.name}": ${err.message}`
              : `Could not read "${handle.name}" from disk.`
          );
        }
      }
    },
    [ingestFileList, onNotify]
  );

  // On mount / refresh: reload straight from the saved filesystem handle (zero SQLite image caching).
  useEffect(() => {
    let cancelled = false;
    const genId = ingestGenerationRef.current;

    const hydrate = async () => {
      try {
        const [workspaceState, , savedHandle] = await Promise.all([
          fetchWorkspaceStateFromSqlite(),
          hydrateGalleryMetadataFromSqlite('local'),
          loadLocalFolderHandle(),
        ]);
        if (cancelled || ingestGenerationRef.current !== genId) return;

        // Do not clobber if the user already opened a folder while hydration was in flight.
        if (
          itemsRef.current.length > 0 ||
          otherFilesRef.current.length > 0 ||
          folderNameRef.current.trim().length > 0
        ) {
          hasHydratedSessionRef.current = true;
          return;
        }

        const cachedViewSetting =
          workspaceState?.settings?.[SQLITE_KV_KEYS.localGalleryViewState] ??
          getCachedSqliteSetting(SQLITE_KV_KEYS.localGalleryViewState);
        const cachedSessionSetting =
          workspaceState?.settings?.[SQLITE_KV_KEYS.localGallerySession] ??
          getCachedSqliteSetting(SQLITE_KV_KEYS.localGallerySession);

        const savedView = sanitizeLocalGalleryViewStateSnapshot(cachedViewSetting);
        const savedSession = sanitizeLocalGallerySessionSnapshot(cachedSessionSetting);
        const isSampleFolder = Boolean(
          savedSession &&
            savedSession.folderName === SAMPLE_FOLDER_NAME &&
            savedSession.items.length > 0
        );

        if (isSampleFolder && savedSession) {
          const merged = mergeLocalGallerySessionWithView(savedSession, savedView);
          const hydratedItems = hydrateItemsWithMetadata(merged.items, 'local');
          const validIds = new Set(hydratedItems.map((it) => it.id));
          isSampleFolderRef.current = true;
          skipNextViewSaveRef.current = true;
          hasHydratedSessionRef.current = true;
          setFolderName(merged.folderName);
          setItems(hydratedItems);
          setOtherFiles(merged.otherFiles);
          setFaceScanMap(merged.faceScanMap);
          setActiveAlbumId(merged.activeAlbumId);
          setOnlyHumanFaces(merged.onlyHumanFaces);
          setSelectedIds(new Set(merged.selectedIds.filter((id) => validIds.has(id))));
          setLightboxItemId(
            merged.lightboxItemId && validIds.has(merged.lightboxItemId)
              ? merged.lightboxItemId
              : null
          );
          applyRestoredSnapshotView(merged);
          return;
        }

        const permissionState = savedHandle
          ? await queryHandleReadPermission(savedHandle)
          : undefined;
        if (cancelled || ingestGenerationRef.current !== genId) return;

        const plan = resolveReloadRecoveryPlan({
          hasSavedHandle: Boolean(savedHandle),
          handleName: savedHandle?.name,
          permissionState,
          savedViewFolderName: savedView?.folderName,
          isSampleFolder: false,
        });

        hasHydratedSessionRef.current = true;

        if (plan.kind === 'auto-read' && savedHandle) {
          await loadFromDirectoryHandle(savedHandle, {
            preserveView: savedView,
            persistHandle: false,
            silent: false,
          });
          return;
        }

        if (savedView) {
          skipNextViewSaveRef.current = true;
          applyRestoredSnapshotView(savedView);
          setActiveAlbumId(savedView.activeAlbumId);
          setOnlyHumanFaces(savedView.onlyHumanFaces);
        }

        if (plan.kind === 'prompt-handle' && savedHandle) {
          activeHandleRef.current = savedHandle;
          setHasActiveHandle(true);
          setPendingReconnect({
            kind: 'handle',
            folderName: plan.folderName,
            handle: savedHandle,
          });
        } else if (plan.kind === 'repick') {
          setPendingReconnect({
            kind: 'repick',
            folderName: plan.folderName,
          });
        }
      } catch {
        if (!cancelled) {
          hasHydratedSessionRef.current = true;
        }
      }
    };

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [
    applyRestoredSnapshotView,
    loadFromDirectoryHandle,
    setActiveAlbumId,
    setFaceScanMap,
    setFolderName,
    setItems,
    setLightboxItemId,
    setOnlyHumanFaces,
    setOtherFiles,
    setSelectedIds,
  ]);

  // Persist lightweight view state only (layout, sort, zoom, subfolder, active filters).
  useEffect(() => {
    if (!hasHydratedSessionRef.current) return;
    if (skipNextViewSaveRef.current) {
      skipNextViewSaveRef.current = false;
      return;
    }
    const hasContent =
      folderName.trim().length > 0 || items.length > 0 || otherFiles.length > 0;
    if (!hasContent) return;

    const viewSnap = buildCurrentViewSnapshot();
    if (viewSnap) {
      saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.localGalleryViewState, viewSnap, 90, 350);
    }
  }, [buildCurrentViewSnapshot, folderName, items.length, otherFiles.length, viewFields]);

  // Keep sample exhibition JSON in sync (no real user folders are ever cached in SQLite).
  useEffect(() => {
    if (!hasHydratedSessionRef.current || !isSampleFolderRef.current) return;
    if (items.length === 0) return;
    const viewSnap = buildCurrentViewSnapshot({ folderName: SAMPLE_FOLDER_NAME });
    const sampleSnap = sanitizeLocalGallerySessionSnapshot({
      ...(viewSnap || {}),
      folderName: SAMPLE_FOLDER_NAME,
      backedByGalleryFiles: false,
      items,
      otherFiles,
      faceScanMap,
      savedAt: Date.now(),
    });
    if (sampleSnap) {
      saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.localGallerySession, sampleSnap, 240, 800);
    }
  }, [buildCurrentViewSnapshot, faceScanMap, items, otherFiles]);

  const handlePickFolder = useCallback(
    async (fallbackClick: () => void) => {
      if (!canUseDirectoryPicker()) {
        fallbackClick();
        return;
      }
      try {
        const picker = (window as unknown as {
          showDirectoryPicker: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<MinimalDirectoryHandle>;
        }).showDirectoryPicker;
        const handle = await picker({ mode: 'read' });
        if (!handle) return;
        await loadFromDirectoryHandle(handle, {
          preserveView: null,
          persistHandle: true,
        });
      } catch (err) {
        if (isAbortError(err)) return;
        if (shouldFallbackFromPickerError(err)) {
          fallbackClick();
          return;
        }
        onNotify?.(err instanceof Error ? err.message : 'Unable to open folder.');
      }
    },
    [loadFromDirectoryHandle, onNotify]
  );

  const handleReconnectPendingFolder = useCallback(
    async (fallbackClick: () => void) => {
      if (!pendingReconnect) {
        await handlePickFolder(fallbackClick);
        return;
      }
      if (pendingReconnect.kind === 'repick') {
        await handlePickFolder(fallbackClick);
        return;
      }
      const permission = await requestHandleReadPermission(pendingReconnect.handle);
      if (permission === 'granted') {
        const savedView = sanitizeLocalGalleryViewStateSnapshot(
          getCachedSqliteSetting(SQLITE_KV_KEYS.localGalleryViewState)
        );
        await loadFromDirectoryHandle(pendingReconnect.handle, {
          preserveView: savedView,
          persistHandle: false,
        });
      } else {
        onNotify?.(
          `Browser permission denied for "${pendingReconnect.folderName}". Pick the folder again to reopen it.`
        );
        setPendingReconnect({
          kind: 'repick',
          folderName: pendingReconnect.folderName,
        });
      }
    },
    [handlePickFolder, loadFromDirectoryHandle, onNotify, pendingReconnect]
  );

  const handleDismissPendingReconnect = useCallback(() => {
    setPendingReconnect(null);
    activeHandleRef.current = null;
    setHasActiveHandle(false);
    void clearLocalFolderHandle();
    deleteWorkspaceSettingsFromSqlite([SQLITE_KV_KEYS.localGalleryViewState]);
  }, []);

  const handleReloadActiveFolder = useCallback(async () => {
    const handle = activeHandleRef.current;
    if (!handle) return;
    const permission = await queryHandleReadPermission(handle);
    const effectivePermission =
      permission === 'granted' ? permission : await requestHandleReadPermission(handle);
    if (effectivePermission !== 'granted') {
      onNotify?.(`Permission needed to reload "${handle.name}" from disk.`);
      return;
    }
    const viewSnap = buildCurrentViewSnapshot();
    await loadFromDirectoryHandle(handle, {
      preserveView: viewSnap,
      persistHandle: false,
    });
  }, [buildCurrentViewSnapshot, loadFromDirectoryHandle, onNotify]);

  const handleFolderInputChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const fileList = e.target.files;
      if (!fileList || fileList.length === 0) return;
      activeHandleRef.current = null;
      setHasActiveHandle(false);
      void clearLocalFolderHandle();
      deleteWorkspaceSettingsFromSqlite([SQLITE_KV_KEYS.localGallerySession]);
      const entries: DropFileWithPath[] = Array.from(fileList).map((file) => ({
        file,
        relativePath:
          (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
      }));
      await ingestFileList(entries);
      e.target.value = '';
    },
    [ingestFileList]
  );

  const handleFilesInputChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const fileList = e.target.files;
      if (!fileList || fileList.length === 0) return;
      activeHandleRef.current = null;
      setHasActiveHandle(false);
      void clearLocalFolderHandle();
      deleteWorkspaceSettingsFromSqlite([SQLITE_KV_KEYS.localGallerySession]);
      const entries: DropFileWithPath[] = Array.from(fileList).map((file) => ({
        file,
        relativePath: file.name,
      }));
      await ingestFileList(entries, 'Selected Images');
      e.target.value = '';
    },
    [ingestFileList]
  );

  const handleLoadSampleFolder = useCallback(async () => {
    const genId = ++ingestGenerationRef.current;
    isSampleFolderRef.current = true;
    activeHandleRef.current = null;
    setHasActiveHandle(false);
    setPendingReconnect(null);
    void clearLocalFolderHandle();
    abortFaceScanAndReset();
    revokeStoredObjectUrls();
    setSelectedIds(new Set());
    setLightboxItemId(null);
    setActiveAlbumId(null);
    resetIngestViewState(true);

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
      const rel = `${SAMPLE_FOLDER_NAME}/${nestedFolder}/${bp.filename}`;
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
        relativePath: `${SAMPLE_FOLDER_NAME}/exhibition_notes.txt`,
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
        relativePath: `${SAMPLE_FOLDER_NAME}/2026/lighting_spec.md`,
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
      SAMPLE_FOLDER_NAME,
      buildLocalFolderSeeds(sampleOtherFiles)
    );
    const defaultExpanded = getDefaultExpandedFolderPaths(nextTree, 2);
    setFolderName(SAMPLE_FOLDER_NAME);
    setItems(hydratedSamples);
    setOtherFiles(sampleOtherFiles);
    setExpandedFolderPaths(defaultExpanded);
    onNotify?.(
      `Loaded ${hydratedSamples.length} works and ${sampleOtherFiles.length} companion files across nested folders.`
    );

    const immediateExpandedArr = Array.from(defaultExpanded);
    const immediateViewSnap = sanitizeLocalGalleryViewStateSnapshot({
      folderName: SAMPLE_FOLDER_NAME,
      browseMode: 'folders',
      currentFolderPath: '',
      includeNestedInFolder: false,
      showFolderSidebar: viewFields.showFolderSidebar,
      expandedFolderPaths: immediateExpandedArr,
      layoutMode: 'grid',
      gridZoom: viewFields.gridZoom,
      gridFitMode: viewFields.gridFitMode,
      sortField: 'name',
      sortDirection: 'asc',
      searchQuery: '',
      subfolderFilter: 'all',
      formatFilter: 'all',
      mediaKindFilter: 'all',
      orientationFilter: 'all',
      favoritesOnly: false,
      ratingFilter: 0,
      tagFilter: 'all',
      showSmartFilters: false,
      onlyHumanFaces: false,
      activeAlbumId: null,
      selectedIds: [],
      lightboxItemId: null,
      visibleLimit: 60,
      savedAt: Date.now(),
    });
    const immediateSessionSnap = sanitizeLocalGallerySessionSnapshot({
      ...(immediateViewSnap || {}),
      folderName: SAMPLE_FOLDER_NAME,
      backedByGalleryFiles: false,
      items: hydratedSamples,
      otherFiles: sampleOtherFiles,
      faceScanMap: {},
      savedAt: Date.now(),
    });
    if (immediateViewSnap) {
      saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.localGalleryViewState, immediateViewSnap, 0);
    }
    if (immediateSessionSnap) {
      saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.localGallerySession, immediateSessionSnap, 0);
    }

    const uncached = sampleItems
      .filter((it) => !it.thumbnailUrl)
      .map((item) => ({ item }));
    if (uncached.length > 0 && ingestGenerationRef.current === genId) {
      void runThumbnailHydration(uncached, genId);
    }
  }, [
    abortFaceScanAndReset,
    onNotify,
    resetIngestViewState,
    revokeStoredObjectUrls,
    runThumbnailHydration,
    setActiveAlbumId,
    setExpandedFolderPaths,
    setFolderName,
    setItems,
    setLightboxItemId,
    setOtherFiles,
    setSelectedIds,
    viewFields.gridFitMode,
    viewFields.gridZoom,
    viewFields.showFolderSidebar,
  ]);

  const handleDrop = useCallback(
    async (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragActive(false);

      const dataItems = e.dataTransfer?.items;
      if (dataItems && dataItems.length > 0) {
        // Prefer FileSystemDirectoryHandle when available so refreshing reloads straight from disk.
        if (dataItems.length === 1) {
          const single = dataItems[0] as DataTransferItem & {
            getAsFileSystemHandle?: () => Promise<{ kind?: string; name?: string } | null>;
          };
          if (typeof single.getAsFileSystemHandle === 'function') {
            try {
              const handle = await single.getAsFileSystemHandle();
              if (handle && handle.kind === 'directory') {
                await loadFromDirectoryHandle(handle as MinimalDirectoryHandle, {
                  preserveView: null,
                  persistHandle: true,
                });
                return;
              }
            } catch {
              // Fall through to standard entry scanning
            }
          }
        }

        const collected: DropFileWithPath[] = [];
        let usedEntries = false;
        for (const dtItem of Array.from(dataItems)) {
          const getEntry = (
            dtItem as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null }
          ).webkitGetAsEntry;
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
          activeHandleRef.current = null;
          setHasActiveHandle(false);
          void clearLocalFolderHandle();
          deleteWorkspaceSettingsFromSqlite([SQLITE_KV_KEYS.localGallerySession]);
          await ingestFileList(collected);
          return;
        }
      }

      const files = e.dataTransfer?.files;
      if (files && files.length > 0) {
        activeHandleRef.current = null;
        setHasActiveHandle(false);
        void clearLocalFolderHandle();
        deleteWorkspaceSettingsFromSqlite([SQLITE_KV_KEYS.localGallerySession]);
        await ingestFileList(
          Array.from(files).map((file) => ({
            file,
            relativePath: file.name,
          })),
          'Dropped Images'
        );
      }
    },
    [ingestFileList, loadFromDirectoryHandle]
  );

  const resetGalleryUiState = useCallback(() => {
    ingestGenerationRef.current += 1;
    isSampleFolderRef.current = false;
    activeHandleRef.current = null;
    setHasActiveHandle(false);
    setPendingReconnect(null);
    abortFaceScanAndReset();
    revokeStoredObjectUrls();
    setItems([]);
    setOtherFiles([]);
    setFolderName('');
    setSelectedIds(new Set());
    setLightboxItemId(null);
    setActiveAlbumId(null);
    resetIngestViewState(true);
    void clearLocalFolderHandle();
    deleteWorkspaceSettingsFromSqlite([
      SQLITE_KV_KEYS.localGallerySession,
      SQLITE_KV_KEYS.localGalleryViewState,
    ]);
  }, [
    abortFaceScanAndReset,
    resetIngestViewState,
    revokeStoredObjectUrls,
    setActiveAlbumId,
    setFolderName,
    setItems,
    setLightboxItemId,
    setOtherFiles,
    setSelectedIds,
  ]);

  const handleClearGallery = useCallback(() => {
    resetGalleryUiState();
    void clearGalleryFolderFilesFromSqlite();
  }, [resetGalleryUiState]);

  useEffect(() => {
    const handleExternalClear = () => {
      resetGalleryUiState();
    };
    window.addEventListener(GALLERY_CACHE_CLEARED_EVENT, handleExternalClear);
    return () => {
      window.removeEventListener(GALLERY_CACHE_CLEARED_EVENT, handleExternalClear);
    };
  }, [resetGalleryUiState]);

  return {
    itemsRef,
    isReadingFolder,
    isDragActive,
    setIsDragActive,
    pendingReconnect,
    hasActiveHandle,
    handlePickFolder,
    handleReconnectPendingFolder,
    handleDismissPendingReconnect,
    handleReloadActiveFolder,
    handleFolderInputChange,
    handleFilesInputChange,
    handleLoadSampleFolder,
    handleDrop,
    handleClearGallery,
  };
}
