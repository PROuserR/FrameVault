'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  ChevronDown,
  Columns2,
  Copy,
  Download,
  Film,
  Gamepad2,
  Grid3X3,
  ImagePlus,
  Layers,
  Loader2,
  PenLine,
  RotateCw,
  Send,
  SlidersHorizontal,
  Sparkles,
  Star,
  Users,
} from 'lucide-react';
import type { FolderGalleryItem } from '@/utils/gallery/folderGalleryLogic';
import { formatBytesCompact } from '@/utils/editor/imageTransformLogic';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import type { GalleryToolsTab } from '@/components/gallery/GalleryToolsModal';

export interface GallerySelectionActionBarProps {
  /** 'local' or 'smb' — controls test IDs and optional WebP Queue button */
  variant: 'local' | 'smb';
  /** True when user explicitly selected 1+ items (triggers contextual highlight) */
  isContextualSelection: boolean;
  visibleItems: FolderGalleryItem[];
  selectedIds: Set<string>;
  selectionStats: { count: number; totalBytes: number };
  actionTargets: FolderGalleryItem[];
  photoActionTargets: FolderGalleryItem[];
  compareTargetsCount: number;
  isExportingZip: boolean;
  isQueuingBatchWebp?: boolean;
  onSelectAllOrClear: () => void;
  onClearSelection: () => void;
  onBatchStarSelected: () => void;
  onBatchRotateSelected: () => void;
  onOpenToolsModal: (tab: GalleryToolsTab) => void;
  onOpenCompareModal: () => void;
  onOpenContactSheetModal: () => void;
  onExportSelectionZip: () => void;
  onQueueBatchWebp?: () => void;
  mapToScrapedImages: (items: FolderGalleryItem[]) => ScrapedImage[];
  pixelBlastLabel: string;
  onStageInTray?: (images: ScrapedImage[]) => void;
  onSendToImageEditor?: (images: ScrapedImage[]) => void;
  onSendToGifMaker?: (images: ScrapedImage[]) => void;
  onSendToHumanClassifier?: (images: ScrapedImage[]) => void;
  onSendToGemmaCaptioner?: (images: ScrapedImage[]) => void;
  onSendToImageGen?: (target: ScrapedImage | ScrapedImage[]) => void;
  onSendToPixelBlast?: (target: ScrapedImage | ScrapedImage[], sourceLabel?: string) => void;
}

/**
 * Shared progressive-disclosure action bar inspired by Samsung One UI and
 * macOS Photos: acts as a crisp contextual bar when items are selected, or an
 * organized tools & handoff section when expanded inside "More".
 */
