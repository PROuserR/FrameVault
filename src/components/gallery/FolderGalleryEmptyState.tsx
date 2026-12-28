'use client';

import React from 'react';
import { motion } from 'motion/react';
import { FolderOpen, ImagePlus, Loader2, Network, RefreshCw, Sparkles, X } from 'lucide-react';
import { SAMPLE_FOLDER_BLUEPRINT } from '@/utils/gallery/folderGalleryHelpers';
import type { PendingFolderReconnect } from '@/hooks/gallery/useFolderGallerySession';

interface FolderGalleryEmptyStateProps {
  embedded: boolean;
  isDragActive: boolean;
  isReadingFolder: boolean;
  pendingReconnect?: PendingFolderReconnect | null;
  onReconnectFolder?: () => void;
  onDismissReconnect?: () => void;
  onPickFolder: () => void;
  onPickFiles: () => void;
  onOpenSmbGallery?: () => void;
  onLoadSampleFolder: () => void;
}

export const FolderGalleryEmptyState: React.FC<FolderGalleryEmptyStateProps> = ({
  embedded,
  isDragActive,
  isReadingFolder,
  pendingReconnect = null,
  onReconnectFolder,
  onDismissReconnect,
  onPickFolder,
  onPickFiles,
  onOpenSmbGallery,
  onLoadSampleFolder,
}) => {
  return (
    <motion.div
      animate={{ scale: isDragActive ? 1.008 : 1 }}
      transition={{ type: 'spring', stiffness: 360, damping: 28 }}
      className={`fv-surface border rounded-2xl p-6 sm:p-8 lg:p-10 transition-colors ${
        isDragActive
          ? 'border-blue-600 ring-2 ring-blue-600/20 bg-blue-50/30 dark:bg-blue-950/20'
          : 'border-[#E2E2DF] dark:border-white/[0.08]'
      }`}
    >
      {pendingReconnect && onReconnectFolder && (
        <div
          data-testid="folder-reconnect-banner"
          className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-blue-500/30 bg-blue-50/70 dark:bg-blue-950/30 px-4 py-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <RefreshCw className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
                {pendingReconnect.kind === 'handle'
                  ? `Reload "${pendingReconnect.folderName}" from disk`
                  : `Last opened folder: "${pendingReconnect.folderName}"`}
              </p>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
                {pendingReconnect.kind === 'handle'
                  ? 'Your browser paused folder access on refresh. Confirm once to read every file directly from the filesystem—no caching.'
                  : 'This folder was opened via file-input fallback, so your browser requires selecting it again to read the files from disk.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onReconnectFolder}
              disabled={isReadingFolder}
              data-testid="folder-reconnect-btn"
              className="fv-press inline-flex items-center justify-center gap-1.5 min-h-[40px] sm:min-h-0 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isReadingFolder ? 'animate-spin' : ''}`} />
              <span>{pendingReconnect.kind === 'handle' ? 'Reload Folder' : 'Reopen Folder'}</span>
            </button>
            {onDismissReconnect && (
              <button
                type="button"
                onClick={onDismissReconnect}
                aria-label="Dismiss folder reconnect prompt"
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-zinc-500 hover:text-[#111113] dark:text-zinc-400 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-10 items-center">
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
              onClick={onPickFolder}
              disabled={isReadingFolder}
              className="fv-press inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderOpen className="w-4 h-4" />
              <span>Pick Folder</span>
            </button>

            <button
              type="button"
              onClick={onPickFiles}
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
            onClick={onLoadSampleFolder}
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
  );
};
