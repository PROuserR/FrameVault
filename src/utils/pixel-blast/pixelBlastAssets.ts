'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import cyberRooftopImg from '@/assets/images/pb_cyber_rooftop_1798210970537.jpg';
import alpineMirrorImg from '@/assets/images/pb_alpine_mirror_1798210971245.jpg';
import botanicalGlasshouseImg from '@/assets/images/pb_botanical_glasshouse_1798210971334.jpg';
import orbitalHorizonImg from '@/assets/images/pb_orbital_horizon_1798210973160.jpg';

export interface PixelBlastImageItem {
  id: string;
  title: string;
  sourceLabel: string;
  sourceKind: 'curated' | 'capture' | 'tray' | 'upload';
  url: string;
  thumbnailUrl?: string;
  filename: string;
  width?: number;
  height?: number;
}

export const PIXEL_BLAST_CURATED_IMAGES: PixelBlastImageItem[] = [
  {
    id: 'pb-cyber-rooftop',
    title: 'Tokyo Rooftop Night',
    sourceLabel: 'Curated Arcade',
    sourceKind: 'curated',
    url: cyberRooftopImg.src,
    thumbnailUrl: cyberRooftopImg.src,
    filename: 'tokyo_rooftop_night.jpg',
    width: 1024,
    height: 1024,
  },
  {
    id: 'pb-alpine-mirror',
    title: 'Alpine Mirror Lake',
    sourceLabel: 'Curated Arcade',
    sourceKind: 'curated',
    url: alpineMirrorImg.src,
    thumbnailUrl: alpineMirrorImg.src,
    filename: 'alpine_mirror_lake.jpg',
    width: 1024,
    height: 1024,
  },
  {
    id: 'pb-botanical-glasshouse',
    title: 'Botanical Glasshouse',
    sourceLabel: 'Curated Arcade',
    sourceKind: 'curated',
    url: botanicalGlasshouseImg.src,
    thumbnailUrl: botanicalGlasshouseImg.src,
    filename: 'botanical_glasshouse.jpg',
    width: 1024,
    height: 1024,
  },
  {
    id: 'pb-orbital-horizon',
    title: 'Orbital Horizon',
    sourceLabel: 'Curated Arcade',
    sourceKind: 'curated',
    url: orbitalHorizonImg.src,
    thumbnailUrl: orbitalHorizonImg.src,
    filename: 'orbital_horizon.jpg',
    width: 1024,
    height: 1024,
  },
];
