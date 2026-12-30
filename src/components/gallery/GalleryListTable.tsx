'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { buildOptimizedThumbUrl } from '@/utils/gallery/mediaThumbUrl';
import {
  columnVisibilityFeature,
  createColumnHelper,
  rowSortingFeature,
  tableFeatures,
  useTable,
  type ColumnVisibilityState,
  type SortingState,
} from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ArrowDown,
  ArrowUp,
  Columns3,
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
import { computeVirtualTablePadding } from '@/utils/core/queryClient';
import {
  resolveGallerySortField,
  toTanStackSorting,
} from '@/utils/core/tanstackTableLogic';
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

const VIRTUALIZATION_THRESHOLD = 60;
const ESTIMATED_ROW_HEIGHT = 48;

interface GalleryColumnMeta {
  headerClassName?: string;
  cellClassName?: string;
  toggleLabel?: string;
}

const galleryTableFeatures = tableFeatures({
  rowSortingFeature,
  columnVisibilityFeature,
  columnMeta: {} as GalleryColumnMeta,
});

const columnHelper = createColumnHelper<typeof galleryTableFeatures, FolderGalleryItem>();

interface GalleryTableActionsContext {
  selectedIds: Set<string>;
  downloadingItemId: string | null;
  showMpColumn: boolean;
  onToggleSelect: (itemId: string, e?: React.MouseEvent) => void;
  onOpenLightbox: (itemId: string) => void;
  onDownloadItem: (item: FolderGalleryItem) => void;
  onRotateItem: (itemId: string) => void;
  onToggleStar: (itemId: string) => void;
  onSendToImageEditor?: (item: FolderGalleryItem) => void;
}

