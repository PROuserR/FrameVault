'use client';

import React from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FileArchive,
  FolderInput,
  FolderOpen,
  ImagePlus,
  Loader2,
  Sparkles,
  Square,
  Wand2,
} from 'lucide-react';
import {
  CAPTION_STYLES,
  type CaptionedImageResult,
  type CaptionStyle,
  buildCaptionsCsv,
  buildCaptionsJson,
  buildCaptionsMarkdown,
} from '@/utils/assistant/gemmaCaptionLogic';
import { triggerTextDownload } from '@/utils/scraper/downloader';

export interface GemmaCaptionInputPreview {
  id: string;
  filename: string;
  previewUrl: string;
}

export interface GemmaCaptionPanelProps {
  activeEngineLabel: string;
  captionSourceMode: 'select' | 'directory';
  setCaptionSourceMode: React.Dispatch<React.SetStateAction<'select' | 'directory'>>;
  selectedCaptionItems: GemmaCaptionInputPreview[];
  captionFileInputRef: React.RefObject<HTMLInputElement | null>;
  isCaptionDragging: boolean;
  setIsCaptionDragging: React.Dispatch<React.SetStateAction<boolean>>;
  dirPathInput: string;
  setDirPathInput: React.Dispatch<React.SetStateAction<string>>;
  dirRecursive: boolean;
  setDirRecursive: React.Dispatch<React.SetStateAction<boolean>>;
  writeSidecars: boolean;
  setWriteSidecars: React.Dispatch<React.SetStateAction<boolean>>;
  captionStyle: CaptionStyle;
  setCaptionStyle: React.Dispatch<React.SetStateAction<CaptionStyle>>;
  customCaptionFocus: string;
  setCustomCaptionFocus: React.Dispatch<React.SetStateAction<string>>;
  isCaptioning: boolean;
  captionAbortRef: React.MutableRefObject<AbortController | null>;
  captionError: string | null;
  captionProgress: { done: number; total: number; label: string };
  captionResults: CaptionedImageResult[];
  successfulCaptionCount: number;
  scannedDirRoot: string;
  previewUrlById: Record<string, string>;
  copiedId: string | null;
  isExportingZip: boolean;
  onAddCaptionFiles: (files: FileList | File[]) => void;
  onClearCaptionQueue: () => void;
  onLoadSampleBatch: () => void;
  onRunDirectoryCaptions: () => void;
  onRunSelectedCaptions: () => void;
  onExportZip: () => void;
  onCopyText: (text: string, id: string) => void;
  onUpdateResultText: (
    id: string,
    field: 'caption' | 'detailedDescription',
    value: string
  ) => void;
}

