'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  BookmarkCheck,
  Check,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  BatchExportPreset,
  NAMING_TEMPLATE_TOKENS,
  deleteBatchExportPreset,
  formatPresetSummary,
  previewPresetFilename,
} from '@/utils/editor/batchExportPresets';
import type { OutputFormat, ResizeFit, ResizeMode } from '@/utils/editor/imageTransformLogic';
import type { ResetSettingsScope } from '@/utils/settings/settingsConfigLogic';

export interface ExportPresetDraft {
  id?: string;
  name: string;
  outputFormat: OutputFormat;
  quality: number;
  resizeMode: ResizeMode;
  width: number;
  height: number;
  maxEdge: number;
  percent: number;
  lockAspect: boolean;
  fit: ResizeFit;
  namingTemplate: string;
  preserveSubfolders: boolean;
}

export function emptyExportDraft(preset?: BatchExportPreset | null): ExportPresetDraft {
  if (!preset) {
    return {
      name: '',
      outputFormat: 'webp',
      quality: 88,
      resizeMode: 'maxEdge',
      width: 1920,
      height: 1080,
      maxEdge: 1600,
      percent: 100,
      lockAspect: true,
      fit: 'cover',
      namingTemplate: '{index3}_{name}_{w}x{h}',
      preserveSubfolders: true,
    };
  }
  return {
    id: preset.isBuiltIn ? undefined : preset.id,
    name: preset.isBuiltIn ? `${preset.name} (Custom)` : preset.name,
    outputFormat: preset.outputFormat,
    quality: preset.quality,
    resizeMode: preset.resize.mode,
    width: preset.resize.width,
    height: preset.resize.height,
    maxEdge: preset.resize.maxEdge,
    percent: preset.resize.percent,
    lockAspect: preset.resize.lockAspect,
    fit: preset.resize.fit,
    namingTemplate: preset.namingTemplate,
    preserveSubfolders: preset.preserveSubfolders,
  };
}

export interface SettingsExportPresetsSectionProps {
  isEditingPreset: boolean;
  setIsEditingPreset: React.Dispatch<React.SetStateAction<boolean>>;
  presetDraft: ExportPresetDraft;
  setPresetDraft: React.Dispatch<React.SetStateAction<ExportPresetDraft>>;
  presetError: string | null;
  setPresetError: React.Dispatch<React.SetStateAction<string | null>>;
  presetDraftPreview: string;
  exportPresets: BatchExportPreset[];
  activeExportPreset: BatchExportPreset | null;
  handleSaveExportDraft: (e: React.FormEvent) => void;
  handleApplyExportPreset: (preset: BatchExportPreset) => void;
  handleSelectiveReset: (scope: ResetSettingsScope) => void;
  setStorageVersion: React.Dispatch<React.SetStateAction<number>>;
  onNotify?: (msg: string) => void;
}

