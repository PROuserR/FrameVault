'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useRef, useState } from 'react';
import {
  createColumnHelper,
  createSortedRowModel,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  tableFeatures,
  useTable,
  type SortingState,
} from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowDown, ArrowUp, Check, Copy, Download, ExternalLink } from 'lucide-react';
import {
  type PreviewStateInfo,
  type ScrapedImage,
  getEffectiveDimensions,
} from '@/utils/scraper/scraperLogic';
import { buildViewImageUrl, downloadFileToDisk } from '@/utils/scraper/downloader';
import { computeVirtualTablePadding } from '@/utils/core/queryClient';
import { computePixelArea } from '@/utils/core/tanstackTableLogic';

interface ScrapedLinkRow {
  originalIndex: number;
  image: ScrapedImage;
  width: number;
  height: number;
  area: number;
  tier: string;
}

interface ScrapedLinksTableProps {
  images: ScrapedImage[];
  sourceUrl: string;
  previewMap?: Record<string, PreviewStateInfo>;
  copiedKey: string | null;
  onCopy: (text: string, key: string) => void;
}

const VIRTUALIZATION_THRESHOLD = 50;
const ESTIMATED_ROW_HEIGHT = 60;

interface LinkColumnMeta {
  headerClassName?: string;
  cellClassName?: string;
}

const linkTableFeatures = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: {
    alphanumeric: sortFn_alphanumeric,
    basic: sortFn_basic,
  },
  columnMeta: {} as LinkColumnMeta,
});

const columnHelper = createColumnHelper<typeof linkTableFeatures, ScrapedLinkRow>();

/**
 * Sortable, virtualized scraped-links table built with `@tanstack/react-table` v9
 * and `@tanstack/react-virtual` for smooth interaction with hundreds of harvested assets.
 */
