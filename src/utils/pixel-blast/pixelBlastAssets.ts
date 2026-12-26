'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface PixelBlastImageItem {
  id: string;
  deckId?: string;
  title: string;
  sourceLabel: string;
  sourceKind: 'curated' | 'capture' | 'tray' | 'upload';
  url: string;
  thumbnailUrl?: string;
  filename: string;
  width?: number;
  height?: number;
}

export const PIXEL_BLAST_CURATED_IMAGES: PixelBlastImageItem[] = [];

