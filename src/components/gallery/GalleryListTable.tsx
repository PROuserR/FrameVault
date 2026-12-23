'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Loader2,
  Music,
  Play,
  RotateCw,
  SlidersHorizontal,
  Star,
} from 'lucide-react';
import {
  type FolderGalleryItem,
  type GallerySortDirection,
  type GallerySortField,
  formatGalleryDate,
  formatMediaDuration,
  formatMegapixels,
  getGalleryMediaKind,
} from '@/utils/gallery/folderGalleryLogic';
import { formatBytesCompact } from '@/utils/editor/imageTransformLogic';
import { VideoPosterThumb } from '@/components/media-player/VideoPosterThumb';

export interface GalleryListTableProps {
  testId: string;
  items: FolderGalleryItem[];
  selectedIds: Set<string>;
  sortField: GallerySortField;
  sortDirection: GallerySortDirection;
  downloadingItemId: string | null;
  showMpColumn?: boolean;
  onSortColumn: (field: GallerySortField) => void;
  onRowClick: (itemId: string, e: React.MouseEvent) => void;
  onToggleSelect: (itemId: string, e?: React.MouseEvent) => void;
  onOpenLightbox: (itemId: string) => void;
  onDownloadItem: (item: FolderGalleryItem) => void;
  onRotateItem: (itemId: string) => void;
  onToggleStar: (itemId: string) => void;
  onSendToImageEditor?: (item: FolderGalleryItem) => void;
}

interface GalleryListRowProps {
  item: FolderGalleryItem;
  selected: boolean;
  isDownloading: boolean;
  showMpColumn: boolean;
  onRowClick: (itemId: string, e: React.MouseEvent) => void;
  onToggleSelect: (itemId: string, e?: React.MouseEvent) => void;
  onOpenLightbox: (itemId: string) => void;
  onDownloadItem: (item: FolderGalleryItem) => void;
  onRotateItem: (itemId: string) => void;
  onToggleStar: (itemId: string) => void;
  onSendToImageEditor?: (item: FolderGalleryItem) => void;
}