export const GallerySelectionActionBar: React.FC<GallerySelectionActionBarProps> = ({
  variant,
  isContextualSelection,
  visibleItems,
  selectedIds,
  selectionStats,
  actionTargets,
  photoActionTargets,
  compareTargetsCount,
  isExportingZip,
  isQueuingBatchWebp = false,
  onSelectAllOrClear,
  onClearSelection,
  onBatchStarSelected,
  onBatchRotateSelected,
  onOpenToolsModal,
  onOpenCompareModal,
  onOpenContactSheetModal,
  onExportSelectionZip,
  onQueueBatchWebp,
  mapToScrapedImages,
  pixelBlastLabel,
  onStageInTray,
  onSendToImageEditor,
  onSendToGifMaker,
  onSendToHumanClassifier,
  onSendToGemmaCaptioner,
  onSendToImageGen,
  onSendToPixelBlast,
}) => {
  const [showSendToRow, setShowSendToRow] = useState<boolean>(false);
  const allVisibleSelected =
    visibleItems.length > 0 && visibleItems.every((it) => selectedIds.has(it.id));

  const hasSendTargets = Boolean(
    onStageInTray ||
      onSendToImageEditor ||
      onSendToGifMaker ||
      onSendToHumanClassifier ||
      onSendToGemmaCaptioner ||
      onSendToImageGen ||
      onSendToPixelBlast ||
      onQueueBatchWebp
  );

  const selectionSummaryTestId =
    variant === 'local' ? 'folder-selection-summary' : 'smb-selection-summary';
  const sendExpanded = !isContextualSelection || showSendToRow;

  return (
    <div
      className={`px-3.5 py-2.5 text-xs space-y-2 transition-colors ${
        isContextualSelection
          ? 'bg-blue-600/[0.06] dark:bg-blue-500/[0.11]'
          : 'bg-[#F6F6F4]/55 dark:bg-white/[0.015]'
      }`}
    >
      {/* Primary Actions Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onSelectAllOrClear}
            className="font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap shrink-0"
          >
            {allVisibleSelected
              ? 'Deselect All'
              : `Select Visible (${visibleItems.length})`}
          </button>

          {selectionStats.count > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span
                data-testid={selectionSummaryTestId}
                className="font-mono tabular-nums text-[#111113] dark:text-[#F4F4F6] font-semibold whitespace-nowrap"
              >
                · {selectionStats.count} selected
                {selectionStats.totalBytes > 0
                  ? ` (${formatBytesCompact(selectionStats.totalBytes)})`
                  : ''}
              </span>
              <button
                type="button"
                onClick={onClearSelection}
                className="text-zinc-500 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 font-medium cursor-pointer whitespace-nowrap"
              >
                Clear
              </button>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={onBatchStarSelected}
            disabled={actionTargets.length === 0}
            title="Toggle star on selected or visible items"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg hover:bg-white/80 dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-200 font-medium cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-40 transition-colors"
          >
            <Star className="w-3.5 h-3.5 text-amber-500" />
            <span>Star</span>
          </button>

          <button
            type="button"
            onClick={onBatchRotateSelected}
            disabled={actionTargets.length === 0}
            title="Rotate selected or visible items 90° clockwise"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg hover:bg-white/80 dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-200 font-medium cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-40 transition-colors"
          >
            <RotateCw className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>Rotate</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenToolsModal('duplicates')}
            disabled={actionTargets.length === 0 && variant === 'local'}
            data-testid={`${variant}-open-duplicates-btn`}
            title="Find duplicate files"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg hover:bg-white/80 dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-200 font-medium cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-40 transition-colors"
          >
            <Copy className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
            <span className="hidden sm:inline">Duplicates</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenToolsModal('rename')}
            disabled={actionTargets.length === 0}
            data-testid={`${variant}-open-rename-btn`}
            title="Bulk rename items"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg hover:bg-white/80 dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-200 font-medium cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-40 transition-colors"
          >
            <PenLine className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
            <span className="hidden sm:inline">Rename</span>
          </button>

          <button
            type="button"
            onClick={onOpenCompareModal}
            disabled={compareTargetsCount < 2}
            data-testid={`${variant}-open-compare-btn`}
            title="Compare two images side by side"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg hover:bg-white/80 dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-200 font-medium cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-40 transition-colors"
          >
            <Columns2 className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
            <span className="hidden md:inline">Compare</span>
          </button>

          <button
            type="button"
            onClick={onOpenContactSheetModal}
            disabled={compareTargetsCount === 0}
            data-testid={`${variant}-open-contact-sheet-btn`}
            title="Export a contact sheet grid"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg hover:bg-white/80 dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-200 font-medium cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-40 transition-colors"
          >
            <Grid3X3 className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
            <span className="hidden md:inline">Contact Sheet</span>
          </button>

          {hasSendTargets && isContextualSelection && (
            <button
              type="button"
              aria-expanded={showSendToRow}
              onClick={() => setShowSendToRow((prev) => !prev)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/80 dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] text-[#111113] dark:text-[#F4F4F6] font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors hover:border-blue-500/50"
            >
              <Send className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Send to</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-zinc-400 transition-transform ${
                  showSendToRow ? 'rotate-180' : ''
                }`}
              />
            </button>
          )}

          <button
            type="button"
            onClick={onExportSelectionZip}
            disabled={actionTargets.length === 0 || isExportingZip}
            title="Download selected or visible items as a .ZIP archive"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#111113] dark:bg-white text-white dark:text-[#111113] hover:opacity-90 disabled:opacity-40 font-semibold transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isExportingZip ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>{isExportingZip ? 'Zipping…' : 'Export .ZIP'}</span>
          </button>
        </div>
      </div>

      {/* Studio Handoffs Row */}
      {hasSendTargets && sendExpanded && (
        <div className="pt-2 border-t border-[#E2E2DF]/60 dark:border-white/[0.06] flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mr-1 whitespace-nowrap">
            Send {selectedIds.size > 0 ? actionTargets.length : `visible (${actionTargets.length})`} to
          </span>

          {onStageInTray && (
            <button
              type="button"
              disabled={photoActionTargets.length === 0}
              onClick={() => onStageInTray(mapToScrapedImages(photoActionTargets))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/60 text-[#111113] dark:text-[#F4F4F6] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
            >
              <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Working Tray</span>
            </button>
          )}

          {onSendToImageEditor && (
            <button
              type="button"
              disabled={photoActionTargets.length === 0}
              onClick={() => onSendToImageEditor(mapToScrapedImages(photoActionTargets))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-white/80 dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-200 font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Edit Photo</span>
            </button>
          )}

          {onSendToGifMaker && (
            <button
              type="button"
              disabled={photoActionTargets.length === 0}
              onClick={() => onSendToGifMaker(mapToScrapedImages(photoActionTargets))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-white/80 dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-200 font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
            >
              <Film className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>GIF89a</span>
            </button>
          )}

          {onSendToHumanClassifier && (
            <button
              type="button"
              disabled={photoActionTargets.length === 0}
              onClick={() => onSendToHumanClassifier(mapToScrapedImages(photoActionTargets))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-white/80 dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-200 font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
            >
              <Users className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Face Sort</span>
            </button>
          )}

          {onSendToGemmaCaptioner && (
            <button
              type="button"
              disabled={photoActionTargets.length === 0}
              onClick={() => onSendToGemmaCaptioner(mapToScrapedImages(photoActionTargets))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-white/80 dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-200 font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
            >
              <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>AI Assistant</span>
            </button>
          )}

          {onSendToImageGen && (
            <button
              type="button"
              disabled={photoActionTargets.length === 0}
              onClick={() => {
                const mapped = mapToScrapedImages(photoActionTargets);
                if (mapped.length > 1) {
                  onSendToImageGen(mapped);
                } else if (mapped[0]) {
                  onSendToImageGen(mapped[0]);
                }
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-white/80 dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-200 font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
            >
              <ImagePlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>{photoActionTargets.length > 1 ? 'Batch AI Edit' : 'AI Edit'}</span>
            </button>
          )}

          {onSendToPixelBlast && (
            <button
              type="button"
              disabled={photoActionTargets.length === 0}
              onClick={() => {
                const mapped = mapToScrapedImages(photoActionTargets);
                if (mapped[0]) onSendToPixelBlast(mapped[0], pixelBlastLabel);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-white/80 dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-200 font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
            >
              <Gamepad2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Pixel Blast</span>
            </button>
          )}

          {onQueueBatchWebp && (
            <button
              type="button"
              onClick={onQueueBatchWebp}
              disabled={photoActionTargets.length === 0 || isQueuingBatchWebp}
              data-testid={`${variant}-webp-queue-btn`}
              title="Run background WebP conversion with live progress and ZIP export"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
            >
              {isQueuingBatchWebp ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>WebP Queue</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
