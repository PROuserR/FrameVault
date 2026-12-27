/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { SortingState } from '@tanstack/react-table';
import type {
  GallerySortDirection,
  GallerySortField,
} from '@/utils/gallery/folderGalleryLogic';

/**
 * Column IDs for `GalleryListTable` mapped to FrameVault's `GallerySortField` union.
 */
export const GALLERY_SORT_COLUMN_TO_FIELD: Record<string, GallerySortField> = {
  name: 'name',
  folder: 'folder',
  resolution: 'resolution',
  size: 'size',
  date: 'date',
};

export const GALLERY_FIELD_TO_SORT_COLUMN: Partial<Record<GallerySortField, string>> = {
  name: 'name',
  folder: 'folder',
  resolution: 'resolution',
  size: 'size',
  date: 'date',
};

/**
 * Converts FrameVault's controlled gallery sort state into TanStack Table `SortingState`.
 */
export function toTanStackSorting(
  sortField: GallerySortField,
  sortDirection: GallerySortDirection
): SortingState {
  const columnId = GALLERY_FIELD_TO_SORT_COLUMN[sortField];
  if (!columnId) return [];
  return [{ id: columnId, desc: sortDirection === 'desc' }];
}

/**
 * Resolves the clicked `GallerySortField` when a TanStack Table header toggles sorting.
 */
export function resolveGallerySortField(columnId: string): GallerySortField | null {
  return GALLERY_SORT_COLUMN_TO_FIELD[columnId] ?? null;
}

/**
 * Computes pixel area for sorting scraped link rows by resolution.
 */
export function computePixelArea(width?: number | null, height?: number | null): number {
  const w = typeof width === 'number' && Number.isFinite(width) && width > 0 ? width : 0;
  const h = typeof height === 'number' && Number.isFinite(height) && height > 0 ? height : 0;
  return w * h;
}
