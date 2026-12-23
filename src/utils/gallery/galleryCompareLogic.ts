/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pure math and formatting helpers for Side-by-Side Image Comparison,
 * Contact Sheet Canvas export, and Virtual Album palettes.
 */

import type { FolderGalleryItem } from '@/utils/gallery/folderGalleryLogic';
import { formatBytesCompact } from '@/utils/editor/imageTransformLogic';

export type ContactSheetTheme = 'darkroom' | 'paper' | 'white';
export type ContactSheetFormat = 'png' | 'jpeg';

export interface ContactSheetConfig {
  title: string;
  subtitle: string;
  columns: number;
  cellWidth: number;
  cellHeight: number;
  gap: number;
  padding: number;
  theme: ContactSheetTheme;
  format: ContactSheetFormat;
  showFilenames: boolean;
  showMetadata: boolean;
  showRatings: boolean;
}

export interface ContactSheetCellLayout {
  index: number;
  x: number;
  y: number;
  width: number;
  height: number;
  imageBoxHeight: number;
}

export interface ContactSheetLayout {
  columns: number;
  rows: number;
  canvasWidth: number;
  canvasHeight: number;
  headerHeight: number;
  cells: ContactSheetCellLayout[];
}

export interface ContactSheetPalette {
  background: string;
  cardBg: string;
  border: string;
  titleText: string;
  bodyText: string;
  mutedText: string;
  accent: string;
}

export const DEFAULT_CONTACT_SHEET_CONFIG: ContactSheetConfig = {
  title: 'FrameVault Contact Sheet',
  subtitle: '',
  columns: 4,
  cellWidth: 320,
  cellHeight: 260,
  gap: 18,
  padding: 36,
  theme: 'darkroom',
  format: 'png',
  showFilenames: true,
  showMetadata: true,
  showRatings: true,
};

export const CONTACT_SHEET_PALETTES: Record<ContactSheetTheme, ContactSheetPalette> = {
  darkroom: {
    background: '#0C0C0F',
    cardBg: '#16161C',
    border: '#26262F',
    titleText: '#F4F4F6',
    bodyText: '#E4E4E7',
    mutedText: '#9CA3AF',
    accent: '#3B82F6',
  },
  paper: {
    background: '#F5F2EB',
    cardBg: '#FFFFFF',
    border: '#DFD9CD',
    titleText: '#18181B',
    bodyText: '#27272A',
    mutedText: '#6B675E',
    accent: '#2563EB',
  },
  white: {
    background: '#FFFFFF',
    cardBg: '#F8F9FA',
    border: '#E5E7EB',
    titleText: '#111827',
    bodyText: '#1F2937',
    mutedText: '#6B7280',
    accent: '#2563EB',
  },
};

export const VIRTUAL_ALBUM_COLORS = [
  '#2563EB', // Cobalt
  '#059669', // Emerald
  '#D97706', // Amber
  '#DC2626', // Crimson
  '#7C3AED', // Violet
  '#0891B2', // Cyan
] as const;

export function computeContactSheetLayout(
  itemCount: number,
  config: ContactSheetConfig
): ContactSheetLayout {
  const safeCount = Math.max(0, Math.floor(itemCount));
  const columns = Math.max(1, Math.min(8, Math.round(config.columns || 4)));
  const rows = safeCount === 0 ? 1 : Math.ceil(safeCount / columns);
  const gap = Math.max(4, Math.min(64, Math.round(config.gap || 16)));
  const padding = Math.max(12, Math.min(120, Math.round(config.padding || 32)));
  const cellWidth = Math.max(120, Math.min(800, Math.round(config.cellWidth || 320)));
  const cellHeight = Math.max(100, Math.min(800, Math.round(config.cellHeight || 260)));

  const hasTitle = Boolean(config.title.trim() || config.subtitle.trim());
  const headerHeight = hasTitle ? 68 : 0;
  const captionHeight =
    config.showFilenames && config.showMetadata
      ? 48
      : config.showFilenames || config.showMetadata
        ? 28
        : 0;
  const imageBoxHeight = Math.max(60, cellHeight - captionHeight);

  const canvasWidth = padding * 2 + columns * cellWidth + Math.max(0, columns - 1) * gap;
  const canvasHeight =
    padding * 2 + headerHeight + rows * cellHeight + Math.max(0, rows - 1) * gap;

  const cells: ContactSheetCellLayout[] = [];
  for (let i = 0; i < safeCount; i++) {
    const col = i % columns;
    const row = Math.floor(i / columns);
    cells.push({
      index: i,
      x: padding + col * (cellWidth + gap),
      y: padding + headerHeight + row * (cellHeight + gap),
      width: cellWidth,
      height: cellHeight,
      imageBoxHeight,
    });
  }

  return {
    columns,
    rows,
    canvasWidth,
    canvasHeight,
    headerHeight,
    cells,
  };
}

