'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  computeMiniFrameRect,
  FAMOUS_ASPECT_CATEGORIES,
  type FamousAspectCategory,
  type FamousAspectPreset,
  filterFamousAspectPresets,
  getFamousPresetDimensions,
} from '@/utils/image-gen/famousAspectPresets';

interface FamousAspectPresetPickerProps {
  mode: 'gen' | 'export';
  activeWidth: number;
  activeHeight: number;
  activePresetId?: string | null;
  onSelectPreset: (preset: FamousAspectPreset) => void;
  testIdPrefix?: string;
}

export const FamousAspectPresetPicker: React.FC<FamousAspectPresetPickerProps> = ({
  mode,
  activeWidth,
  activeHeight,
  activePresetId,
  onSelectPreset,
  testIdPrefix = 'famous-aspect',
}) => {
  const [category, setCategory] = useState<FamousAspectCategory>('social');
  const presets = filterFamousAspectPresets(category);

  return (
    <div
      data-testid={`${testIdPrefix}-preset-bar`}
      className="space-y-2 pt-2 border-t border-[#E2E2DF] dark:border-white/[0.06]"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 whitespace-nowrap shrink-0">
          Formats
        </span>
        <div
          role="tablist"
          aria-label="Famous aspect ratio categories"
          className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#EEEEEC] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08]"
        >
          {FAMOUS_ASPECT_CATEGORIES.map((cat) => {
            const isActive = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                data-testid={`${testIdPrefix}-cat-${cat.id}`}
                onClick={() => setCategory(cat.id)}
                className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-white dark:bg-[#22222A] text-[#111113] dark:text-white shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-zinc-200'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        {presets.map((preset) => {
          const dims = getFamousPresetDimensions(preset, mode);
          const isSelected = activePresetId
            ? activePresetId === preset.id
            : activeWidth === dims.width && activeHeight === dims.height;
          const frame = computeMiniFrameRect(dims.width, dims.height, 18, 13);

          return (
            <button
              key={preset.id}
              type="button"
              data-testid={`${testIdPrefix}-preset-${preset.id}`}
              aria-pressed={isSelected}
              title={`${preset.name} — ${preset.shortDesc} (${preset.ratioLabel}, ${dims.width}×${dims.height}px)`}
              onClick={() => onSelectPreset(preset)}
              className={`flex items-center gap-2 px-2 py-1.5 rounded-lg border text-left transition-colors cursor-pointer min-w-0 ${
                isSelected
                  ? 'border-blue-600 bg-blue-600/10 text-blue-700 dark:text-blue-300'
                  : 'border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4] dark:bg-[#09090B] text-[#111113] dark:text-zinc-200 hover:border-zinc-400 dark:hover:border-white/[0.18]'
              }`}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 18 18"
                aria-hidden="true"
                className="shrink-0"
              >
                <rect
                  x={frame.x}
                  y={frame.y}
                  width={frame.width}
                  height={frame.height}
                  rx="1.5"
                  fill="currentColor"
                  fillOpacity={isSelected ? '0.2' : '0.08'}
                  stroke="currentColor"
                  strokeWidth="1.25"
                />
              </svg>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-semibold leading-tight truncate">
                  {preset.name}
                </div>
                <div className="font-mono text-[10px] leading-tight text-zinc-500 dark:text-zinc-400 tabular-nums truncate">
                  {preset.ratioLabel} · {dims.width}×{dims.height}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
