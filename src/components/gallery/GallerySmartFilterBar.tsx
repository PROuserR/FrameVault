'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Calendar, HardDrive, RotateCcw, Tag } from 'lucide-react';
import {
  DATE_FILTER_PRESETS,
  SIZE_FILTER_PRESETS,
  type GalleryDatePreset,
  type GallerySizePreset,
  type SmartGalleryFilterState,
} from '@/utils/gallery/galleryToolsLogic';
import type { GalleryTagCount } from '@/utils/gallery/galleryMetadataStore';

interface GallerySmartFilterBarProps {
  state: SmartGalleryFilterState;
  availableTags: GalleryTagCount[];
  onChange: (next: SmartGalleryFilterState) => void;
  onReset: () => void;
}

/**
 * Compact expandable smart-filter drawer for filtering galleries by date range,
 * file size bucket, and multiple simultaneous tags.
 */
export const GallerySmartFilterBar: React.FC<GallerySmartFilterBarProps> = ({
  state,
  availableTags,
  onChange,
  onReset,
}) => {
  const toggleTag = (tag: string) => {
    const normalized = tag.trim().toLowerCase();
    const exists = state.tagFilters.some((t) => t.toLowerCase() === normalized);
    const nextTags = exists
      ? state.tagFilters.filter((t) => t.toLowerCase() !== normalized)
      : [...state.tagFilters, tag];
    onChange({ ...state, tagFilters: nextTags });
  };

  const hasAny =
    state.datePreset !== 'all' ||
    state.sizePreset !== 'all' ||
    state.tagFilters.length > 0 ||
    Boolean(state.dateFrom) ||
    Boolean(state.dateTo);

  return (
    <div
      data-testid="gallery-smart-filters-panel"
      className="px-3.5 py-3 bg-[#F6F6F4]/80 dark:bg-white/[0.02] border-t border-[#E2E2DF]/70 dark:border-white/[0.06] space-y-2.5 text-xs"
    >
      <div className="flex flex-wrap items-center gap-3">
        {/* Date Range */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
            <Calendar className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            Date
          </span>
          <select
            aria-label="Smart filter by date range"
            value={state.datePreset}
            onChange={(e) =>
              onChange({
                ...state,
                datePreset: e.target.value as GalleryDatePreset,
                ...(e.target.value !== 'custom' ? { dateFrom: '', dateTo: '' } : {}),
              })
            }
            className="h-8 px-2.5 rounded-lg bg-white dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
          >
            {DATE_FILTER_PRESETS.map((preset) => (
              <option key={preset.value} value={preset.value}>
                {preset.label}
              </option>
            ))}
          </select>

          {state.datePreset === 'custom' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="date"
                aria-label="Filter start date"
                value={state.dateFrom}
                onChange={(e) => onChange({ ...state, dateFrom: e.target.value })}
                className="h-8 px-2 rounded-lg bg-white dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <span className="text-zinc-400">to</span>
              <input
                type="date"
                aria-label="Filter end date"
                value={state.dateTo}
                onChange={(e) => onChange({ ...state, dateTo: e.target.value })}
                className="h-8 px-2 rounded-lg bg-white dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          )}
        </div>

        {/* File Size */}
        <div className="flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
            <HardDrive className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            Size
          </span>
          <select
            aria-label="Smart filter by file size"
            value={state.sizePreset}
            onChange={(e) =>
              onChange({ ...state, sizePreset: e.target.value as GallerySizePreset })
            }
            className="h-8 px-2.5 rounded-lg bg-white dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
          >
            {SIZE_FILTER_PRESETS.map((preset) => (
              <option key={preset.value} value={preset.value}>
                {preset.label}
              </option>
            ))}
          </select>
        </div>

        {hasAny && (
          <button
            type="button"
            onClick={onReset}
            className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Clear Smart Filters
          </button>
        )}
      </div>

      {/* Multi-Tag Filter Row */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 mr-0.5">
          <Tag className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          Tags (match all)
        </span>
        {availableTags.length === 0 ? (
          <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
            Add tags inside the viewer to filter here.
          </span>
        ) : (
          availableTags.map((entry) => {
            const active = state.tagFilters.some(
              (t) => t.toLowerCase() === entry.tag.toLowerCase()
            );
            return (
              <button
                key={entry.tag}
                type="button"
                aria-pressed={active}
                onClick={() => toggleTag(entry.tag)}
                className={`px-2 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white dark:bg-[#09090B] border-[#E2E2DF] dark:border-white/[0.1] text-zinc-700 dark:text-zinc-300 hover:border-blue-500/60'
                }`}
              >
                #{entry.tag}{' '}
                <span className={`font-mono tabular-nums ${active ? 'text-blue-100' : 'text-zinc-400'}`}>
                  {entry.count}
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};
