'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getGalleryMediaKind, type FolderGalleryItem } from '@/utils/gallery/folderGalleryLogic';
import { buildGalleryMetaKey } from '@/utils/gallery/galleryMetadataStore';
import { queryKeys } from '@/utils/core/queryClient';
import { useVirtualAlbumsQuery } from '@/hooks/useWorkspaceQueries';
import {
  addItemsToVirtualAlbum,
  createVirtualAlbum,
  deleteVirtualAlbum,
  type VirtualAlbum,
} from '@/utils/core/workspaceSqliteClient';

interface UseVirtualAlbumsOptions {
  source: 'local' | 'smb';
  getScope: () => string;
  actionTargetsRef: { current: FolderGalleryItem[] };
  onNotify?: (msg: string) => void;
  onApplyFocusFilter?: (detail: {
    albumId: string | null;
    tag: string | null;
    query: string;
  }) => void;
  /** Skip automatic initial fetch if parent hydrates albums from `/api/storage/state`. */
  skipInitialFetch?: boolean;
}

/**
 * Shared hook managing SQLite-backed cross-folder virtual albums and
 * global `⌘K` search focus events across both Local Folder and Online SMB galleries.
 * Backed by TanStack Query so album mutations stay synchronized between views.
 */
export function useVirtualAlbums({
  source,
  getScope,
  actionTargetsRef,
  onNotify,
  onApplyFocusFilter,
  skipInitialFetch = false,
}: UseVirtualAlbumsOptions) {
  const queryClient = useQueryClient();
  const { data: cachedAlbums = [] } = useVirtualAlbumsQuery(!skipInitialFetch);
  const [localAlbums, setLocalAlbums] = useState<VirtualAlbum[] | null>(null);
  const [activeAlbumId, setActiveAlbumId] = useState<string | null>(null);

  const albums = localAlbums ?? cachedAlbums;
  const albumsRef = { current: albums };

  const setAlbums = useCallback(
    (updater: VirtualAlbum[] | ((prev: VirtualAlbum[]) => VirtualAlbum[])) => {
      const current =
        queryClient.getQueryData<VirtualAlbum[]>(queryKeys.virtualAlbums) ?? albumsRef.current;
      const next = typeof updater === 'function' ? updater(current) : updater;
      queryClient.setQueryData<VirtualAlbum[]>(queryKeys.virtualAlbums, next);
      setLocalAlbums(next);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [queryClient]
  );

  // Sync local override when shared query updates from another studio
  useEffect(() => {
    if (!skipInitialFetch && localAlbums !== null && cachedAlbums !== localAlbums) {
      setLocalAlbums(cachedAlbums);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cachedAlbums, skipInitialFetch]);

  useEffect(() => {
    const onFocusFilter = (event: Event) => {
      const custom = event as CustomEvent<{
        source?: 'local' | 'smb';
        albumId?: string | null;
        tag?: string | null;
        query?: string;
      }>;
      const d = custom.detail;
      if (!d) return;
      if (d.source && d.source !== source) return;
      if (d.albumId !== undefined) {
        setActiveAlbumId(d.albumId || null);
      }
      onApplyFocusFilter?.({
        albumId: d.albumId || null,
        tag: d.tag || null,
        query: d.query || '',
      });
    };
    window.addEventListener('fv:gallery-focus-filter', onFocusFilter);
    return () => {
      window.removeEventListener('fv:gallery-focus-filter', onFocusFilter);
    };
  }, [source, onApplyFocusFilter]);

  const activeAlbum = useMemo(
    () => (activeAlbumId ? albums.find((a) => a.id === activeAlbumId) || null : null),
    [albums, activeAlbumId]
  );

  const activeAlbumKeySet = useMemo(
    () => (activeAlbum ? new Set(activeAlbum.metaKeys) : null),
    [activeAlbum]
  );

  const handleCreateAlbum = useCallback(
    async (input: { name: string; color: string }) => {
      try {
        const created = await createVirtualAlbum(input);
        setAlbums((prev) => [created, ...prev]);
        void queryClient.invalidateQueries({ queryKey: queryKeys.sqliteStorageStats });
        onNotify?.(`Created album "${created.name}".`);
      } catch (err) {
        onNotify?.(err instanceof Error ? err.message : 'Could not create album.');
      }
    },
    [onNotify, queryClient, setAlbums]
  );

  const handleDeleteAlbum = useCallback(
    async (albumId: string) => {
      const target = albums.find((a) => a.id === albumId);
      const ok = await deleteVirtualAlbum(albumId);
      if (!ok) {
        onNotify?.('Could not delete album.');
        return;
      }
      setAlbums((prev) => prev.filter((a) => a.id !== albumId));
      setActiveAlbumId((prev) => (prev === albumId ? null : prev));
      void queryClient.invalidateQueries({ queryKey: queryKeys.sqliteStorageStats });
      if (target) onNotify?.(`Deleted album "${target.name}".`);
    },
    [albums, onNotify, queryClient, setAlbums]
  );

  const handleAddSelectionToAlbum = useCallback(
    async (albumId: string) => {
      const picks = actionTargetsRef.current;
      if (picks.length === 0) return;
      const scope = getScope();
      try {
        const updated = await addItemsToVirtualAlbum(
          albumId,
          picks.map((it) => ({
            metaKey: buildGalleryMetaKey(scope, it),
            scope,
            filename: it.filename,
            relativePath: it.relativePath || `${it.subfolder}/${it.filename}`,
            sizeBytes: it.sizeBytes,
            mediaKind: getGalleryMediaKind(it),
          }))
        );
        setAlbums((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
        void queryClient.invalidateQueries({ queryKey: queryKeys.sqliteStorageStats });
        onNotify?.(`Saved ${picks.length} item(s) to "${updated.name}".`);
      } catch (err) {
        onNotify?.(err instanceof Error ? err.message : 'Could not add items to album.');
      }
    },
    [actionTargetsRef, getScope, onNotify, queryClient, setAlbums]
  );

  return {
    albums,
    setAlbums,
    activeAlbumId,
    setActiveAlbumId,
    activeAlbum,
    activeAlbumKeySet,
    handleCreateAlbum,
    handleDeleteAlbum,
    handleAddSelectionToAlbum,
  };
}
