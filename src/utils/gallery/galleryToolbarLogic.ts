/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  GalleryMediaKindFilter,
  GalleryOrientationFilter,
} from '@/utils/gallery/folderGalleryLogic';
import { formatBytesCompact } from '@/utils/editor/imageTransformLogic';

export interface HiddenGalleryFilterInput {
  mediaKindFilter?: GalleryMediaKindFilter;
  formatFilter?: string;
  orientationFilter?: GalleryOrientationFilter;
  ratingFilter?: number;
  tagFilter?: string;
  activeSmartFilterCount?: number;
  onlyHumanFaces?: boolean;
  activeAlbumId?: string | null;
  hasActiveVisualSearch?: boolean;
}

/**
 * Counts active gallery filters that live inside the expandable "More" controls
 * panel so users always see a subtle indicator when collapsed controls narrow results.
 */
export function countHiddenGalleryFilters(input: HiddenGalleryFilterInput): number {
  let count = 0;
  if (input.mediaKindFilter && input.mediaKindFilter !== 'all') count += 1;
  if (input.formatFilter && input.formatFilter !== 'all') count += 1;
  if (input.orientationFilter && input.orientationFilter !== 'all') count += 1;
  if (input.ratingFilter && input.ratingFilter > 0) count += 1;
  if (input.tagFilter && input.tagFilter !== 'all') count += 1;
  if (input.activeSmartFilterCount && input.activeSmartFilterCount > 0) {
    count += input.activeSmartFilterCount;
  }
  if (input.onlyHumanFaces) count += 1;
  if (input.activeAlbumId) count += 1;
  if (input.hasActiveVisualSearch) count += 1;
  return count;
}

/**
 * Shows the selection & tools bar when items are explicitly selected (One UI
 * contextual action bar) or when the user expands the full controls panel.
 */
export function shouldShowSelectionBar(
  selectedCount: number,
  showMoreControls: boolean
): boolean {
  return selectedCount > 0 || showMoreControls;
}

/**
 * Keeps the virtual albums strip visible when expanded or whenever an album
 * filter is actively narrowing the grid.
 */
export function shouldShowAlbumsRow(
  showMoreControls: boolean,
  activeAlbumId: string | null
): boolean {
  return showMoreControls || activeAlbumId !== null;
}

/**
 * Keeps the visual search panel visible when explicitly opened or while visual
 * match results are actively filtering the gallery.
 */
export function shouldShowVisualSearchBar(
  showVisualSearch: boolean,
  hasVisualMatches: boolean
): boolean {
  return showVisualSearch || hasVisualMatches;
}

export interface GallerySummaryLineInput {
  visibleCount: number;
  totalCount: number;
  itemNoun: string;
  folderCount: number;
  otherFilesCount?: number;
  totalBytes?: number;
  starredCount?: number;
  isPartialIndex?: boolean;
}

/**
 * Builds a clean, human-readable one-line gallery summary suitable for a
 * minimal macOS Photos / One UI header.
 */
export function formatGallerySummaryLine(input: GallerySummaryLineInput): string {
  const parts: string[] = [];

  if (input.visibleCount !== input.totalCount && input.totalCount > 0) {
    parts.push(`${input.visibleCount} of ${input.totalCount} ${input.itemNoun}`);
  } else {
    parts.push(`${input.totalCount} ${input.itemNoun}`);
  }

  if (input.folderCount > 0) {
    parts.push(`${input.folderCount} ${input.folderCount === 1 ? 'folder' : 'folders'}`);
  }

  if (input.otherFilesCount && input.otherFilesCount > 0) {
    parts.push(
      `${input.otherFilesCount} other ${input.otherFilesCount === 1 ? 'file' : 'files'}`
    );
  }

  if (input.totalBytes && input.totalBytes > 0) {
    parts.push(formatBytesCompact(input.totalBytes));
  }

  if (input.starredCount && input.starredCount > 0) {
    parts.push(`${input.starredCount} starred`);
  }

  if (input.isPartialIndex) {
    parts.push('Partial index');
  }

  return parts.join(' · ');
}
