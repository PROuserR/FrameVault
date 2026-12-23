'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { CheckCircle2, Download, Loader2, X } from 'lucide-react';

export interface ReadyGalleryDownload {
  url: string;
  filename: string;
  isBlobUrl: boolean;
  itemId?: string;
  detail?: string;
}

export interface GalleryDownloadProgress {
  folderPath: string;
  folderName: string;
  completed: number;
  total: number;
}

interface GalleryReadyDownloadBannerProps {
  progress?: GalleryDownloadProgress | null;
  error?: string | null;
  readyDownload?: ReadyGalleryDownload | null;
  testIdPrefix?: string;
  onCancelProgress?: () => void;
  onDismissError?: () => void;
  onDismissReady?: () => void;
}

/**
 * Shared download status surface for both Local Folder Gallery and Online SMB Gallery.
 * Provides a calm loading bar during archive packaging, explicit error messages on failure,
 * and a direct Save File anchor so users can always complete downloads in one click.
 */
export const GalleryReadyDownloadBanner: React.FC<GalleryReadyDownloadBannerProps> = ({
  progress = null,
  error = null,
  readyDownload = null,
  testIdPrefix = 'smb',
  onCancelProgress,
  onDismissError,
  onDismissReady,
}) => {
  if (progress) {
    return (
      <div
        className="fv-surface border border-blue-500/30 rounded-xl px-4 py-3 space-y-2"
        role="status"
        aria-live="polite"
        data-testid={`${testIdPrefix}-folder-download-progress`}
      >
        <div className="flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 font-medium text-blue-600 dark:text-blue-400 min-w-0">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span className="truncate">
              Preparing &ldquo;{progress.folderName}&rdquo; ({progress.completed}/{progress.total})…
            </span>
          </div>
          {onCancelProgress && (
            <button
              type="button"
              onClick={onCancelProgress}
              className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:text-rose-600 dark:hover:text-rose-400 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Cancel
            </button>
          )}
        </div>
        <div className="h-1 w-full rounded-full bg-blue-500/15 fv-loading-bar" />
      </div>
    );
  }

  return (
    <>
      {error && (
        <div
          className="fv-surface border border-rose-500/35 bg-rose-50/70 dark:bg-rose-950/25 rounded-xl px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
          role="alert"
          data-testid={`${testIdPrefix}-download-error`}
        >
          <span className="text-rose-700 dark:text-rose-300 font-medium break-words">
            {error}
          </span>
          {onDismissError && (
            <button
              type="button"
              onClick={onDismissError}
              aria-label="Dismiss download error"
              className="p-1 rounded-md text-rose-500 hover:text-rose-700 dark:hover:text-rose-200 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {readyDownload && (
        <div
          className="fv-surface border border-blue-500/35 bg-blue-50/60 dark:bg-blue-950/25 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs"
          role="status"
          aria-live="polite"
          data-testid={`${testIdPrefix}-ready-download`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <div className="min-w-0">
              <span className="font-semibold text-[#111113] dark:text-[#F4F4F6] truncate block">
                Ready to save: {readyDownload.filename}
              </span>
              {readyDownload.detail && (
                <span className="text-[11px] text-zinc-600 dark:text-zinc-400 block truncate">
                  {readyDownload.detail}
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={readyDownload.url}
              download={readyDownload.filename}
              data-testid={`${testIdPrefix}-ready-download-link`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Save File</span>
            </a>
            {onDismissReady && (
              <button
                type="button"
                onClick={onDismissReady}
                aria-label="Dismiss saved download link"
                className="p-1.5 rounded-lg text-zinc-500 hover:text-[#111113] dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
};