export function computeContainDrawRect(
  sourceWidth: number,
  sourceHeight: number,
  boxX: number,
  boxY: number,
  boxWidth: number,
  boxHeight: number
): { x: number; y: number; width: number; height: number } {
  const sw = sourceWidth > 0 ? sourceWidth : 1;
  const sh = sourceHeight > 0 ? sourceHeight : 1;
  const scale = Math.min(boxWidth / sw, boxHeight / sh);
  const width = Math.max(1, Math.round(sw * scale));
  const height = Math.max(1, Math.round(sh * scale));
  const x = Math.round(boxX + (boxWidth - width) / 2);
  const y = Math.round(boxY + (boxHeight - height) / 2);
  return { x, y, width, height };
}

export interface ComparePairDelta {
  pixelCountA: number;
  pixelCountB: number;
  resolutionWinner: 'A' | 'B' | 'tie';
  resolutionLabel: string;
  sizeWinner: 'A' | 'B' | 'tie';
  sizeDeltaLabel: string;
  sameAspect: boolean;
}

export function summarizeComparePair(
  a: Pick<FolderGalleryItem, 'width' | 'height' | 'sizeBytes'>,
  b: Pick<FolderGalleryItem, 'width' | 'height' | 'sizeBytes'>
): ComparePairDelta {
  const pixelCountA = Math.max(0, (a.width || 0) * (a.height || 0));
  const pixelCountB = Math.max(0, (b.width || 0) * (b.height || 0));

  let resolutionWinner: 'A' | 'B' | 'tie' = 'tie';
  let resolutionLabel = 'Same resolution';
  if (pixelCountA > pixelCountB && pixelCountB > 0) {
    resolutionWinner = 'A';
    const pct = Math.round(((pixelCountA - pixelCountB) / pixelCountB) * 100);
    resolutionLabel = `A has +${pct}% pixels`;
  } else if (pixelCountB > pixelCountA && pixelCountA > 0) {
    resolutionWinner = 'B';
    const pct = Math.round(((pixelCountB - pixelCountA) / pixelCountA) * 100);
    resolutionLabel = `B has +${pct}% pixels`;
  }

  const sizeA = Math.max(0, a.sizeBytes || 0);
  const sizeB = Math.max(0, b.sizeBytes || 0);
  let sizeWinner: 'A' | 'B' | 'tie' = 'tie';
  let sizeDeltaLabel = 'Same size';
  if (sizeA > sizeB) {
    sizeWinner = 'A';
    sizeDeltaLabel = `A is +${formatBytesCompact(sizeA - sizeB)}`;
  } else if (sizeB > sizeA) {
    sizeWinner = 'B';
    sizeDeltaLabel = `B is +${formatBytesCompact(sizeB - sizeA)}`;
  }

  const aspectA = a.height > 0 ? a.width / a.height : 0;
  const aspectB = b.height > 0 ? b.width / b.height : 0;
  const sameAspect = aspectA > 0 && aspectB > 0 ? Math.abs(aspectA - aspectB) < 0.03 : false;

  return {
    pixelCountA,
    pixelCountB,
    resolutionWinner,
    resolutionLabel,
    sizeWinner,
    sizeDeltaLabel,
    sameAspect,
  };
}

export function truncateCanvasLabel(text: string, maxChars = 28): string {
  const clean = String(text || '').trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(4, maxChars - 1))}…`;
}