/**
 * Shared sortable List Details table powered by `@tanstack/react-table` v9 and
 * windowed automatically via `@tanstack/react-virtual` for large media folders.
 * Preserves marquee selection attributes (`data-selectable-id`, `data-selected`)
 * and full dark/light contrast.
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
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [columnVisibility, setColumnVisibility] = useState<ColumnVisibilityState>({});
  const [showColumnMenu, setShowColumnMenu] = useState(false);
  const columnMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showColumnMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (columnMenuRef.current && !columnMenuRef.current.contains(e.target as Node)) {
        setShowColumnMenu(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowColumnMenu(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [showColumnMenu]);

  const actionsRef = useRef<GalleryTableActionsContext>({
    selectedIds,
    downloadingItemId,
    showMpColumn,
    onToggleSelect,
    onOpenLightbox,
    onDownloadItem,
    onRotateItem,
    onToggleStar,
    onSendToImageEditor,
  });
  actionsRef.current = {
    selectedIds,
    downloadingItemId,
    showMpColumn,
    onToggleSelect,
    onOpenLightbox,
    onDownloadItem,
    onRotateItem,
    onToggleStar,
    onSendToImageEditor,
  };

  const sorting = useMemo<SortingState>(
    () => toTanStackSorting(sortField, sortDirection),
    [sortField, sortDirection]
  );

  const columns = useMemo(
    () => [
      columnHelper.display({
        id: 'select',
        header: () => <span>Sel</span>,
        enableSorting: false,
        enableHiding: false,
        meta: {
          headerClassName: 'py-2.5 pl-3 pr-2 w-8',
          cellClassName: 'py-2 pl-3 pr-2',
        },
        cell: ({ row }) => {
          const item = row.original;
          const ctx = actionsRef.current;
          const selected = ctx.selectedIds.has(item.id);
          return (
            <input
              type="checkbox"
              checked={selected}
              onChange={() => {}}
              onClick={(e) => {
                e.stopPropagation();
                ctx.onToggleSelect(item.id, e);
              }}
              aria-label={`Select ${item.filename}`}
              className="rounded border-zinc-300 dark:border-zinc-700 accent-blue-600 cursor-pointer"
            />
          );
        },
      }),
      columnHelper.accessor('filename', {
        id: 'name',
        header: 'File',
        enableHiding: false,
        meta: {
          headerClassName: 'py-2.5 px-2',
          cellClassName: 'py-2 px-2',
        },
        cell: ({ row }) => {
          const item = row.original;
          const ctx = actionsRef.current;
          const kind = getGalleryMediaKind(item);
          return (
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                data-marquee-surface="true"
                onClick={(e) => {
                  e.stopPropagation();
                  if (e.ctrlKey || e.metaKey || e.shiftKey) {
                    e.preventDefault();
                    ctx.onToggleSelect(item.id, e);
                    return;
                  }
                  ctx.onOpenLightbox(item.id);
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
                    src={buildOptimizedThumbUrl(item.thumbnailUrl || item.previewUrl, {
                      width: 160,
                      format: 'auto',
                      filenameHint: item.filename,
                    })}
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
                  ctx.onOpenLightbox(item.id);
                }}
                className="text-left font-semibold text-[#111113] dark:text-[#F4F4F6] truncate max-w-[140px] sm:max-w-[220px] hover:underline cursor-pointer"
              >
                {item.filename}
              </button>
            </div>
          );
        },
      }),
      columnHelper.accessor('subfolder', {
        id: 'folder',
        header: 'Folder',
        meta: {
          headerClassName: 'py-2.5 px-2 hidden xl:table-cell',
          cellClassName:
            'py-2 px-2 hidden xl:table-cell font-mono text-zinc-500 dark:text-zinc-400 whitespace-nowrap max-w-[180px] truncate',
          toggleLabel: 'Folder',
        },
        cell: ({ row }) => (
          <span title={row.original.subfolder}>{row.original.subfolder}</span>
        ),
      }),
      columnHelper.accessor((item) => item.width * item.height, {
        id: 'resolution',
        header: showMpColumn ? 'Dimensions' : 'Format',
        meta: {
          headerClassName: 'py-2.5 px-2 hidden sm:table-cell',
          cellClassName:
            'py-2 px-2 hidden sm:table-cell font-mono tabular-nums text-zinc-600 dark:text-zinc-300 whitespace-nowrap',
          toggleLabel: showMpColumn ? 'Dimensions' : 'Format',
        },
        cell: ({ row }) => {
          const item = row.original;
          const kind = getGalleryMediaKind(item);
          if (actionsRef.current.showMpColumn) {
            return item.width > 0
              ? `${item.width}×${item.height}`
              : kind !== 'image' && item.durationSec
                ? formatMediaDuration(item.durationSec)
                : item.format;
          }
          return (
            <>
              {item.format}
              {kind !== 'image' && item.durationSec ? (
                <span> · {formatMediaDuration(item.durationSec)}</span>
              ) : null}
              {item.width > 0 && item.height > 0 && (
                <span> · {item.width}×{item.height}</span>
              )}
            </>
          );
        },
      }),
      ...(showMpColumn
        ? [
            columnHelper.display({
              id: 'mp',
              header: 'MP / Length',
              enableSorting: false,
              meta: {
                headerClassName: 'py-2.5 px-2 hidden 2xl:table-cell',
                cellClassName:
                  'py-2 px-2 hidden 2xl:table-cell font-mono tabular-nums text-zinc-600 dark:text-zinc-400 whitespace-nowrap',
                toggleLabel: 'MP / Length',
              },
              cell: ({ row }) => {
                const item = row.original;
                const kind = getGalleryMediaKind(item);
                return kind !== 'image'
                  ? item.durationSec
                    ? formatMediaDuration(item.durationSec)
                    : item.format
                  : formatMegapixels(item.width, item.height);
              },
            }),
          ]
        : []),
      columnHelper.accessor('sizeBytes', {
        id: 'size',
        header: 'Size',
        meta: {
          headerClassName: 'py-2.5 px-2 hidden lg:table-cell',
          cellClassName:
            'py-2 px-2 hidden lg:table-cell font-mono tabular-nums text-zinc-500 dark:text-zinc-400 whitespace-nowrap',
          toggleLabel: 'Size',
        },
        cell: ({ getValue }) => {
          const bytes = getValue();
          return bytes > 0 ? formatBytesCompact(bytes) : '—';
        },
      }),
      columnHelper.accessor('lastModified', {
        id: 'date',
        header: 'Modified',
        meta: {
          headerClassName: 'py-2.5 px-2 hidden 2xl:table-cell',
          cellClassName:
            'py-2 px-2 hidden 2xl:table-cell font-mono tabular-nums text-zinc-500 dark:text-zinc-400 whitespace-nowrap',
          toggleLabel: 'Modified',
        },
        cell: ({ getValue }) => formatGalleryDate(getValue()),
      }),
      columnHelper.display({
        id: 'actions',
        header: () => null,
        enableSorting: false,
        enableHiding: false,
        meta: {
          headerClassName: 'py-2.5 pl-2 pr-3 text-right',
          cellClassName: 'py-2 pl-2 pr-3 text-right whitespace-nowrap',
        },
        cell: ({ row }) => {
          const item = row.original;
          const ctx = actionsRef.current;
          const kind = getGalleryMediaKind(item);
          const isDownloading = ctx.downloadingItemId === item.id;
          return (
            <div className="inline-flex items-center justify-end gap-1">
              <button
                type="button"
                disabled={isDownloading}
                onClick={(e) => {
                  e.stopPropagation();
                  ctx.onDownloadItem(item);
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
                    ctx.onRotateItem(item.id);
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
                  ctx.onToggleStar(item.id);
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
              {ctx.onSendToImageEditor && kind === 'image' && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    ctx.onSendToImageEditor?.(item);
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
                  ctx.onOpenLightbox(item.id);
                }}
                aria-label={`${kind === 'image' ? 'View' : 'Play'} ${item.filename}`}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F6F6F4] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] text-[11px] font-semibold text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500 cursor-pointer"
              >
                {kind !== 'image' && <Play className="w-3 h-3 fill-current" />}
                <span>{kind === 'image' ? 'Open' : 'Play'}</span>
              </button>
            </div>
          );
        },
      }),
    ],
    [showMpColumn]
  );

  const table = useTable({
    features: galleryTableFeatures,
    data: items,
    columns,
    getRowId: (row) => row.id,
    state: {
      sorting,
      columnVisibility,
    },
    manualSorting: true,
    onColumnVisibilityChange: setColumnVisibility,
  });

  const rows = table.getRowModel().rows;
  const shouldVirtualize = rows.length > VIRTUALIZATION_THRESHOLD;

  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => ESTIMATED_ROW_HEIGHT,
    overscan: 10,
    enabled: shouldVirtualize,
  });

  const virtualItems = shouldVirtualize ? rowVirtualizer.getVirtualItems() : [];
  const { paddingTop, paddingBottom } = shouldVirtualize
    ? computeVirtualTablePadding(virtualItems, rowVirtualizer.getTotalSize())
    : { paddingTop: 0, paddingBottom: 0 };

  const visibleRows = shouldVirtualize
    ? virtualItems.map((virtualRow) => rows[virtualRow.index]).filter(Boolean)
    : rows;

  const visibleColCount = Math.max(1, table.getVisibleLeafColumns().length);
  const toggleableColumns = table.getAllLeafColumns().filter((col) => col.getCanHide());

  return (
    <div
      data-testid={testId}
      className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl overflow-hidden"
    >
      <div
        ref={scrollContainerRef}
        className={`overflow-x-auto ${shouldVirtualize ? 'max-h-[70vh] overflow-y-auto' : ''}`}
      >
        <table className="w-full text-left border-collapse text-xs">
          <thead
            className={
              shouldVirtualize
                ? 'sticky top-0 z-10 bg-white/95 dark:bg-[#111114]/95 backdrop-blur-sm'
                : ''
            }
          >
            {table.getHeaderGroups().map((headerGroup) => (
              <tr
                key={headerGroup.id}
                className="border-b border-[#E2E2DF] dark:border-white/[0.08] text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
              >
                {headerGroup.headers.map((header) => {
                  const meta = header.column.columnDef.meta;
                  const sortFieldForCol = resolveGallerySortField(header.column.id);
                  const isActiveSort = Boolean(sortFieldForCol && sortField === sortFieldForCol);

                  if (header.column.id === 'actions') {
                    return (
                      <th key={header.id} className={meta?.headerClassName}>
                        <div className="inline-flex items-center justify-end gap-2 relative" ref={columnMenuRef}>
                          <span>Actions</span>
                          {toggleableColumns.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setShowColumnMenu((prev) => !prev)}
                              aria-label="Toggle table columns"
                              title="Toggle table columns"
                              className="p-1 rounded-md text-zinc-400 hover:text-[#111113] dark:hover:text-white hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] cursor-pointer"
                            >
                              <Columns3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {showColumnMenu && (
                            <div
                              role="menu"
                              aria-label="Visible columns"
                              className="absolute right-0 top-full mt-1.5 z-30 w-44 rounded-xl border border-[#E2E2DF] dark:border-white/[0.08] bg-white dark:bg-[#18181D] shadow-xl p-2 space-y-1 text-left normal-case tracking-normal"
                            >
                              {toggleableColumns.map((col) => {
                                const colMeta = col.columnDef.meta;
                                return (
                                  <label
                                    key={col.id}
                                    className="flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs font-medium text-[#111113] dark:text-zinc-200 hover:bg-[#F6F6F4] dark:hover:bg-white/[0.05] cursor-pointer"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={col.getIsVisible()}
                                      onChange={col.getToggleVisibilityHandler()}
                                      className="rounded border-zinc-300 dark:border-zinc-700 accent-blue-600 cursor-pointer"
                                    />
                                    <span>{colMeta?.toggleLabel || col.id}</span>
                                  </label>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </th>
                    );
                  }

                  return (
                    <th key={header.id} className={meta?.headerClassName}>
                      {sortFieldForCol ? (
                        <button
                          type="button"
                          onClick={() => onSortColumn(sortFieldForCol)}
                          className={`inline-flex items-center gap-1 uppercase tracking-wider font-semibold hover:text-[#111113] dark:hover:text-white cursor-pointer ${
                            isActiveSort ? 'text-blue-600 dark:text-blue-400' : ''
                          }`}
                        >
                          <span>
                            <table.FlexRender header={header} />
                          </span>
                          {isActiveSort &&
                            (sortDirection === 'asc' ? (
                              <ArrowUp className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                            ) : (
                              <ArrowDown className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                            ))}
                        </button>
                      ) : (
                        <table.FlexRender header={header} />
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-[#E2E2DF]/70 dark:divide-white/[0.06]">
            {paddingTop > 0 && (
              <tr aria-hidden="true">
                <td colSpan={visibleColCount} style={{ height: paddingTop, padding: 0, border: 0 }} />
              </tr>
            )}
            {visibleRows.map((row) => {
              const item = row.original;
              const selected = selectedIds.has(item.id);
              return (
                <tr
                  key={row.id}
                  data-selectable-id={item.id}
                  data-selected={selected ? 'true' : 'false'}
                  onClick={(e) => onRowClick(item.id, e)}
                  className={`cursor-pointer ${
                    selected
                      ? 'bg-blue-50/75 dark:bg-blue-950/30'
                      : 'hover:bg-[#F6F6F4] dark:hover:bg-white/[0.03]'
                  }`}
                >
                  {row.getVisibleCells().map((cell) => {
                    const meta = cell.column.columnDef.meta;
                    return (
                      <td key={cell.id} className={meta?.cellClassName}>
                        <table.FlexRender cell={cell} />
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            {paddingBottom > 0 && (
              <tr aria-hidden="true">
                <td
                  colSpan={visibleColCount}
                  style={{ height: paddingBottom, padding: 0, border: 0 }}
                />
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
