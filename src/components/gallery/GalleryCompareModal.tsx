'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, Columns2, SlidersHorizontal, X } from 'lucide-react';
import type { FolderGalleryItem } from '@/utils/gallery/folderGalleryLogic';
import { formatGalleryDate, formatMegapixels } from '@/utils/gallery/folderGalleryLogic';
import { formatBytesCompact } from '@/utils/editor/imageTransformLogic';
import { summarizeComparePair } from '@/utils/gallery/galleryCompareLogic';

interface GalleryCompareModalProps {
  isOpen: boolean;
  items: FolderGalleryItem[];
  onClose: () => void;
}

/**
 * Static, distraction-free side-by-side & split-wipe image comparator
 * supporting mouse and touch pointer dragging across dark and light themes.
 */
export const GalleryCompareModal: React.FC<GalleryCompareModalProps> = ({
  isOpen,
  items,
  onClose,
}) => {
  const [mode, setMode] = useState<'side-by-side' | 'wipe'>('side-by-side');
  const [splitPct, setSplitPct] = useState<number>(50);
  const [indexA, setIndexA] = useState<number>(0);
  const [indexB, setIndexB] = useState<number>(1);
  const wipeContainerRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<boolean>(false);

  const safeA = items[Math.min(indexA, Math.max(0, items.length - 1))] || null;
  const safeB =
    items[Math.min(indexB, Math.max(0, items.length - 1))] ||
    items[0] ||
    null;

  const delta = useMemo(
    () => (safeA && safeB ? summarizeComparePair(safeA, safeB) : null),
    [safeA, safeB]
  );

  if (!isOpen || items.length < 2 || !safeA || !safeB) return null;

  const updateSplitFromClientX = (clientX: number) => {
    const el = wipeContainerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPct(Math.max(4, Math.min(96, pct)));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Compare Images Side by Side"
      data-testid="gallery-compare-modal"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl max-h-[92vh] flex flex-col fv-surface border border-[#E2E2DF] dark:border-white/[0.1] rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header className="px-4 py-3 border-b border-[#E2E2DF] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6]">
              Compare Images
            </h2>
            <div className="inline-flex p-0.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => setMode('side-by-side')}
                data-testid="compare-mode-side"
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                  mode === 'side-by-side'
                    ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                    : 'text-zinc-500 hover:text-[#111113] dark:hover:text-zinc-200'
                }`}
              >
                <Columns2 className="w-3.5 h-3.5" />
                <span>Side by Side</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('wipe')}
                data-testid="compare-mode-wipe"
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                  mode === 'wipe'
                    ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                    : 'text-zinc-500 hover:text-[#111113] dark:hover:text-zinc-200'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Split Wipe</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setIndexA(indexB);
                setIndexB(indexA);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs font-medium text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500 cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Swap A/B</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close image comparison"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-zinc-500 hover:text-[#111113] dark:hover:text-white hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Slot Pickers */}
        <div className="px-4 py-2.5 border-b border-[#E2E2DF]/70 dark:border-white/[0.06] bg-[#F6F6F4]/70 dark:bg-white/[0.02] grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs shrink-0">
          <label className="flex items-center gap-2 min-w-0">
            <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white font-mono text-[10px] font-bold shrink-0">
              A
            </span>
            <select
              aria-label="Select image A"
              value={indexA}
              onChange={(e) => setIndexA(Number(e.target.value))}
              className="flex-1 min-w-0 h-8 px-2 rounded-lg bg-white dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-[#111113] dark:text-[#F4F4F6] cursor-pointer"
            >
              {items.map((it, idx) => (
                <option key={it.id} value={idx}>
                  {it.filename} ({it.width}×{it.height})
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 min-w-0">
            <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white font-mono text-[10px] font-bold shrink-0">
              B
            </span>
            <select
              aria-label="Select image B"
              value={indexB}
              onChange={(e) => setIndexB(Number(e.target.value))}
              className="flex-1 min-w-0 h-8 px-2 rounded-lg bg-white dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-[#111113] dark:text-[#F4F4F6] cursor-pointer"
            >
              {items.map((it, idx) => (
                <option key={it.id} value={idx}>
                  {it.filename} ({it.width}×{it.height})
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Comparison Viewport */}
        <div className="flex-1 overflow-auto p-3 sm:p-4 bg-[#EEEEEC] dark:bg-[#09090B]">
          {mode === 'side-by-side' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 h-full min-h-[300px]">
              {[
                { label: 'A', badge: 'bg-blue-600', item: safeA },
                { label: 'B', badge: 'bg-emerald-600', item: safeB },
              ].map(({ label, badge, item }) => (
                <div
                  key={label}
                  className="rounded-xl overflow-hidden bg-white dark:bg-[#121216] border border-[#E2E2DF] dark:border-white/[0.08] flex flex-col"
                >
                  <div className="flex-1 min-h-[220px] max-h-[55vh] flex items-center justify-center p-2 bg-[#F6F6F4] dark:bg-[#09090B]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.previewUrl}
                      alt={item.filename}
                      className="max-w-full max-h-full object-contain"
                    />
                  </div>
                  <div className="px-3 py-2 border-t border-[#E2E2DF] dark:border-white/[0.06] flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className={`px-1.5 py-0.5 rounded text-white font-mono text-[10px] font-bold ${badge}`}>
                        {label}
                      </span>
                      <span className="truncate font-medium text-[#111113] dark:text-[#F4F4F6]">
                        {item.filename}
                      </span>
                    </div>
                    <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400 whitespace-nowrap shrink-0">
                      {item.width}×{item.height} · {formatBytesCompact(item.sizeBytes)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <div
                ref={wipeContainerRef}
                data-testid="compare-wipe-stage"
                className="relative w-full max-w-4xl h-[52vh] min-h-[280px] rounded-xl overflow-hidden border border-[#E2E2DF] dark:border-white/[0.1] bg-black select-none touch-none cursor-ew-resize"
                onPointerDown={(e) => {
                  draggingRef.current = true;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  updateSplitFromClientX(e.clientX);
                }}
                onPointerMove={(e) => {
                  if (!draggingRef.current) return;
                  updateSplitFromClientX(e.clientX);
                }}
                onPointerUp={() => {
                  draggingRef.current = false;
                }}
                onPointerCancel={() => {
                  draggingRef.current = false;
                }}
              >
                {/* Base image B */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={safeB.previewUrl}
                  alt={safeB.filename}
                  draggable={false}
                  className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                />
                {/* Clipped image A */}
                <div
                  className="absolute inset-0 overflow-hidden pointer-events-none"
                  style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={safeA.previewUrl}
                    alt={safeA.filename}
                    draggable={false}
                    className="w-full h-full object-contain"
                  />
                </div>
                {/* Divider handle */}
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.65)] pointer-events-none"
                  style={{ left: `${splitPct}%` }}
                >
                  <div className="w-8 h-8 -ml-4 rounded-full bg-white text-[#111113] border border-zinc-300 shadow-lg flex items-center justify-center absolute top-1/2 -translate-y-1/2">
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                  </div>
                </div>
                <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-blue-600/90 text-white text-[10px] font-mono font-bold pointer-events-none">
                  A · {Math.round(splitPct)}%
                </span>
                <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-emerald-600/90 text-white text-[10px] font-mono font-bold pointer-events-none">
                  B · {Math.round(100 - splitPct)}%
                </span>
              </div>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                Drag across the frame to wipe between A and B.
              </p>
            </div>
          )}
        </div>

        {/* Comparison Delta Footer */}
        {delta && (
          <footer className="px-4 py-2.5 border-t border-[#E2E2DF] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-600 dark:text-zinc-300 shrink-0">
            <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
              <span>{delta.resolutionLabel}</span>
              <span>·</span>
              <span>{delta.sizeDeltaLabel}</span>
              <span>·</span>
              <span>{delta.sameAspect ? 'Matching aspect' : 'Different aspect ratios'}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
              <span>A: {formatMegapixels(safeA.width, safeA.height)} · {formatGalleryDate(safeA.lastModified)}</span>
              <span>B: {formatMegapixels(safeB.width, safeB.height)} · {formatGalleryDate(safeB.lastModified)}</span>
            </div>
          </footer>
        )}
      </div>
    </div>
  );
};