export const ScrapedLinksTable: React.FC<ScrapedLinksTableProps> = ({
  images,
  sourceUrl,
  previewMap,
  copiedKey,
  onCopy,
}) => {
  const [sorting, setSorting] = useState<SortingState>([]);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const actionsRef = useRef({ sourceUrl, copiedKey, onCopy });
  actionsRef.current = { sourceUrl, copiedKey, onCopy };

  const data = useMemo<ScrapedLinkRow[]>(() => {
    return images.map((image, idx) => {
      const dims = getEffectiveDimensions(image, previewMap?.[image.id]);
      const width = dims.width || 0;
      const height = dims.height || 0;
      return {
        originalIndex: idx,
        image,
        width,
        height,
        area: computePixelArea(width, height),
        tier: dims.tier,
      };
    });
  }, [images, previewMap]);

  const columns = useMemo(
    () => [
      columnHelper.accessor('originalIndex', {
        id: 'index',
        header: '#',
        sortFn: 'basic',
        meta: {
          headerClassName: 'py-2.5 px-3 w-12 text-center',
          cellClassName: 'py-2.5 px-3 text-center text-zinc-400 font-mono tabular-nums',
        },
        cell: ({ getValue }) => getValue() + 1,
      }),
      columnHelper.display({
        id: 'thumb',
        header: 'Thumb',
        enableSorting: false,
        meta: {
          headerClassName: 'py-2.5 px-3 w-14',
          cellClassName: 'py-2.5 px-3',
        },
        cell: ({ row }) => {
          const img = row.original.image;
          return (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={img.thumbnailUrl}
              alt={img.filename}
              loading={row.index < 12 ? 'eager' : 'lazy'}
              decoding="async"
              referrerPolicy="no-referrer"
              onError={(e) => {
                const target = e.currentTarget;
                if (target.src !== img.fullUrl) {
                  target.src = img.fullUrl;
                }
              }}
              className="w-10 h-10 object-cover rounded bg-zinc-200 dark:bg-zinc-800"
            />
          );
        },
      }),
      columnHelper.accessor((row) => row.image.filename, {
        id: 'filename',
        header: 'Filename',
        sortFn: 'alphanumeric',
        meta: {
          headerClassName: 'py-2.5 px-3',
          cellClassName: 'py-2.5 px-3',
        },
        cell: ({ row }) => {
          const { image, width, height, tier } = row.original;
          return (
            <>
              <div
                className="font-sans font-semibold text-zinc-950 dark:text-zinc-100 truncate max-w-[200px]"
                title={image.filename}
              >
                {image.filename}
              </div>
              <div className="text-[10px] text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5 mt-0.5 tabular-nums">
                <span className="uppercase font-semibold text-blue-600 dark:text-blue-400">
                  {image.format}
                </span>
                <span>·</span>
                <span>{width && height ? `${width}×${height} px` : tier.toUpperCase()}</span>
              </div>
            </>
          );
        },
      }),
      columnHelper.accessor('area', {
        id: 'resolution',
        header: 'Resolution',
        sortFn: 'basic',
        meta: {
          headerClassName: 'py-2.5 px-3 hidden lg:table-cell whitespace-nowrap',
          cellClassName:
            'py-2.5 px-3 hidden lg:table-cell font-mono tabular-nums text-zinc-600 dark:text-zinc-300 whitespace-nowrap',
        },
        cell: ({ row }) => {
          const { width, height, tier } = row.original;
          return width && height ? `${width}×${height}` : tier.toUpperCase();
        },
      }),
      columnHelper.accessor((row) => row.image.fullUrl, {
        id: 'fullUrl',
        header: 'Master Direct Download Link',
        sortFn: 'alphanumeric',
        meta: {
          headerClassName: 'py-2.5 px-3',
          cellClassName: 'py-2.5 px-3',
        },
        cell: ({ row }) => {
          const img = row.original.image;
          const idx = row.original.originalIndex;
          const ctx = actionsRef.current;
          return (
            <div className="flex items-center gap-1.5 max-w-[280px]">
              <span className="truncate text-zinc-700 dark:text-zinc-300" title={img.fullUrl}>
                {img.fullUrl}
              </span>
              <button
                type="button"
                onClick={() => ctx.onCopy(img.fullUrl, `link_${idx}`)}
                className="p-1 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 rounded shrink-0 cursor-pointer"
                title="Copy Direct Master Link"
              >
                {ctx.copiedKey === `link_${idx}` ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          );
        },
      }),
      columnHelper.accessor((row) => row.image.linkedPageUrl || '', {
        id: 'linkedPageUrl',
        header: 'Linked Webpage',
        sortFn: 'alphanumeric',
        meta: {
          headerClassName: 'py-2.5 px-3',
          cellClassName: 'py-2.5 px-3',
        },
        cell: ({ row }) => {
          const img = row.original.image;
          const idx = row.original.originalIndex;
          const ctx = actionsRef.current;
          if (!img.linkedPageUrl) {
            return <span className="text-zinc-400 text-[10px]">—</span>;
          }
          return (
            <div className="flex items-center gap-1.5 max-w-[220px]">
              <a
                href={img.linkedPageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-600 dark:text-blue-400 hover:underline truncate"
                title={img.linkedPageUrl}
              >
                {img.linkedPageUrl}
              </a>
              <button
                type="button"
                onClick={() => ctx.onCopy(img.linkedPageUrl!, `page_${idx}`)}
                className="p-1 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 rounded shrink-0 cursor-pointer"
                title="Copy Linked Webpage URL"
              >
                {ctx.copiedKey === `page_${idx}` ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          );
        },
      }),
      columnHelper.display({
        id: 'actions',
        header: () => <span>Actions</span>,
        enableSorting: false,
        meta: {
          headerClassName: 'py-2.5 px-3 text-right',
          cellClassName: 'py-2.5 px-3 text-right',
        },
        cell: ({ row }) => {
          const img = row.original.image;
          const ctx = actionsRef.current;
          return (
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() =>
                  downloadFileToDisk(img.fullUrl, img.filename, ctx.sourceUrl, {
                    fallbackUrl: img.fallbackUrl,
                    linkedPageUrl: img.linkedPageUrl,
                  })
                }
                className="p-1.5 bg-zinc-100 dark:bg-zinc-800 hover:bg-blue-600 hover:text-white dark:hover:bg-blue-600 text-zinc-700 dark:text-zinc-200 rounded transition-colors cursor-pointer"
                title="Download master image file directly"
              >
                <Download className="w-3.5 h-3.5" />
              </button>

              <a
                href={buildViewImageUrl({
                  fullUrl: img.fullUrl,
                  title: img.filename,
                  sourcePage: ctx.sourceUrl,
                  linkedPage: img.linkedPageUrl,
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="p-1.5 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 rounded transition-colors"
                title="Open full-sized master in standalone webpage"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          );
        },
      }),
    ],
    []
  );

  const table = useTable({
    features: linkTableFeatures,
    data,
    columns,
    getRowId: (row) => row.image.id || `row-${row.originalIndex}`,
    state: { sorting },
    onSortingChange: setSorting,
  });

  const rows = table.getRowModel().rows;
  const shouldVirtualize = rows.length > VIRTUALIZATION_THRESHOLD;

  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => ESTIMATED_ROW_HEIGHT,
    overscan: 8,
    enabled: shouldVirtualize,
  });

  const virtualItems = shouldVirtualize ? rowVirtualizer.getVirtualItems() : [];
  const { paddingTop, paddingBottom } = shouldVirtualize
    ? computeVirtualTablePadding(virtualItems, rowVirtualizer.getTotalSize())
    : { paddingTop: 0, paddingBottom: 0 };

  const visibleRows = shouldVirtualize
    ? virtualItems.map((vr) => rows[vr.index]).filter(Boolean)
    : rows;

  const colCount = Math.max(1, table.getAllLeafColumns().length);

  return (
    <div
      ref={scrollContainerRef}
      className={`overflow-x-auto fv-surface rounded-xl ${
        shouldVirtualize ? 'max-h-[55vh] overflow-y-auto' : ''
      }`}
    >
      <table className="w-full text-left border-collapse">
        <thead className={shouldVirtualize ? 'sticky top-0 z-10' : ''}>
          {table.getHeaderGroups().map((headerGroup) => (
            <tr
              key={headerGroup.id}
              className="bg-[#EEEEEC] dark:bg-[#18181D] border-b border-[#E2E2DF] dark:border-white/[0.08] text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 font-sans"
            >
              {headerGroup.headers.map((header) => {
                const meta = header.column.columnDef.meta;
                const canSort = header.column.getCanSort();
                const sortDir = header.column.getIsSorted();
                return (
                  <th key={header.id} className={meta?.headerClassName}>
                    {canSort ? (
                      <button
                        type="button"
                        onClick={header.column.getToggleSortingHandler()}
                        className={`inline-flex items-center gap-1 hover:text-[#111113] dark:hover:text-white cursor-pointer ${
                          sortDir ? 'text-blue-600 dark:text-blue-400' : ''
                        }`}
                      >
                        <span>
                          <table.FlexRender header={header} />
                        </span>
                        {sortDir === 'asc' && <ArrowUp className="w-3 h-3" />}
                        {sortDir === 'desc' && <ArrowDown className="w-3 h-3" />}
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
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70 text-[11px]">
          {paddingTop > 0 && (
            <tr aria-hidden="true">
              <td colSpan={colCount} style={{ height: paddingTop, padding: 0, border: 0 }} />
            </tr>
          )}
          {visibleRows.map((row) => (
            <tr
              key={row.id}
              className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors"
            >
              {row.getAllCells().map((cell) => {
                const meta = cell.column.columnDef.meta;
                return (
                  <td key={cell.id} className={meta?.cellClassName}>
                    <table.FlexRender cell={cell} />
                  </td>
                );
              })}
            </tr>
          ))}
          {paddingBottom > 0 && (
            <tr aria-hidden="true">
              <td colSpan={colCount} style={{ height: paddingBottom, padding: 0, border: 0 }} />
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
};