export const SettingsExportPresetsSection: React.FC<SettingsExportPresetsSectionProps> = ({
  isEditingPreset,
  setIsEditingPreset,
  presetDraft,
  setPresetDraft,
  presetError,
  setPresetError,
  presetDraftPreview,
  exportPresets,
  activeExportPreset,
  handleSaveExportDraft,
  handleApplyExportPreset,
  handleSelectiveReset,
  setStorageVersion,
  onNotify,
}) => {
  return (
    <section
      id="settings-section-export-presets"
      aria-labelledby="settings-heading-export-presets"
      className="fv-surface rounded-2xl p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--fv-border)]">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <BookmarkCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <h2
              id="settings-heading-export-presets"
              className="font-display text-base sm:text-lg font-bold text-[#111113] dark:text-[#F4F4F6]"
            >
              Batch Export Presets
            </h2>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Active presets automatically sync output format, encoding quality, resize dimensions, and file naming templates across studios.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isEditingPreset && (
            <button
              type="button"
              onClick={() => {
                setPresetError(null);
                setPresetDraft(emptyExportDraft());
                setIsEditingPreset(true);
              }}
              className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Export Preset</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => handleSelectiveReset('presets')}
            className="h-8 px-3 rounded-lg border border-[var(--fv-border)] text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restore Defaults</span>
          </button>
        </div>
      </div>

      {isEditingPreset ? (
        <form onSubmit={handleSaveExportDraft} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="settings-preset-name"
                className="block font-semibold text-[#111113] dark:text-zinc-200 mb-1"
              >
                Preset Name
              </label>
              <input
                id="settings-preset-name"
                type="text"
                value={presetDraft.name}
                onChange={(e) => setPresetDraft((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g. Client Proof WebP 2K"
                className="w-full h-9 px-3 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label
                htmlFor="settings-preset-format"
                className="block font-semibold text-[#111113] dark:text-zinc-200 mb-1"
              >
                Output Format
              </label>
              <select
                id="settings-preset-format"
                value={presetDraft.outputFormat}
                onChange={(e) =>
                  setPresetDraft((p) => ({
                    ...p,
                    outputFormat: e.target.value as OutputFormat,
                  }))
                }
                className="w-full h-9 px-3 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="keep">Keep Original</option>
                <option value="webp">WebP</option>
                <option value="jpeg">JPEG</option>
                <option value="png">PNG (Lossless)</option>
              </select>
            </div>
          </div>

          {presetDraft.outputFormat !== 'png' && (
            <div className="space-y-1.5 max-w-md">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#111113] dark:text-zinc-200">
                  Encoding Quality
                </span>
                <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                  {presetDraft.quality}%
                </span>
              </div>
              <input
                type="range"
                aria-label="Export preset quality"
                min={50}
                max={100}
                value={presetDraft.quality}
                onChange={(e) =>
                  setPresetDraft((p) => ({ ...p, quality: Number(e.target.value) }))
                }
                className="w-full accent-blue-600 cursor-pointer"
              />
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[var(--fv-border)]">
            <div className="space-y-2.5">
              <div className="font-semibold text-[#111113] dark:text-zinc-200">
                Resize Mode
              </div>
              <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)]">
                {(
                  [
                    { id: 'original', label: 'Original' },
                    { id: 'maxEdge', label: 'Max Edge' },
                    { id: 'exact', label: 'Exact W×H' },
                    { id: 'percent', label: 'Scale %' },
                  ] as { id: ResizeMode; label: string }[]
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPresetDraft((p) => ({ ...p, resizeMode: m.id }))}
                    className={`py-1.5 px-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                      presetDraft.resizeMode === m.id
                        ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {presetDraft.resizeMode === 'maxEdge' && (
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="settings-preset-maxedge" className="text-zinc-600 dark:text-zinc-400">
                    Longest Side (px)
                  </label>
                  <input
                    id="settings-preset-maxedge"
                    type="number"
                    min={32}
                    max={12000}
                    value={presetDraft.maxEdge}
                    onChange={(e) =>
                      setPresetDraft((p) => ({
                        ...p,
                        maxEdge: Math.max(32, Number(e.target.value) || 32),
                      }))
                    }
                    className="w-28 h-8 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] font-mono text-right"
                  />
                </div>
              )}

              {presetDraft.resizeMode === 'exact' && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    aria-label="Exact width pixels"
                    min={1}
                    max={12000}
                    value={presetDraft.width}
                    onChange={(e) =>
                      setPresetDraft((p) => ({ ...p, width: Math.max(1, Number(e.target.value) || 1) }))
                    }
                    className="h-8 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] font-mono"
                  />
                  <input
                    type="number"
                    aria-label="Exact height pixels"
                    min={1}
                    max={12000}
                    value={presetDraft.height}
                    onChange={(e) =>
                      setPresetDraft((p) => ({ ...p, height: Math.max(1, Number(e.target.value) || 1) }))
                    }
                    className="h-8 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] font-mono"
                  />
                </div>
              )}

              {presetDraft.resizeMode === 'percent' && (
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="settings-preset-percent" className="text-zinc-600 dark:text-zinc-400">
                    Scale Percentage
                  </label>
                  <input
                    id="settings-preset-percent"
                    type="number"
                    min={10}
                    max={400}
                    value={presetDraft.percent}
                    onChange={(e) =>
                      setPresetDraft((p) => ({
                        ...p,
                        percent: Math.max(10, Math.min(400, Number(e.target.value) || 100)),
                      }))
                    }
                    className="w-28 h-8 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] font-mono text-right"
                  />
                </div>
              )}
            </div>

            <div className="space-y-2">
              <label
                htmlFor="settings-preset-naming"
                className="block font-semibold text-[#111113] dark:text-zinc-200"
              >
                Naming Template
              </label>
              <input
                id="settings-preset-naming"
                type="text"
                value={presetDraft.namingTemplate}
                onChange={(e) =>
                  setPresetDraft((p) => ({ ...p, namingTemplate: e.target.value }))
                }
                className="w-full h-9 px-3 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] font-mono text-xs"
              />
              <div className="flex flex-wrap gap-1">
                {NAMING_TEMPLATE_TOKENS.map((t) => (
                  <button
                    key={t.token}
                    type="button"
                    onClick={() =>
                      setPresetDraft((prev) => ({
                        ...prev,
                        namingTemplate: prev.namingTemplate
                          ? `${prev.namingTemplate}${prev.namingTemplate.endsWith('_') ? '' : '_'}${t.token}`
                          : t.token,
                      }))
                    }
                    className="px-2 py-0.5 rounded border border-[var(--fv-border)] bg-[#F6F6F4] dark:bg-[#09090B] font-mono text-[10px] text-zinc-600 dark:text-zinc-300 cursor-pointer"
                  >
                    +{t.label}
                  </button>
                ))}
              </div>
              <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate">
                Preview: <span className="text-blue-600 dark:text-blue-400">{presetDraftPreview}</span>
              </div>
              <label className="flex items-center gap-2 text-zinc-600 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={presetDraft.preserveSubfolders}
                  onChange={(e) =>
                    setPresetDraft((p) => ({ ...p, preserveSubfolders: e.target.checked }))
                  }
                  className="rounded accent-blue-600"
                />
                <span>Preserve folder hierarchy inside exports</span>
              </label>
            </div>
          </div>

          {presetError && (
            <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">{presetError}</p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setIsEditingPreset(false);
                setPresetError(null);
              }}
              className="h-8 px-3 rounded-lg border border-[var(--fv-border)] text-xs font-semibold text-zinc-600 dark:text-zinc-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-8 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
            >
              Save &amp; Apply Preset
            </button>
          </div>
        </form>
      ) : (
        <div className="divide-y divide-[var(--fv-border)] border border-[var(--fv-border)] rounded-xl overflow-hidden">
          {exportPresets.map((preset) => {
            const isActive = activeExportPreset?.id === preset.id;
            const sampleOut = previewPresetFilename(preset);
            return (
              <div
                key={preset.id}
                className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                  isActive ? 'bg-blue-600/[0.06]' : 'bg-transparent'
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-display font-bold text-[#111113] dark:text-[#F4F4F6] truncate">
                      {preset.name}
                    </span>
                    {isActive && (
                      <span className="font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                        · Active
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] font-mono text-zinc-600 dark:text-zinc-400">
                    {formatPresetSummary(preset)} · {sampleOut}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleApplyExportPreset(preset)}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-blue-600 text-white'
                        : 'border border-[var(--fv-border)] bg-[#F6F6F4] dark:bg-[#09090B] text-[#111113] dark:text-zinc-200 hover:border-blue-500/40'
                    }`}
                  >
                    {isActive && <Check className="w-3.5 h-3.5" />}
                    <span>{isActive ? 'Applied' : 'Apply'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPresetError(null);
                      setPresetDraft(emptyExportDraft(preset));
                      setIsEditingPreset(true);
                    }}
                    aria-label={`Edit preset ${preset.name}`}
                    className="w-8 h-8 rounded-lg border border-[var(--fv-border)] flex items-center justify-center text-zinc-500 hover:text-[#111113] dark:hover:text-white cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  {exportPresets.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        deleteBatchExportPreset(preset.id);
                        setStorageVersion((v) => v + 1);
                        onNotify?.(`Removed export preset "${preset.name}".`);
                      }}
                      aria-label={`Delete preset ${preset.name}`}
                      className="w-8 h-8 rounded-lg border border-[var(--fv-border)] flex items-center justify-center text-zinc-500 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
