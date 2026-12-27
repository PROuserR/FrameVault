/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { QueryClient } from '@tanstack/react-query';

/**
 * Centralized query keys shared across FrameVault studios so mutations
 * and backup restores invalidate the exact affected caches.
 */
export const queryKeys = {
  workspaceState: ['workspace', 'state'] as const,
  sqliteStorageStats: ['sqlite', 'storageStats'] as const,
  galleryCacheStats: ['gallery', 'cacheStats'] as const,
  galleryMeta: (scope?: string) => ['gallery', 'meta', scope || 'all'] as const,
  virtualAlbums: ['gallery', 'virtualAlbums'] as const,
  workspaceSearch: (query: string) => ['workspace', 'search', query.trim().toLowerCase()] as const,
};

/**
 * Default TanStack Query settings tuned for a local-first media workstation:
 * keep data fresh for 30s, cache for 5m, avoid noisy focus refetches, and retry once.
 */
export const STUDIO_QUERY_DEFAULTS = {
  staleTime: 30_000,
  gcTime: 5 * 60_000,
  retry: 1,
  refetchOnWindowFocus: false,
} as const;

export function createStudioQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        ...STUDIO_QUERY_DEFAULTS,
      },
      mutations: {
        retry: 0,
      },
    },
  });
}

let sharedQueryClient: QueryClient | null = null;

/**
 * Registers the active browser `QueryClient` so imperative storage helpers
 * share the same cache and deduplication layer as React hooks.
 */
export function setSharedQueryClient(client: QueryClient | null): void {
  sharedQueryClient = client;
}

export function getSharedQueryClient(): QueryClient | null {
  return sharedQueryClient;
}

export interface VirtualWindowItem {
  start: number;
  end: number;
}

export interface VirtualWindowMetrics {
  paddingTop: number;
  paddingBottom: number;
}

/**
 * Computes top and bottom spacer heights for windowed HTML tables rendered
 * with `@tanstack/react-virtual` so sticky headers and native column alignment stay intact.
 */
export function computeVirtualTablePadding(
  virtualItems: VirtualWindowItem[],
  totalSize: number
): VirtualWindowMetrics {
  if (virtualItems.length === 0) {
    return { paddingTop: 0, paddingBottom: 0 };
  }
  const firstStart = virtualItems[0].start;
  const lastEnd = virtualItems[virtualItems.length - 1].end;
  return {
    paddingTop: Math.max(0, firstStart),
    paddingBottom: Math.max(0, totalSize - lastEnd),
  };
}
