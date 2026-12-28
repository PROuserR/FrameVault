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
  encodeCompactStorageThumbnail,
  extractDimensionsAndThumbnail,
  getCachedThumbnailMeta,
  registerLocalFolderBlob,
} from '@/utils/gallery/folderThumbnailCache';
import { setCachedImageBlob } from '@/utils/core/clientImageCache';
import {
  hydrateGalleryMetadataFromSqlite,
  hydrateItemsWithMetadata,
} from '@/utils/gallery/galleryMetadataStore';
import {
  SQLITE_KV_KEYS,
  mergeLocalGallerySessionWithView,
  reconstructLocalGalleryFromCachedFiles,
  sanitizeLocalGallerySessionSnapshot,
  sanitizeLocalGalleryViewStateSnapshot,
  type LocalGallerySessionSnapshot,
  type LocalGalleryViewStateSnapshot,
} from '@/utils/core/workspacePersistenceLogic';
import {
  GALLERY_CACHE_CLEARED_EVENT,
  clearGalleryFolderFilesFromSqlite,
  deleteWorkspaceSettingsFromSqlite,
  fetchGalleryFolderFilesListFromSqlite,
  fetchWorkspaceStateFromSqlite,
  getCachedSqliteSetting,
  saveGalleryFolderFilesToSqlite,
  saveGalleryFolderManifestToSqlite,
  saveWorkspaceSettingToSqlite,
  type SqliteGalleryFolderManifestEntry,
} from '@/utils/core/workspaceSqliteClient';
import {
  SAMPLE_FOLDER_BLUEPRINT,
  collectDroppedEntryFiles,
  type DropFileWithPath,
} from '@/utils/gallery/folderGalleryHelpers';
import type { SmartGalleryFilterState } from '@/utils/gallery/galleryToolsLogic';
import type { FaceScanResult } from '@/utils/scraper/scraperLogic';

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

  const objectUrlsRef = useRef<string[]>([]);
  const ingestGenerationRef = useRef<number>(0);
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
  const skipNextSessionSaveRef = useRef<boolean>(false);
  const isBackedByGalleryFilesRef = useRef<boolean>(false);
  const isPersistingRef = useRef<boolean>(false);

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

  const buildCurrentSessionSnapshot = useCallback(
    (overrides?: {
      folderName?: string;
      items?: FolderGalleryItem[];
      otherFiles?: LocalOtherFileRecord[];
      expandedFolderPaths?: string[];
      faceScanMap?: Record<string, FaceScanResult>;
      backedByGalleryFiles?: boolean;
      expectedItemCount?: number;
    }) =>
      sanitizeLocalGallerySessionSnapshot({
        folderName: overrides?.folderName ?? folderNameRef.current,
        items: overrides?.items ?? itemsRef.current,
        otherFiles: overrides?.otherFiles ?? otherFilesRef.current,
        ...(typeof overrides?.backedByGalleryFiles === 'boolean'
          ? { backedByGalleryFiles: overrides.backedByGalleryFiles }
          : {}),
        ...(typeof overrides?.expectedItemCount === 'number'
          ? { expectedItemCount: overrides.expectedItemCount }
          : {}),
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
        faceScanMap: overrides?.faceScanMap ?? faceScanMapRef.current,
        savedAt: Date.now(),
      }),
    [viewFields]
  );

  useEffect(() => {
    return () => {
      ingestGenerationRef.current += 1;
      revokeStoredObjectUrls();
    };
  }, [revokeStoredObjectUrls]);

  const runThumbnailHydration = useCallback(
    async (targets: Array<{ item: FolderGalleryItem; file?: Blob }>, genId: number) => {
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
    [setItems]
  );

  // Hydrate persisted Local Folder session + view state (with gallery_folder_files reconstruction fallback)
  useEffect(() => {
    let cancelled = false;
    const genId = ingestGenerationRef.current;

    const hydrate = async () => {
      try {
        const [workspaceState, , filesRes] = await Promise.all([
          fetchWorkspaceStateFromSqlite(),
          hydrateGalleryMetadataFromSqlite('local'),
          fetchGalleryFolderFilesListFromSqlite(),
        ]);
        if (cancelled || ingestGenerationRef.current !== genId) return;

        // Do not clobber if the user already loaded a folder while hydration was in flight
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

        const hasFilesInDb = Boolean(filesRes && filesRes.files.length > 0);
        const savedTotalCount = savedSession
          ? savedSession.items.length + savedSession.otherFiles.length
          : 0;
        const folderNameMismatch = Boolean(
          hasFilesInDb &&
            savedSession &&
            filesRes?.folderName &&
            savedSession.folderName &&
            filesRes.folderName !== savedSession.folderName
        );
        const shouldReconstructFromFiles = Boolean(
          hasFilesInDb &&
            (!savedSession ||
              savedSession.backedByGalleryFiles ||
              savedSession.items.length === 0 ||
              folderNameMismatch ||
              filesRes!.files.length > savedTotalCount)
        );

        let effectiveSession: LocalGallerySessionSnapshot | null = null;
        let reconstructedFromFiles = false;

        if (shouldReconstructFromFiles && filesRes) {
          const reconstructed = reconstructLocalGalleryFromCachedFiles(filesRes.files, savedView);
          if (reconstructed) {
            // Preserve any previously saved face scan results whose IDs match reconstructed items
            const validRecIds = new Set(reconstructed.items.map((it) => it.id));
            const preservedFaceScans: Record<string, FaceScanResult> = {};
            if (savedSession?.faceScanMap) {
              for (const [k, v] of Object.entries(savedSession.faceScanMap)) {
                if (validRecIds.has(k)) preservedFaceScans[k] = v;
              }
            }
            const merged = savedSession
              ? mergeLocalGallerySessionWithView(
                  {
                    ...reconstructed,
                    faceScanMap: preservedFaceScans,
                    selectedIds:
                      savedView?.selectedIds && savedView.selectedIds.length > 0
                        ? savedView.selectedIds.filter((id) => validRecIds.has(id))
                        : savedSession.selectedIds.filter((id) => validRecIds.has(id)),
                    lightboxItemId:
                      savedView?.lightboxItemId && validRecIds.has(savedView.lightboxItemId)
                        ? savedView.lightboxItemId
                        : savedSession.lightboxItemId &&
                            validRecIds.has(savedSession.lightboxItemId)
                          ? savedSession.lightboxItemId
                          : null,
                  },
                  savedView
                )
              : reconstructed;
            effectiveSession = merged;
            reconstructedFromFiles = true;
          }
        }

        if (
          !effectiveSession &&
          savedSession &&
          (savedSession.items.length > 0 ||
            savedSession.otherFiles.length > 0 ||
            savedSession.folderName.length > 0)
        ) {
          effectiveSession = mergeLocalGallerySessionWithView(savedSession, savedView);
        }

        if (!effectiveSession) {
          if (savedView) {
            skipNextViewSaveRef.current = true;
            applyRestoredSnapshotView(savedView);
            setActiveAlbumId(savedView.activeAlbumId);
            setOnlyHumanFaces(savedView.onlyHumanFaces);
          }
          hasHydratedSessionRef.current = true;
          return;
        }

        const isBacked = Boolean(reconstructedFromFiles || effectiveSession.backedByGalleryFiles);
        isBackedByGalleryFilesRef.current = isBacked;

        const hydratedItems = hydrateItemsWithMetadata(effectiveSession.items, 'local');
        const validIds = new Set(hydratedItems.map((it) => it.id));
        const restoredSelected = new Set(
          effectiveSession.selectedIds.filter((id) => validIds.has(id))
        );
        const restoredLightboxId =
          effectiveSession.lightboxItemId && validIds.has(effectiveSession.lightboxItemId)
            ? effectiveSession.lightboxItemId
            : null;

        skipNextViewSaveRef.current = true;
        skipNextSessionSaveRef.current = !reconstructedFromFiles || Boolean(savedSession?.backedByGalleryFiles);
        hasHydratedSessionRef.current = true;

        setFolderName(effectiveSession.folderName);
        setItems(hydratedItems);
        setOtherFiles(effectiveSession.otherFiles);
        setFaceScanMap(effectiveSession.faceScanMap);
        setActiveAlbumId(effectiveSession.activeAlbumId);
        setOnlyHumanFaces(effectiveSession.onlyHumanFaces);
        setSelectedIds(restoredSelected);
        setLightboxItemId(restoredLightboxId);
        applyRestoredSnapshotView(effectiveSession);

        if (reconstructedFromFiles && !savedSession?.backedByGalleryFiles) {
          saveWorkspaceSettingToSqlite(
            SQLITE_KV_KEYS.localGallerySession,
            {
              ...effectiveSession,
              backedByGalleryFiles: true,
              expectedItemCount: hydratedItems.length,
              items: hydratedItems.length > 100 ? [] : hydratedItems,
              otherFiles: hydratedItems.length > 100 ? [] : effectiveSession.otherFiles,
              selectedIds: Array.from(restoredSelected),
              lightboxItemId: restoredLightboxId,
              savedAt: Date.now(),
            },
            200
          );
        }

        const itemsNeedingDimensions = hydratedItems.filter(
          (it) =>
            it.hasBinary !== false &&
            Boolean(it.previewUrl) &&
            it.mediaKind !== 'video' &&
            (it.width <= 0 || it.height <= 0)
        );
        if (itemsNeedingDimensions.length > 0) {
          void runThumbnailHydration(
            itemsNeedingDimensions.map((item) => ({ item })),
            genId
          );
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
    runThumbnailHydration,
    setActiveAlbumId,
    setFaceScanMap,
    setFolderName,
    setItems,
    setLightboxItemId,
    setOnlyHumanFaces,
    setOtherFiles,
    setSelectedIds,
  ]);

  // Fast view-state persistence (keeps < 4KB so keepalive/unload always succeeds immediately)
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
  }, [
    buildCurrentViewSnapshot,
    folderName,
    items.length,
    otherFiles.length,
    viewFields,
  ]);

  // Full gallery session persistence (items, companion files, face scan map, view fields)
  useEffect(() => {
    if (!hasHydratedSessionRef.current) return;
    if (isPersistingRef.current) return;
    if (skipNextSessionSaveRef.current) {
      skipNextSessionSaveRef.current = false;
      return;
    }
    const hasContent =
      folderName.trim().length > 0 || items.length > 0 || otherFiles.length > 0;
    if (!hasContent) return;

    // Big or gallery_folder_files-backed folders persist a tiny header (<4 KB)
    // so keepalive/unload always succeeds and full items reconstruct from gallery_folder_files.
    if (isBackedByGalleryFilesRef.current || items.length > 100) {
      if (items.length === 0 && otherFiles.length === 0) return;
      const headerSnap = buildCurrentSessionSnapshot({
        items: [],
        otherFiles: [],
        backedByGalleryFiles: true,
        expectedItemCount: items.length,
      });
      if (headerSnap) {
        saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.localGallerySession, headerSnap, 220, 800);
      }
      return;
    }

    const sessionSnap = buildCurrentSessionSnapshot();
    if (!sessionSnap) return;
    // Do not clobber existing durable items if user just dropped files whose blob: URLs are still uploading
    if (items.length > 0 && sessionSnap.items.length === 0) {
      return;
    }
    if (
      sessionSnap.items.length > 0 ||
      sessionSnap.otherFiles.length > 0 ||
      sessionSnap.folderName.length > 0
    ) {
      saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.localGallerySession, sessionSnap, 240, 950);
    }
  }, [
    buildCurrentSessionSnapshot,
    faceScanMap,
    folderName,
    items,
    otherFiles,
    viewFields,
  ]);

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
      abortFaceScanAndReset();
      setIsReadingFolder(true);
      revokeStoredObjectUrls();
      setSelectedIds(new Set());
      setLightboxItemId(null);
      setActiveAlbumId(null);
      resetIngestViewState(false);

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

      const MAX_PERSIST_FILES = 3000;
      const MAX_FULL_RES_SINGLE_BYTES = 450 * 1024;
      const MAX_FULL_RES_TOTAL_BYTES = 32 * 1024 * 1024;
      const MAX_DIRECT_NON_IMAGE_BYTES = 25 * 1024 * 1024;
      const BATCH_MAX_FILES = 25;
      const BATCH_MAX_BYTES = 3.5 * 1024 * 1024;

      isBackedByGalleryFilesRef.current = true;
      isPersistingRef.current = true;

      // Immediately flush compact view + header so folder path and expected count survive an instant reload
      const initialExpandedArr = Array.from(defaultExpanded);
      const initialViewSnap = buildCurrentViewSnapshot({
        folderName: resolvedLabel,
        expandedFolderPaths: initialExpandedArr,
      });
      if (initialViewSnap) {
        saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.localGalleryViewState, initialViewSnap, 0);
      }
      const initialHeaderSnap = buildCurrentSessionSnapshot({
        folderName: resolvedLabel,
        items: [],
        otherFiles: [],
        expandedFolderPaths: initialExpandedArr,
        backedByGalleryFiles: true,
        expectedItemCount: hydratedItems.length,
      });
      if (initialHeaderSnap) {
        saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.localGallerySession, initialHeaderSnap, 0);
      }

      type PersistCandidate = {
        id: string;
        kind: 'media' | 'other';
        mediaKind: 'image' | 'video' | 'audio' | 'other';
        file: Blob;
        filename: string;
        relativePath: string;
        mimeType: string;
        width: number;
        height: number;
        lastModified: number;
        originalSizeBytes: number;
        signature: string;
      };

      const persistCandidates: PersistCandidate[] = [];
      mediaEntries.forEach(({ file }, idx) => {
        const it = hydratedItems[idx];
        if (!it || persistCandidates.length >= MAX_PERSIST_FILES) return;
        persistCandidates.push({
          id: it.id,
          kind: 'media',
          mediaKind: it.mediaKind || 'image',
          file,
          filename: it.filename,
          relativePath: it.relativePath,
          mimeType: it.mimeType || file.type || getMediaMimeTypeByFilename(it.filename),
          width: it.width || 0,
          height: it.height || 0,
          lastModified: it.lastModified || stamp,
          originalSizeBytes: it.sizeBytes || file.size || 0,
          signature: it.fileSignature || buildFolderFileSignature(it.relativePath, file.size || 0, it.lastModified || stamp),
        });
      });
      nonMediaEntries.forEach(({ file }, idx) => {
        const other = initialOtherFiles[idx];
        if (!other || persistCandidates.length >= MAX_PERSIST_FILES) return;
        persistCandidates.push({
          id: other.id,
          kind: 'other',
          mediaKind: 'other',
          file,
          filename: other.filename,
          relativePath: other.relativePath,
          mimeType: other.mimeType || file.type || 'application/octet-stream',
          width: 0,
          height: 0,
          lastModified: other.lastModified || stamp,
          originalSizeBytes: other.sizeBytes || file.size || 0,
          signature: '',
        });
      });

      const willCompactSet = new Set<string>();
      for (const c of persistCandidates) {
        const isAnimatedOrVector =
          /\.(?:gif|svg)(?:[?#]|$)/i.test(c.filename) || /image\/(gif|svg)/i.test(c.mimeType);
        if (
          c.kind === 'media' &&
          c.mediaKind === 'image' &&
          !isAnimatedOrVector &&
          c.originalSizeBytes > MAX_FULL_RES_SINGLE_BYTES
        ) {
          willCompactSet.add(c.id);
        }
      }
      const decodeTargetsForHydration = pendingDecode.filter(
        ({ item }) => !willCompactSet.has(item.id)
      );

      const persistBinaryPromise = (async () => {
        try {
          if (persistCandidates.length === 0) return;

          // 1) Commit full JSON manifest FIRST (replace = true on chunk 0) so no subfolder is ever empty on reload
          const manifestEntries: SqliteGalleryFolderManifestEntry[] = persistCandidates.map((c) => ({
            id: c.id,
            filename: c.filename,
            relativePath: c.relativePath,
            mimeType: c.mimeType,
            ...(c.width > 0 ? { width: c.width } : {}),
            ...(c.height > 0 ? { height: c.height } : {}),
            ...(c.lastModified > 0 ? { lastModified: c.lastModified } : {}),
            ...(c.originalSizeBytes > 0 ? { originalSizeBytes: c.originalSizeBytes } : {}),
          }));

          const manifestOk = await saveGalleryFolderManifestToSqlite(
            manifestEntries,
            resolvedLabel,
            true
          );
          if (ingestGenerationRef.current !== genId || !manifestOk) return;

          // 2) Smart-hybrid binary uploads in byte-budgeted batches (replace = false)
          let cumulativeFullResBytes = 0;
          type PreparedUpload = {
            id: string;
            kind: 'media' | 'other';
            file: Blob;
            filename: string;
            relativePath: string;
            mimeType: string;
            width: number;
            height: number;
            lastModified: number;
            originalSizeBytes: number;
            isThumbnail: boolean;
          };

          const flushBatch = async (batch: PreparedUpload[]) => {
            if (batch.length === 0 || ingestGenerationRef.current !== genId) return;
            const saved = await saveGalleryFolderFilesToSqlite(
              batch.map((b) => ({
                id: b.id,
                file: b.file,
                filename: b.filename,
                relativePath: b.relativePath,
                mimeType: b.mimeType,
                width: b.width,
                height: b.height,
                lastModified: b.lastModified,
                originalSizeBytes: b.originalSizeBytes,
                isThumbnail: b.isThumbnail,
              })),
              resolvedLabel,
              false
            );
            if (ingestGenerationRef.current !== genId || !saved || saved.length === 0) return;
            const metaById = new Map(saved.map((entry) => [entry.id, entry]));
            const batchById = new Map(batch.map((b) => [b.id, b]));
            for (const b of batch) {
              const savedEntry = metaById.get(b.id);
              if (savedEntry?.url && b.kind === 'media' && !b.isThumbnail) {
                setCachedImageBlob(savedEntry.url, b.file);
              }
            }
            setItems((prev) =>
              prev.map((it) => {
                const savedEntry = metaById.get(it.id);
                const orig = batchById.get(it.id);
                if (!savedEntry?.url || !orig) return it;
                if (orig.isThumbnail) {
                  // Keep high-res blob: URL for active session previewUrl; store durable thumbnailUrl
                  return {
                    ...it,
                    thumbnailUrl: savedEntry.url,
                    hasBinary: true,
                    isThumbnail: true,
                    ...(orig.width > 0 && it.width <= 0 ? { width: orig.width } : {}),
                    ...(orig.height > 0 && it.height <= 0 ? { height: orig.height } : {}),
                  };
                }
                return {
                  ...it,
                  previewUrl: savedEntry.url,
                  hasBinary: true,
                  ...(orig.width > 0 && it.width <= 0 ? { width: orig.width } : {}),
                  ...(orig.height > 0 && it.height <= 0 ? { height: orig.height } : {}),
                };
              })
            );
            setOtherFiles((prev) =>
              prev.map((of) => {
                const savedEntry = metaById.get(of.id);
                return savedEntry?.url ? { ...of, downloadUrl: savedEntry.url } : of;
              })
            );
          };

          let batch: PreparedUpload[] = [];
          let batchBytes = 0;

          const PREP_WAVE_SIZE = 12;
          for (let i = 0; i < persistCandidates.length; i += PREP_WAVE_SIZE) {
            if (ingestGenerationRef.current !== genId) return;
            const wave = persistCandidates.slice(i, i + PREP_WAVE_SIZE);
            const preparedWave = await Promise.all(
              wave.map(async (c): Promise<PreparedUpload | null> => {
                if (c.originalSizeBytes <= 0) return null;
                if (c.kind === 'media' && c.mediaKind === 'image') {
                  const isAnimatedOrVector =
                    /\.(?:gif|svg)(?:[?#]|$)/i.test(c.filename) ||
                    /image\/(gif|svg)/i.test(c.mimeType);
                  const keepFullRes =
                    (isAnimatedOrVector && c.originalSizeBytes <= 10 * 1024 * 1024) ||
                    (c.originalSizeBytes <= MAX_FULL_RES_SINGLE_BYTES &&
                      cumulativeFullResBytes + c.originalSizeBytes <= MAX_FULL_RES_TOTAL_BYTES);

                  if (keepFullRes) {
                    cumulativeFullResBytes += c.originalSizeBytes;
                    return {
                      id: c.id,
                      kind: c.kind,
                      file: c.file,
                      filename: c.filename,
                      relativePath: c.relativePath,
                      mimeType: c.mimeType,
                      width: c.width,
                      height: c.height,
                      lastModified: c.lastModified,
                      originalSizeBytes: c.originalSizeBytes,
                      isThumbnail: false,
                    };
                  }

                  const compacted = await encodeCompactStorageThumbnail({
                    file: c.file,
                    filename: c.filename,
                    signature: c.signature,
                    maxEdge: 480,
                  });
                  if (compacted.width > 0 && compacted.height > 0 && ingestGenerationRef.current === genId) {
                    setItems((prev) =>
                      prev.map((it) =>
                        it.id === c.id && (it.width <= 0 || it.height <= 0)
                          ? { ...it, width: compacted.width, height: compacted.height }
                          : it
                      )
                    );
                  }
                  if (compacted.blob && compacted.blob.size > 0) {
                    return {
                      id: c.id,
                      kind: c.kind,
                      file: compacted.blob,
                      filename: c.filename,
                      relativePath: c.relativePath,
                      mimeType: compacted.blob.type || 'image/webp',
                      width: compacted.width || c.width,
                      height: compacted.height || c.height,
                      lastModified: c.lastModified,
                      originalSizeBytes: c.originalSizeBytes,
                      isThumbnail: true,
                    };
                  }
                  return null;
                }

                // Video, audio, or companion file: upload directly only within remaining budget
                if (
                  c.originalSizeBytes <= MAX_DIRECT_NON_IMAGE_BYTES &&
                  cumulativeFullResBytes + c.originalSizeBytes <= MAX_FULL_RES_TOTAL_BYTES
                ) {
                  cumulativeFullResBytes += c.originalSizeBytes;
                  return {
                    id: c.id,
                    kind: c.kind,
                    file: c.file,
                    filename: c.filename,
                    relativePath: c.relativePath,
                    mimeType: c.mimeType,
                    width: c.width,
                    height: c.height,
                    lastModified: c.lastModified,
                    originalSizeBytes: c.originalSizeBytes,
                    isThumbnail: false,
                  };
                }
                return null;
              })
            );

            for (const prepared of preparedWave) {
              if (!prepared) continue;
              if (
                batch.length >= BATCH_MAX_FILES ||
                (batch.length > 0 && batchBytes + prepared.file.size > BATCH_MAX_BYTES)
              ) {
                await flushBatch(batch);
                batch = [];
                batchBytes = 0;
              }
              batch.push(prepared);
              batchBytes += prepared.file.size;
            }
          }

          if (batch.length > 0) {
            await flushBatch(batch);
          }

          if (ingestGenerationRef.current !== genId) return;
          const expandedArr = Array.from(expandedFolderPathsRef.current);
          const finalViewSnap = buildCurrentViewSnapshot({
            folderName: resolvedLabel,
            expandedFolderPaths: expandedArr,
          });
          if (finalViewSnap) {
            saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.localGalleryViewState, finalViewSnap, 0);
          }
          const finalHeaderSnap = buildCurrentSessionSnapshot({
            folderName: resolvedLabel,
            items: [],
            otherFiles: [],
            expandedFolderPaths: expandedArr,
            backedByGalleryFiles: true,
            expectedItemCount: itemsRef.current.length,
          });
          if (finalHeaderSnap) {
            saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.localGallerySession, finalHeaderSnap, 0);
          }
        } finally {
          if (ingestGenerationRef.current === genId) {
            isPersistingRef.current = false;
          }
        }
      })();

      if (decodeTargetsForHydration.length > 0) {
        await Promise.all([
          runThumbnailHydration(decodeTargetsForHydration, genId),
          persistBinaryPromise,
        ]);
      } else {
        await persistBinaryPromise;
      }
    },
    [
      abortFaceScanAndReset,
      buildCurrentSessionSnapshot,
      buildCurrentViewSnapshot,
      expandedFolderPathsRef,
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
    ]
  );

  const handleFolderInputChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const fileList = e.target.files;
      if (!fileList || fileList.length === 0) return;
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
    isBackedByGalleryFilesRef.current = false;
    isPersistingRef.current = false;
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
    onNotify?.(
      `Loaded ${hydratedSamples.length} works and ${sampleOtherFiles.length} companion files across nested folders.`
    );

    const immediateExpandedArr = Array.from(defaultExpanded);
    const immediateViewSnap = sanitizeLocalGalleryViewStateSnapshot({
      folderName: 'Curated_Atelier',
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
      folderName: 'Curated_Atelier',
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
      const snap = sanitizeLocalGallerySessionSnapshot({
        ...(immediateViewSnap || {}),
        folderName: 'Curated_Atelier',
        backedByGalleryFiles: false,
        items: hydratedSamples,
        otherFiles: durableOthers,
        faceScanMap: {},
        savedAt: Date.now(),
      });
      if (immediateViewSnap) {
        saveWorkspaceSettingToSqlite(
          SQLITE_KV_KEYS.localGalleryViewState,
          { ...immediateViewSnap, savedAt: Date.now() },
          0
        );
      }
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
    },
    [ingestFileList]
  );

  const resetGalleryUiState = useCallback(() => {
    ingestGenerationRef.current += 1;
    isBackedByGalleryFilesRef.current = false;
    isPersistingRef.current = false;
    abortFaceScanAndReset();
    revokeStoredObjectUrls();
    setItems([]);
    setOtherFiles([]);
    setFolderName('');
    setSelectedIds(new Set());
    setLightboxItemId(null);
    setActiveAlbumId(null);
    resetIngestViewState(true);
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
    handleFolderInputChange,
    handleFilesInputChange,
    handleLoadSampleFolder,
    handleDrop,
    handleClearGallery,
  };
}