export const GemmaCaptionPanel: React.FC<GemmaCaptionPanelProps> = ({
  activeEngineLabel,
  captionSourceMode,
  setCaptionSourceMode,
  selectedCaptionItems,
  captionFileInputRef,
  isCaptionDragging,
  setIsCaptionDragging,
  dirPathInput,
  setDirPathInput,
  dirRecursive,
  setDirRecursive,
  writeSidecars,
  setWriteSidecars,
  captionStyle,
  setCaptionStyle,
  customCaptionFocus,
  setCustomCaptionFocus,
  isCaptioning,
  captionAbortRef,
  captionError,
  captionProgress,
  captionResults,
  successfulCaptionCount,
  scannedDirRoot,
  previewUrlById,
  copiedId,
  isExportingZip,
  onAddCaptionFiles,
  onClearCaptionQueue,
  onLoadSampleBatch,
  onRunDirectoryCaptions,
  onRunSelectedCaptions,
  onExportZip,
  onCopyText,
  onUpdateResultText,
}) => {
  return (
    <div className="space-y-5">
      <section className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setCaptionSourceMode('select')}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                captionSourceMode === 'select'
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-[#EEEEEC] dark:bg-[#18181D] text-zinc-700 dark:text-zinc-200 border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500'
              }`}
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>Select Multiple Images</span>
            </button>
            <button
              type="button"
              onClick={() => setCaptionSourceMode('directory')}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                captionSourceMode === 'directory'
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-[#EEEEEC] dark:bg-[#18181D] text-zinc-700 dark:text-zinc-200 border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500'
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Directory Path (Server Disk)</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onLoadSampleBatch}
            disabled={isCaptioning}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500 text-zinc-800 dark:text-zinc-200 rounded-lg text-xs font-semibold transition-colors cursor-pointer self-start sm:self-auto"
          >
            <Wand2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>Load 6 Sample Portraits</span>
          </button>
        </div>

        {captionSourceMode === 'select' ? (
          <div className="space-y-4">
            <input
              ref={captionFileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) onAddCaptionFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsCaptionDragging(true);
              }}
              onDragLeave={() => setIsCaptionDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsCaptionDragging(false);
                if (e.dataTransfer.files?.length) onAddCaptionFiles(e.dataTransfer.files);
              }}
              onClick={() => captionFileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  captionFileInputRef.current?.click();
                }
              }}
              className={`border-2 border-dashed rounded-xl p-6 text-center transition-colors cursor-pointer ${
                isCaptionDragging
                  ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-950/20'
                  : 'border-[#E2E2DF] dark:border-white/[0.12] hover:border-blue-500 bg-[#F6F6F4] dark:bg-[#09090B]'
              }`}
            >
              <ImagePlus className="w-7 h-7 mx-auto text-blue-600 dark:text-blue-400 mb-2" />
              <p className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Click to select multiple images or drag &amp; drop them here
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                Supports JPG, PNG, WebP, AVIF · Up to 120 images per batch
              </p>
            </div>

            {selectedCaptionItems.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-zinc-800 dark:text-zinc-200 font-mono tabular-nums">
                    {selectedCaptionItems.length} image(s) queued
                  </span>
                  <button
                    type="button"
                    onClick={onClearCaptionQueue}
                    className="text-rose-600 dark:text-rose-400 hover:underline font-medium cursor-pointer"
                  >
                    Clear Queue
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {selectedCaptionItems.slice(0, 18).map((item) => (
                    <div
                      key={item.id}
                      className="relative w-14 h-14 rounded-lg overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900"
                      title={item.filename}
                    >
                      <img
                        src={item.previewUrl}
                        alt={item.filename}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ))}
                  {selectedCaptionItems.length > 18 && (
                    <div className="w-14 h-14 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 flex items-center justify-center text-xs font-mono font-semibold text-zinc-600 dark:text-zinc-300">
                      +{selectedCaptionItems.length - 18}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <FolderInput className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  aria-label="Directory path on server disk"
                  placeholder="e.g. ./public/samples/humans or /path/to/photos"
                  value={dirPathInput}
                  onChange={(e) => setDirPathInput(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] rounded-lg text-xs sm:text-sm font-mono text-zinc-950 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <button
                type="button"
                onClick={() => setDirPathInput('./public/samples/humans')}
                className="px-3.5 py-2.5 bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500 text-zinc-800 dark:text-zinc-200 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                Fill sample folder
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-5 text-xs text-zinc-600 dark:text-zinc-400">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={dirRecursive}
                  onChange={(e) => setDirRecursive(e.target.checked)}
                  className="rounded border-zinc-300 text-blue-600 focus:ring-blue-600"
                />
                <span>Scan nested subfolders recursively</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={writeSidecars}
                  onChange={(e) => setWriteSidecars(e.target.checked)}
                  className="rounded border-zinc-300 text-blue-600 focus:ring-blue-600"
                />
                <span>Write .txt sidecar caption files next to images on disk</span>
              </label>
            </div>
          </div>
        )}

        <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3.5 items-end">
          <div className="md:col-span-1 lg:col-span-4 space-y-1.5">
            <label
              htmlFor="gemma-caption-style"
              className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Caption Output Format
            </label>
            <select
              id="gemma-caption-style"
              value={captionStyle}
              onChange={(e) => setCaptionStyle(e.target.value as CaptionStyle)}
              disabled={isCaptioning}
              className="w-full px-3 py-2.5 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] rounded-lg text-xs sm:text-sm text-zinc-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {CAPTION_STYLES.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-1 lg:col-span-5 space-y-1.5">
            <label
              htmlFor="gemma-caption-focus"
              className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Optional Focus Instruction
            </label>
            <input
              id="gemma-caption-focus"
              type="text"
              placeholder="e.g. Mention outfit colors, facial expression, and lighting"
              value={customCaptionFocus}
              onChange={(e) => setCustomCaptionFocus(e.target.value)}
              disabled={isCaptioning}
              className="w-full px-3 py-2.5 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] rounded-lg text-xs sm:text-sm text-zinc-950 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="md:col-span-2 lg:col-span-3 flex items-center gap-2">
            {isCaptioning ? (
              <button
                type="button"
                onClick={() => captionAbortRef.current?.abort()}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Stop Batch</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={
                  captionSourceMode === 'directory'
                    ? onRunDirectoryCaptions
                    : onRunSelectedCaptions
                }
                disabled={
                  captionSourceMode === 'directory'
                    ? !dirPathInput.trim()
                    : selectedCaptionItems.length === 0
                }
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  {captionSourceMode === 'directory'
                    ? 'Scan & Auto-Caption'
                    : `Auto-Caption (${selectedCaptionItems.length})`}
                </span>
              </button>
            )}
          </div>
        </div>

        {captionError && (
          <div className="px-3.5 py-2.5 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200 text-xs sm:text-sm rounded-lg flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>{captionError}</span>
          </div>
        )}

        {isCaptioning && (
          <div className="p-3.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-zinc-800 dark:text-zinc-200 flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                <span>{captionProgress.label || 'Captioning...'}</span>
              </span>
              <span className="font-mono tabular-nums text-zinc-500">
                {captionProgress.done}/{captionProgress.total || '?'}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-blue-600 transition-all duration-300"
                style={{
                  width: `${
                    captionProgress.total > 0
                      ? Math.min(
                          100,
                          Math.round((captionProgress.done / captionProgress.total) * 100)
                        )
                      : 15
                  }%`,
                }}
              />
            </div>
          </div>
        )}
      </section>

      {captionResults.length > 0 && (
        <section className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-zinc-200 dark:border-zinc-800">
            <div>
              <h2 className="text-base font-display font-bold text-zinc-950 dark:text-white">
                Generated Image Descriptions
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums mt-0.5">
                {successfulCaptionCount} of {captionResults.length} images captioned · Edit any text below before exporting
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  triggerTextDownload(
                    buildCaptionsJson(captionResults, {
                      model: activeEngineLabel,
                      sourceLabel:
                        captionSourceMode === 'directory'
                          ? scannedDirRoot || dirPathInput
                          : 'Selected Images',
                      style: captionStyle,
                    }),
                    `gemma4_captions_${Date.now()}.json`,
                    'application/json'
                  )
                }
                className="flex items-center gap-1.5 px-3 py-1.5 bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 rounded-lg text-xs font-medium cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>JSON</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  triggerTextDownload(
                    buildCaptionsCsv(captionResults),
                    `gemma4_captions_${Date.now()}.csv`,
                    'text/csv'
                  )
                }
                className="flex items-center gap-1.5 px-3 py-1.5 bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 rounded-lg text-xs font-medium cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  triggerTextDownload(
                    buildCaptionsMarkdown(captionResults, {
                      model: activeEngineLabel,
                      sourceLabel:
                        captionSourceMode === 'directory'
                          ? scannedDirRoot || dirPathInput
                          : 'Selected Images',
                    }),
                    `gemma4_captions_${Date.now()}.md`,
                    'text/markdown'
                  )
                }
                className="flex items-center gap-1.5 px-3 py-1.5 bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 rounded-lg text-xs font-medium cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Markdown</span>
              </button>
              <button
                type="button"
                onClick={onExportZip}
                disabled={isExportingZip}
                className="flex items-center gap-1.5 px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <FileArchive className="w-3.5 h-3.5" />
                <span>{isExportingZip ? 'Packaging...' : 'Export All (.ZIP)'}</span>
              </button>
            </div>
          </div>

          <div className="divide-y divide-[#E2E2DF] dark:divide-white/[0.06]">
            {captionResults.map((item) => {
              const thumb = previewUrlById[item.id];
              return (
                <div
                  key={item.id}
                  className="py-4 first:pt-1 last:pb-1 flex flex-col sm:flex-row gap-4 items-start"
                >
                  <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-lg overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 shrink-0">
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={item.filename}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xs text-zinc-400">
                        No preview
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0 w-full space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-semibold text-zinc-950 dark:text-white truncate font-mono">
                          {item.relativePath || item.filename}
                        </div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono tabular-nums mt-0.5">
                          {item.style} · {(item.durationMs / 1000).toFixed(1)}s
                          {item.setting ? ` · ${item.setting}` : ''}
                        </div>
                      </div>

                      {!item.error && (
                        <button
                          type="button"
                          onClick={() =>
                            onCopyText(
                              item.detailedDescription || item.caption,
                              item.id
                            )
                          }
                          className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-zinc-600 dark:text-zinc-300 bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500 rounded-md transition-colors cursor-pointer shrink-0"
                        >
                          {copiedId === item.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    {item.error ? (
                      <div className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                        Error: {item.error}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <input
                          type="text"
                          aria-label={`Caption for ${item.filename}`}
                          value={item.caption}
                          onChange={(e) =>
                            onUpdateResultText(item.id, 'caption', e.target.value)
                          }
                          className="w-full px-3 py-1.5 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] rounded-md text-xs sm:text-sm font-medium text-zinc-950 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                        {item.detailedDescription &&
                          item.detailedDescription !== item.caption && (
                            <textarea
                              rows={2}
                              aria-label={`Detailed description for ${item.filename}`}
                              value={item.detailedDescription}
                              onChange={(e) =>
                                onUpdateResultText(
                                  item.id,
                                  'detailedDescription',
                                  e.target.value
                                )
                              }
                              className="w-full px-3 py-1.5 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] rounded-md text-xs text-zinc-700 dark:text-zinc-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          )}
                        {(item.subjects.length > 0 || item.tags.length > 0) && (
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
                            {item.subjects.length > 0 && (
                              <span className="mr-3">
                                <strong className="text-zinc-700 dark:text-zinc-300">
                                  Subjects:
                                </strong>{' '}
                                {item.subjects.join(', ')}
                              </span>
                            )}
                            {item.tags.length > 0 && (
                              <span>
                                <strong className="text-zinc-700 dark:text-zinc-300">
                                  Tags:
                                </strong>{' '}
                                {item.tags.join(', ')}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
