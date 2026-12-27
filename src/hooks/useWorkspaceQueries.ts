'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { queryKeys } from '@/utils/core/queryClient';
import {
  clearGalleryFolderFilesDetailed,
  fetchGalleryCacheStats,
  fetchSqliteStorageStats,
  fetchWorkspaceStateFromSqlite,
  listVirtualAlbums,
  searchWorkspaceSqlite,
  type GalleryFolderCacheStats,
  type SqliteWorkspaceState,
  type VirtualAlbum,
  type WorkspaceSearchResult,
  type WorkspaceStorageStats,
} from '@/utils/core/workspaceSqliteClient';

/**
 * Debounced string hook used to keep TanStack Query search keys calm while typing.
 */
export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}

/**
 * Shared TanStack Query hook for hydrated SQLite workspace state.
 */
export function useWorkspaceStateQuery(enabled = true) {
  return useQuery<SqliteWorkspaceState | null>({
    queryKey: queryKeys.workspaceState,
    queryFn: () => fetchWorkspaceStateFromSqlite(),
    enabled,
    staleTime: 60_000,
  });
}

/**
 * Cached, abort-safe global SQLite search powered by TanStack Query.
 * Uses `keepPreviousData` so Command Palette results remain steady during typing.
 */
export function useWorkspaceSearchQuery(rawQuery: string, isOpen: boolean, debounceMs = 150) {
  const trimmed = rawQuery.trim();
  const debouncedQuery = useDebouncedValue(trimmed, debounceMs);
  const canSearch = isOpen && debouncedQuery.length >= 1;

  const query = useQuery<WorkspaceSearchResult[]>({
    queryKey: queryKeys.workspaceSearch(debouncedQuery),
    queryFn: ({ signal }) => searchWorkspaceSqlite(debouncedQuery, signal),
    enabled: canSearch,
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    gcTime: 2 * 60_000,
  });

  const isDebouncing = isOpen && trimmed.length >= 1 && trimmed !== debouncedQuery;

  return {
    results: isOpen && trimmed.length >= 1 ? (query.data ?? []) : [],
    isSearching: isDebouncing || (canSearch && query.isFetching),
    isError: query.isError,
  };
}

/**
 * Live SQLite database statistics query used by Settings -> SQLite Backup & Restore.
 */
export function useSqliteStorageStatsQuery(enabled = true) {
  return useQuery<WorkspaceStorageStats | null>({
    queryKey: queryKeys.sqliteStorageStats,
    queryFn: () => fetchSqliteStorageStats(),
    enabled,
    staleTime: 15_000,
  });
}

/**
 * Shared Gallery local media cache stats query.
 */
export function useGalleryCacheStatsQuery(enabled = true) {
  return useQuery<GalleryFolderCacheStats | null>({
    queryKey: queryKeys.galleryCacheStats,
    queryFn: () => fetchGalleryCacheStats(),
    enabled,
    staleTime: 10_000,
  });
}

/**
 * Mutation to clear cached local Gallery binaries in SQLite and synchronize
 * both Gallery cache badge and Settings SQLite storage stats.
 */
export function useClearGalleryCacheMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => clearGalleryFolderFilesDetailed(),
    onSuccess: (result) => {
      if (!result.ok) return;
      queryClient.setQueryData<GalleryFolderCacheStats>(queryKeys.galleryCacheStats, {
        fileCount: 0,
        totalBytes: 0,
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.sqliteStorageStats });
    },
  });
}

/**
 * Shared SQLite virtual albums query used across Local Folder and SMB galleries.
 */
export function useVirtualAlbumsQuery(enabled = true) {
  return useQuery<VirtualAlbum[]>({
    queryKey: queryKeys.virtualAlbums,
    queryFn: () => listVirtualAlbums(),
    enabled,
    staleTime: 30_000,
  });
}

/**
 * Helper hook to invalidate every SQLite-backed workspace cache after a restore or reset.
 */
export function useInvalidateWorkspaceCaches() {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.workspaceState }),
      queryClient.invalidateQueries({ queryKey: queryKeys.sqliteStorageStats }),
      queryClient.invalidateQueries({ queryKey: queryKeys.galleryCacheStats }),
      queryClient.invalidateQueries({ queryKey: queryKeys.virtualAlbums }),
    ]);
  }, [queryClient]);
}
