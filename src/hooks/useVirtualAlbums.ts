'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { getGalleryMediaKind, type FolderGalleryItem } from '@/utils/gallery/folderGalleryLogic';
import { buildGalleryMetaKey } from '@/utils/gallery/galleryMetadataStore';
import {
  addItemsToVirtualAlbum,
  createVirtualAlbum,
  deleteVirtualAlbum,
  listVirtualAlbums,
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
 */
export function useVirtualAlbums({
  source,
  getScope,
  actionTargetsRef,
  onNotify,
  onApplyFocusFilter,
  skipInitialFetch = false,
}: UseVirtualAlbumsOptions) {
  const [albums, setAlbums] = useState<VirtualAlbum[]>([]);
  const [activeAlbumId, setActiveAlbumId] = useState<string | null>(null);

  useEffect(() => {
    if (skipInitialFetch) return;
    let cancelled = false;
    void listVirtualAlbums().then((remote) => {
      if (!cancelled) setAlbums(remote);
    });
    return () => {
      cancelled = true;
    };
  }, [skipInitialFetch]);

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
        onNotify?.(`Created album "${created.name}".`);
      } catch (err) {
        onNotify?.(err instanceof Error ? err.message : 'Could not create album.');
      }
    },
    [onNotify]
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
      if (target) onNotify?.(`Deleted album "${target.name}".`);
    },
    [albums, onNotify]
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
        onNotify?.(`Saved ${picks.length} item(s) to "${updated.name}".`);
      } catch (err) {
        onNotify?.(err instanceof Error ? err.message : 'Could not add items to album.');
      }
    },
    [actionTargetsRef, getScope, onNotify]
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