const GalleryListRow = React.memo<GalleryListRowProps>(
  ({
    item,
    selected,
    isDownloading,
    showMpColumn,
    onRowClick,
    onToggleSelect,
    onOpenLightbox,
    onDownloadItem,
    onRotateItem,
    onToggleStar,
    onSendToImageEditor,
  }) => {
    const kind = getGalleryMediaKind(item);
    return (
      <tr
        data-selectable-id={item.id}
        data-selected={selected ? 'true' : 'false'}
        onClick={(e) => onRowClick(item.id, e)}
        className={`cursor-pointer ${
          selected
            ? 'bg-blue-50/75 dark:bg-blue-950/30'
            : 'hover:bg-[#F6F6F4] dark:hover:bg-white/[0.03]'
        }`}
      >
        <td className="py-2 pl-3 pr-2">
          <input
            type="checkbox"
            checked={selected}
            onChange={() => {}}
            onClick={(e) => {
              e.stopPropagation();
              onToggleSelect(item.id, e);
            }}
            aria-label={`Select ${item.filename}`}
            className="rounded border-zinc-300 dark:border-zinc-700 accent-blue-600 cursor-pointer"
          />
        </td>
        <td className="py-2 px-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              data-marquee-surface="true"
              onClick={(e) => {
                e.stopPropagation();
                if (e.ctrlKey || e.metaKey || e.shiftKey) {
                  e.preventDefault();
                  onToggleSelect(item.id, e);
                  return;
                }
                onOpenLightbox(item.id);
              }}
              className="w-10 h-8 rounded-md overflow-hidden bg-[#EEEEEC] dark:bg-[#09090B] shrink-0 cursor-pointer flex items-center justify-center"
            >
              {kind === 'video' ? (
                <VideoPosterThumb
                  previewUrl={item.previewUrl}
                  thumbnailUrl={item.thumbnailUrl}
                  filename={item.filename}
                  rotationDeg={item.rotationDeg}
                />
              ) : kind === 'audio' ? (
                <span className="w-full h-full bg-[#142029] text-emerald-400 flex items-center justify-center">
                  <Music className="w-4 h-4" />
                </span>
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={item.thumbnailUrl || item.previewUrl}
                  alt={item.filename}
                  draggable={false}
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  decoding="async"
                  style={
                    item.rotationDeg
                      ? { transform: `rotate(${item.rotationDeg}deg)` }
                      : undefined
                  }
                  className="w-full h-full object-cover"
                />
              )}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenLightbox(item.id);
              }}
              className="text-left font-semibold text-[#111113] dark:text-[#F4F4F6] truncate max-w-[140px] sm:max-w-[180px] hover:underline cursor-pointer"
            >
              {item.filename}
            </button>
          </div>
        </td>
        <td
          className="py-2 px-2 hidden xl:table-cell font-mono text-zinc-500 dark:text-zinc-400 whitespace-nowrap max-w-[140px] truncate"
          title={item.subfolder}
        >
          {item.subfolder}
        </td>
        <td className="py-2 px-2 hidden sm:table-cell font-mono tabular-nums text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
          {showMpColumn ? (
            item.width > 0
              ? `${item.width}×${item.height}`
              : kind !== 'image' && item.durationSec
                ? formatMediaDuration(item.durationSec)
                : item.format
          ) : (
            <>
              {item.format}
              {kind !== 'image' && item.durationSec ? (
                <span> · {formatMediaDuration(item.durationSec)}</span>
              ) : null}
              {item.width > 0 && item.height > 0 && (
                <span> · {item.width}×{item.height}</span>
              )}
            </>
          )}
        </td>
        {showMpColumn && (
          <td className="py-2 px-2 hidden 2xl:table-cell font-mono tabular-nums text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
            {kind !== 'image'
              ? item.durationSec
                ? formatMediaDuration(item.durationSec)
                : item.format
              : formatMegapixels(item.width, item.height)}
          </td>
        )}
        <td className="py-2 px-2 hidden lg:table-cell font-mono tabular-nums text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
          {item.sizeBytes > 0 ? formatBytesCompact(item.sizeBytes) : '—'}
        </td>
        <td className="py-2 px-2 hidden 2xl:table-cell font-mono tabular-nums text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
          {formatGalleryDate(item.lastModified)}
        </td>
        <td className="py-2 pl-2 pr-3 text-right whitespace-nowrap">
          <div className="inline-flex items-center justify-end gap-1">
            <button
              type="button"
              disabled={isDownloading}
              onClick={(e) => {
                e.stopPropagation();
                onDownloadItem(item);
              }}
              aria-label={`Download ${item.filename}`}
              title={`Download ${item.filename}`}
              className="p-1.5 rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-60 cursor-pointer"
            >
              {isDownloading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
            </button>
            {kind !== 'audio' && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRotateItem(item.id);
                }}
                aria-label={`Rotate ${item.filename} 90 degrees`}
                title="Rotate 90°"
                className="p-1.5 rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleStar(item.id);
              }}
              aria-label={`Star ${item.filename}`}
              className={`p-1.5 rounded-lg cursor-pointer ${
                item.starred
                  ? 'text-amber-500'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-amber-500'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${item.starred ? 'fill-amber-500' : ''}`} />
            </button>
            {onSendToImageEditor && kind === 'image' && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSendToImageEditor(item);
                }}
                aria-label={`Edit ${item.filename} in Photo Editor`}
                title="Open in Photo Editor"
                className="p-1.5 rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenLightbox(item.id);
              }}
              aria-label={`${kind === 'image' ? 'View' : 'Play'} ${item.filename}`}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F6F6F4] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] text-[11px] font-semibold text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500 cursor-pointer"
            >
              {kind !== 'image' && <Play className="w-3 h-3 fill-current" />}
              <span>{kind === 'image' ? 'Open' : 'Play'}</span>
            </button>
          </div>
        </td>
      </tr>
    );
  }
);
GalleryListRow.displayName = 'GalleryListRow';

/**
 * Shared sortable List Details table used by both Local Folder and Online SMB galleries.
 * Static media thumbnails with memoized rows and equal dark/light contrast.
 */
