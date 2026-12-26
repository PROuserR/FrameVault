'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import { HardDrive, Loader2, Trash2 } from 'lucide-react';
import { formatBytesCompact } from '@/utils/editor/imageTransformLogic';
import {
  GALLERY_CACHE_CHANGED_EVENT,
  GALLERY_CACHE_CLEARED_EVENT,
  clearGalleryFolderFilesDetailed,
  fetchGalleryCacheStats,
  type GalleryFolderCacheStats,
} from '@/utils/core/workspaceSqliteClient';

interface GalleryCacheBadgeProps {
  onNotify?: (message: string) => void;
}

/**
 * Compact media-cache usage indicator for Gallery with one-click cleanup.
 * Clearing removes only cached local folder binaries in SQLite; tags, ratings, and albums stay intact.
 */
export const GalleryCacheBadge: React.FC<GalleryCacheBadgeProps> = ({ onNotify }) => {
  const [stats, setStats] = useState<GalleryFolderCacheStats | null>(null);
  const [isClearing, setIsClearing] = useState(false);

  const refreshStats = useCallback(async () => {
    const next = await fetchGalleryCacheStats();
    if (next) setStats(next);
  }, []);

  useEffect(() => {
    void refreshStats();
    const handleChanged = () => {
      void refreshStats();
    };
    window.addEventListener(GALLERY_CACHE_CHANGED_EVENT, handleChanged);
    return () => {
      window.removeEventListener(GALLERY_CACHE_CHANGED_EVENT, handleChanged);
    };
  }, [refreshStats]);

  const handleClear = async () => {
    if (isClearing || !stats || stats.fileCount === 0) return;
    const prevBytes = stats.totalBytes;
    const prevFiles = stats.fileCount;
    setIsClearing(true);
    try {
      const result = await clearGalleryFolderFilesDetailed();
      if (!result.ok) {
        onNotify?.('Could not clear cached Gallery files.');
        return;
      }
      const clearedCount = result.cleared || prevFiles;
      setStats({ fileCount: 0, totalBytes: 0 });
      window.dispatchEvent(new CustomEvent(GALLERY_CACHE_CLEARED_EVENT));
      onNotify?.(
        `Cleared ${clearedCount} cached ${clearedCount === 1 ? 'file' : 'files'} (${formatBytesCompact(prevBytes)}). Tags, ratings, and albums kept.`
      );
    } finally {
      setIsClearing(false);
    }
  };

  const hasFiles = Boolean(stats && stats.fileCount > 0);
  const labelText = !stats
    ? 'Cache —'
    : stats.fileCount === 0
      ? '0 cached'
      : `${stats.fileCount} ${stats.fileCount === 1 ? 'file' : 'files'} · ${formatBytesCompact(stats.totalBytes)}`;

  return (
    <div
      data-testid="gallery-cache-badge"
      title={
        hasFiles
          ? `Local Gallery SQLite cache: ${stats?.fileCount} files (${formatBytesCompact(stats?.totalBytes || 0)}). Clearing keeps tags, ratings, and albums.`
          : 'No local Gallery files cached in SQLite'
      }
      className="inline-flex items-center h-9 rounded-xl bg-white dark:bg-[#141418] border border-[#E2E2DF] dark:border-white/[0.08] text-[11px] font-medium text-zinc-600 dark:text-zinc-300 shrink-0 overflow-hidden"
    >
      <div className="inline-flex items-center gap-1.5 px-2.5 h-full">
        <HardDrive
          className={`w-3.5 h-3.5 shrink-0 ${
            hasFiles ? 'text-blue-600 dark:text-blue-400' : 'text-zinc-400 dark:text-zinc-500'
          }`}
        />
        <span className="font-mono tabular-nums whitespace-nowrap">{labelText}</span>
      </div>
      {hasFiles && (
        <button
          type="button"
          onClick={() => void handleClear()}
          disabled={isClearing}
          data-testid="gallery-cache-clear-btn"
          aria-label="Clear cached Gallery files"
          title="Clear cached Gallery media from SQLite (keeps tags, ratings & albums)"
          className="inline-flex items-center justify-center gap-1 px-2.5 h-full border-l border-[#E2E2DF] dark:border-white/[0.08] text-zinc-500 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          {isClearing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Trash2 className="w-3.5 h-3.5" />
          )}
          <span className="hidden sm:inline text-[11px] font-semibold">Clear</span>
        </button>
      )}
    </div>
  );
};
