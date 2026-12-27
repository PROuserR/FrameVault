'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  Loader2,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { formatBytesCompact } from '@/utils/editor/imageTransformLogic';
import { queryKeys } from '@/utils/core/queryClient';
import {
  useInvalidateWorkspaceCaches,
  useSqliteStorageStatsQuery,
} from '@/hooks/useWorkspaceQueries';
import {
  downloadSqliteBackupJson,
  restoreSqliteBackupJson,
} from '@/utils/core/workspaceSqliteClient';

interface SqliteBackupSectionProps {
  onNotify?: (message: string) => void;
  onRestored?: () => void;
}

/**
 * Settings card for inspecting FrameVault's local SQLite workspace database,
 * exporting validated JSON backups, and restoring via safe Merge or Replace mode.
 */
export const SqliteBackupSection: React.FC<SqliteBackupSectionProps> = ({
  onNotify,
  onRestored,
}) => {
  const queryClient = useQueryClient();
  const invalidateWorkspaceCaches = useInvalidateWorkspaceCaches();
  const {
    data: stats = null,
    isLoading: isInitialLoadingStats,
    isFetching: isFetchingStats,
    refetch: refetchStats,
  } = useSqliteStorageStatsQuery();
  const isLoadingStats = isInitialLoadingStats || isFetchingStats;
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [isRestoring, setIsRestoring] = useState<boolean>(false);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [pendingRestoreFile, setPendingRestoreFile] = useState<{
    name: string;
    payload: unknown;
    summary: string;
  } | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    tone: 'ok' | 'error';
    text: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadStats = async () => {
    await refetchStats();
  };

  const handleExport = async () => {
    if (isExporting) return;
    setIsExporting(true);
    setStatusMessage(null);
    try {
      const filename = await downloadSqliteBackupJson();
      setStatusMessage({ tone: 'ok', text: `Exported ${filename}.` });
      onNotify?.(`Exported SQLite backup: ${filename}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not export backup.';
      setStatusMessage({ tone: 'error', text: msg });
      onNotify?.(msg);
    } finally {
      setIsExporting(false);
    }
  };

  const handlePickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setStatusMessage(null);

    if (file.size > 5 * 1024 * 1024) {
      setStatusMessage({ tone: 'error', text: 'Backup file exceeds the 5 MB limit.' });
      return;
    }

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Backup file must contain a JSON object.');
      }
      const obj = parsed as Record<string, unknown>;
      const settingsCount =
        obj.settings && typeof obj.settings === 'object' && !Array.isArray(obj.settings)
          ? Object.keys(obj.settings).length
          : 0;
      const metaCount =
        obj.galleryMeta && typeof obj.galleryMeta === 'object'
          ? Array.isArray(obj.galleryMeta)
            ? obj.galleryMeta.length
            : Object.keys(obj.galleryMeta).length
          : 0;
      const albumCount = Array.isArray(obj.albums) ? obj.albums.length : 0;
      const itemCount = Array.isArray(obj.albumItems) ? obj.albumItems.length : 0;
      const pbDeckCount = Array.isArray(obj.pixelBlastDecks) ? obj.pixelBlastDecks.length : 0;
      const pbCardCount = Array.isArray(obj.pixelBlastCards) ? obj.pixelBlastCards.length : 0;
      const hasPbScope =
        Array.isArray(obj.pixelBlastDecks) || Array.isArray(obj.pixelBlastCards);
      setPendingRestoreFile({
        name: file.name,
        payload: parsed,
        summary: `${settingsCount} settings · ${metaCount} metadata · ${albumCount} albums (${itemCount} items)${
          hasPbScope ? ` · ${pbDeckCount} decks (${pbCardCount} cards)` : ''
        }`,
      });
    } catch (err) {
      setPendingRestoreFile(null);
      setStatusMessage({
        tone: 'error',
        text: err instanceof Error ? `Invalid JSON backup: ${err.message}` : 'Invalid JSON backup.',
      });
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestoreFile || isRestoring) return;
    setIsRestoring(true);
    setStatusMessage(null);
    try {
      const { result, stats: nextStats } = await restoreSqliteBackupJson(
        pendingRestoreFile.payload,
        restoreMode
      );
      queryClient.setQueryData(queryKeys.sqliteStorageStats, nextStats);
      void invalidateWorkspaceCaches();
      setPendingRestoreFile(null);
      const pbSummary =
        result.restoredPixelBlastDecks > 0 || result.restoredPixelBlastCards > 0
          ? `, ${result.restoredPixelBlastDecks} decks (${result.restoredPixelBlastCards} cards)`
          : '';
      const summary = `Restored (${result.mode}): ${result.restoredSettings} settings, ${result.restoredMeta} metadata, ${result.restoredAlbums} albums, ${result.restoredAlbumItems} items${pbSummary}${
        result.skippedEntries > 0 ? ` (${result.skippedEntries} skipped)` : ''
      }.`;
      setStatusMessage({ tone: 'ok', text: summary });
      onNotify?.(summary);
      onRestored?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Restore failed.';
      setStatusMessage({ tone: 'error', text: msg });
      onNotify?.(msg);
    } finally {
      setIsRestoring(false);
    }
  };

  return (
    <div
      id="settings-section-backup"
      data-testid="sqlite-backup-section"
      className="border border-[var(--fv-border)] rounded-xl p-4 bg-[#F6F6F4]/60 dark:bg-[#0D0D10]/70 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <h3 className="text-xs sm:text-sm font-bold text-[#111113] dark:text-[#F4F4F6]">
              SQLite Database Backup &amp; Restore
            </h3>
          </div>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Export or restore your local SQLite settings, stars, ratings, tags, virtual albums, and Pixel Blast deck metadata as a compact non-secret JSON snapshot.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadStats()}
            disabled={isLoadingStats}
            aria-label="Refresh SQLite storage stats"
            className="h-8 px-2.5 rounded-lg border border-[var(--fv-border)] bg-white dark:bg-[#18181D] text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:border-blue-500/60 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingStats ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => void handleExport()}
            disabled={isExporting}
            data-testid="sqlite-export-backup-btn"
            className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {isExporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>Export Backup</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isRestoring}
            data-testid="sqlite-import-backup-btn"
            className="h-8 px-3 rounded-lg border border-[var(--fv-border)] bg-white dark:bg-[#18181D] hover:border-blue-500/60 text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Restore JSON</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handlePickFile(e)}
            className="hidden"
            aria-label="Choose SQLite backup JSON file"
          />
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        {[
          {
            label: 'DB Size',
            value: stats ? formatBytesCompact(stats.dbSizeBytes) : '—',
            title: stats?.dbPath || 'data/framevault.sqlite',
          },
          {
            label: 'Settings',
            value: stats ? String(stats.settingsCount) : '—',
          },
          {
            label: 'Albums / Items',
            value: stats ? `${stats.albumsCount} / ${stats.albumItemsCount}` : '—',
          },
          {
            label: 'Pixel Blast',
            value: stats ? `${stats.pixelBlastDecksCount}d · ${stats.pixelBlastCardsCount}c` : '—',
            title: stats
              ? `${stats.pixelBlastDecksCount} decks · ${stats.pixelBlastCardsCount} cards (${formatBytesCompact(stats.pixelBlastCacheBytes)} image blobs)`
              : undefined,
          },
          {
            label: 'Media Cache',
            value: stats
              ? formatBytesCompact(
                  stats.galleryCacheBytes + stats.pixelBlastCacheBytes + stats.studioAssetsBytes
                )
              : '—',
            title: stats
              ? `Gallery: ${stats.galleryCacheFiles} files (${formatBytesCompact(stats.galleryCacheBytes)}) · Pixel Blast: ${formatBytesCompact(stats.pixelBlastCacheBytes)} · Studios: ${stats.studioAssetsCount} files (${formatBytesCompact(stats.studioAssetsBytes)})`
              : undefined,
          },
          {
            label: 'Tagged / ★',
            value: stats ? `${stats.taggedCount} / ${stats.starredCount}` : '—',
          },
        ].map((metric) => (
          <div
            key={metric.label}
            title={metric.title}
            className="rounded-lg border border-[var(--fv-border)] bg-white dark:bg-[#141418] px-3 py-2"
          >
            <div className="text-[10px] uppercase tracking-wider font-semibold text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
              {metric.label}
            </div>
            <div className="text-sm font-bold font-mono tabular-nums text-[#111113] dark:text-[#F4F4F6] mt-0.5 whitespace-nowrap">
              {metric.value}
            </div>
          </div>
        ))}
      </div>

      {/* Inline Restore Confirmation Drawer */}
      {pendingRestoreFile && (
        <div
          data-testid="sqlite-restore-confirm"
          className="rounded-lg border border-blue-500/40 bg-blue-50/70 dark:bg-blue-950/25 p-3.5 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
                Ready to restore: {pendingRestoreFile.name}
              </div>
              <div className="text-[11px] font-mono text-zinc-600 dark:text-zinc-300 mt-0.5">
                {pendingRestoreFile.summary}
              </div>
            </div>
            <div className="inline-flex rounded-lg border border-[var(--fv-border)] bg-white dark:bg-[#09090B] p-0.5 text-[11px] shrink-0">
              <button
                type="button"
                onClick={() => setRestoreMode('merge')}
                className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                  restoreMode === 'merge'
                    ? 'bg-blue-600 text-white'
                    : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                Merge
              </button>
              <button
                type="button"
                onClick={() => setRestoreMode('replace')}
                className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                  restoreMode === 'replace'
                    ? 'bg-rose-600 text-white'
                    : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                Replace All
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="text-zinc-600 dark:text-zinc-300">
              {restoreMode === 'replace'
                ? 'Replace All overwrites current settings, metadata, and albums in one transaction.'
                : 'Merge keeps existing data and upserts entries from this backup.'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPendingRestoreFile(null)}
                className="h-7 px-3 rounded-lg border border-[var(--fv-border)] bg-white dark:bg-[#18181D] font-semibold text-zinc-700 dark:text-zinc-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isRestoring}
                onClick={() => void handleConfirmRestore()}
                className={`h-7 px-3 rounded-lg text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                  restoreMode === 'replace'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {isRestoring && <Loader2 className="w-3 h-3 animate-spin" />}
                <span>{restoreMode === 'replace' ? 'Confirm Replace' : 'Confirm Merge'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {statusMessage && (
        <div
          className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
            statusMessage.tone === 'ok'
              ? 'border-emerald-500/35 bg-emerald-50/80 dark:bg-emerald-950/25 text-emerald-800 dark:text-emerald-200'
              : 'border-rose-500/35 bg-rose-50/80 dark:bg-rose-950/25 text-rose-800 dark:text-rose-200'
          }`}
        >
          {statusMessage.tone === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}
    </div>
  );
};