export const GalleryListTable: React.FC<GalleryListTableProps> = ({
  testId,
  items,
  selectedIds,
  sortField,
  sortDirection,
  downloadingItemId,
  showMpColumn = false,
  onSortColumn,
  onRowClick,
  onToggleSelect,
  onOpenLightbox,
  onDownloadItem,
  onRotateItem,
  onToggleStar,
  onSendToImageEditor,
}) => {
  const renderSortIcon = (field: GallerySortField) => {
    if (sortField !== field) return null;
    return sortDirection === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-blue-600 dark:text-blue-400" />
    ) : (
      <ArrowDown className="w-3 h-3 text-blue-600 dark:text-blue-400" />
    );
  };

  return (
    <div
      data-testid={testId}
      className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl overflow-hidden"
    >
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#E2E2DF] dark:border-white/[0.08] text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              <th className="py-2.5 pl-3 pr-2 w-8">Sel</th>
              <th className="py-2.5 px-2">
                <button
                  type="button"
                  onClick={() => onSortColumn('name')}
                  className={`inline-flex items-center gap-1 uppercase tracking-wider font-semibold hover:text-[#111113] dark:hover:text-white cursor-pointer ${
                    sortField === 'name' ? 'text-blue-600 dark:text-blue-400' : ''
                  }`}
                >
                  <span>File</span>
                  {renderSortIcon('name')}
                </button>
              </th>
              <th className="py-2.5 px-2 hidden xl:table-cell">
                <button
                  type="button"
                  onClick={() => onSortColumn('folder')}
                  className={`inline-flex items-center gap-1 uppercase tracking-wider font-semibold hover:text-[#111113] dark:hover:text-white cursor-pointer ${
                    sortField === 'folder' ? 'text-blue-600 dark:text-blue-400' : ''
                  }`}
                >
                  <span>Folder</span>
                  {renderSortIcon('folder')}
                </button>
              </th>
              <th className="py-2.5 px-2 hidden sm:table-cell">
                <button
                  type="button"
                  onClick={() => onSortColumn('resolution')}
                  className={`inline-flex items-center gap-1 uppercase tracking-wider font-semibold hover:text-[#111113] dark:hover:text-white cursor-pointer ${
                    sortField === 'resolution' ? 'text-blue-600 dark:text-blue-400' : ''
                  }`}
                >
                  <span>{showMpColumn ? 'Dimensions' : 'Format'}</span>
                  {renderSortIcon('resolution')}
                </button>
              </th>
              {showMpColumn && (
                <th className="py-2.5 px-2 hidden 2xl:table-cell">MP / Length</th>
              )}
              <th className="py-2.5 px-2 hidden lg:table-cell">
                <button
                  type="button"
                  onClick={() => onSortColumn('size')}
                  className={`inline-flex items-center gap-1 uppercase tracking-wider font-semibold hover:text-[#111113] dark:hover:text-white cursor-pointer ${
                    sortField === 'size' ? 'text-blue-600 dark:text-blue-400' : ''
                  }`}
                >
                  <span>Size</span>
                  {renderSortIcon('size')}
                </button>
              </th>
              <th className="py-2.5 px-2 hidden 2xl:table-cell">
                <button
                  type="button"
                  onClick={() => onSortColumn('date')}
                  className={`inline-flex items-center gap-1 uppercase tracking-wider font-semibold hover:text-[#111113] dark:hover:text-white cursor-pointer ${
                    sortField === 'date' ? 'text-blue-600 dark:text-blue-400' : ''
                  }`}
                >
                  <span>Modified</span>
                  {renderSortIcon('date')}
                </button>
              </th>
              <th className="py-2.5 pl-2 pr-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E2DF]/70 dark:divide-white/[0.06]">
            {items.map((item) => (
              <GalleryListRow
                key={item.id}
                item={item}
                selected={selectedIds.has(item.id)}
                isDownloading={downloadingItemId === item.id}
                showMpColumn={showMpColumn}
                onRowClick={onRowClick}
                onToggleSelect={onToggleSelect}
                onOpenLightbox={onOpenLightbox}
                onDownloadItem={onDownloadItem}
                onRotateItem={onRotateItem}
                onToggleStar={onToggleStar}
                onSendToImageEditor={onSendToImageEditor}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
