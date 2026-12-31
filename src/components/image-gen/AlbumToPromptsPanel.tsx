'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCode2,
  FolderOpen,
  ImagePlus,
  Layers,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ALBUM_PROMPT_STYLES,
  formatFinalPromptList,
  isSupportedAlbumImageFile,
  normalizeAlbumPromptStyle,
  sortAlbumEntriesNatural,
  summarizeAlbumPromptItems,
  type AlbumPromptExportFormat,
  type AlbumPromptItem,
  type AlbumPromptStyle,
} from '@/utils/image-gen/albumPromptLogic';
import { triggerBlobDownload, triggerTextDownload } from '@/utils/scraper/downloader';
import { ensureImageDataUrlInBrowser } from '@/utils/assistant/customLlmClient';
import type { GeneratedImageArtifact } from '@/utils/image-gen/localImageGenConfig';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';

interface AlbumToPromptsPanelProps {
  onNotify?: (message: string) => void;
  onSendToPromptBox?: (prompt: string, negativePrompt?: string) => void;
  onUseAsImg2ImgReference?: (dataUrl: string, prompt: string) => void;
  onStageInTray?: (targets: ScrapedImage[]) => void;
}

export const AlbumToPromptsPanel: React.FC<AlbumToPromptsPanelProps> = ({
  onNotify,
  onSendToPromptBox,
  onUseAsImg2ImgReference,
  onStageInTray,
}) => {
  const [items, setItems] = useState<AlbumPromptItem[]>([]);
  const [albumName, setAlbumName] = useState<string>('');
  const [promptStyle, setPromptStyle] = useState<AlbumPromptStyle>('detailed-gen');
  const [customGuidance, setCustomGuidance] = useState<string>('');
  const [sharedPrefix, setSharedPrefix] = useState<string>('');
  const [sharedSuffix, setSharedSuffix] = useState<string>('');
  const [engineChoice, setEngineChoice] = useState<'gemini' | 'gemma'>('gemini');
  const [serverDirInput, setServerDirInput] = useState<string>('');
  const [isScanningDir, setIsScanningDir] = useState<boolean>(false);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [progressText, setProgressText] = useState<string>('');
  const [panelError, setPanelError] = useState<string | null>(null);
  const [exportFormat, setExportFormat] = useState<AlbumPromptExportFormat>('double-newline');
  const [copiedAll, setCopiedAll] = useState<boolean>(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const summary = summarizeAlbumPromptItems(items);

  const handleAddFiles = async (fileList: FileList | File[]) => {
    const validFiles = Array.from(fileList).filter((f) => isSupportedAlbumImageFile(f));
    if (validFiles.length === 0) {
      setPanelError('Please select supported image files (PNG, JPG, WebP, AVIF).');
      return;
    }

    setPanelError(null);
    const loaded: AlbumPromptItem[] = [];

    for (let idx = 0; idx < validFiles.length; idx++) {
      const file = validFiles[idx];
      const previewUrl = URL.createObjectURL(file);
      loaded.push({
        id: `album-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        filename: file.name,
        relativePath: file.webkitRelativePath || file.name,
        previewUrl,
        objectUrlToRevoke: previewUrl,
        sizeBytes: file.size,
        status: 'pending',
        prompt: '',
      });
    }

    if (loaded.length > 0) {
      const firstPath = loaded[0].relativePath;
      const slashIdx = firstPath.indexOf('/');
      if (slashIdx > 0 && !albumName) {
        setAlbumName(firstPath.slice(0, slashIdx));
      }
      setItems((prev) => sortAlbumEntriesNatural([...prev, ...loaded]));
      onNotify?.(`Loaded ${loaded.length} image(s) into album prompt queue.`);
    }
  };

  const handleScanServerDirectory = async () => {
    const cleanPath = serverDirInput.trim();
    if (!cleanPath || isScanningDir) return;

    setIsScanningDir(true);
    setPanelError(null);
    setProgressText(`Scanning directory "${cleanPath}"...`);

    try {
      const resp = await fetch('/api/ai/album-prompts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceDir: cleanPath,
          limit: 120,
        }),
      });
      // We test scanning by inspecting response or dry run
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || `Directory scan failed (HTTP ${resp.status})`);
      }

      // If successful scan, load items for execution
      setAlbumName(cleanPath.split(/[/\\]/).pop() || cleanPath);
      onNotify?.(`Scanned server directory successfully.`);
    } catch (err: any) {
      setPanelError(err?.message || 'Could not scan server directory.');
    } finally {
      setIsScanningDir(false);
      setProgressText('');
    }
  };

  const handleStartRun = async () => {
    if (isRunning || items.length === 0) return;
    setIsRunning(true);
    setPanelError(null);
    setProgressText('Preparing album prompt pipeline...');

    const controller = new AbortController();
    abortRef.current = controller;

    // Reset pending/error items
    setItems((prev) =>
      prev.map((it) => (it.status === 'done' && it.prompt ? it : { ...it, status: 'pending', error: undefined }))
    );

    try {
      // Prepare client images payload
      const payloadImages = await Promise.all(
        items.map(async (item) => {
          let dataUrl = item.dataUrl;
          if (!dataUrl && item.previewUrl) {
            try {
              dataUrl = await ensureImageDataUrlInBrowser(item.previewUrl, 768);
            } catch {
              dataUrl = item.previewUrl;
            }
          }
          return {
            id: item.id,
            filename: item.filename,
            relativePath: item.relativePath,
            dataUrl,
          };
        })
      );

      const resp = await fetch('/api/ai/album-prompts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          images: payloadImages,
          style: promptStyle,
          customGuidance: customGuidance.trim(),
          prefix: sharedPrefix.trim(),
          suffix: sharedSuffix.trim(),
          engine: engineChoice,
        }),
        signal: controller.signal,
      });

      if (!resp.ok) {
        const errJson = await resp.json().catch(() => ({}));
        throw new Error(errJson?.error || `Album prompt pipeline HTTP ${resp.status}`);
      }

      if (!resp.body) {
        throw new Error('Streaming response body missing.');
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        if (controller.signal.aborted) break;
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) continue;
          let ev: any;
          try {
            ev = JSON.parse(line);
          } catch {
            continue;
          }

          if (ev.type === 'progress') {
            setProgressText(`Analyzing ${ev.current} of ${ev.total}: ${ev.filename}`);
          } else if (ev.type === 'item' && ev.result) {
            const res = ev.result;
            setItems((prev) =>
              prev.map((entry) =>
                entry.id === res.id
                  ? {
                      ...entry,
                      status: res.error ? 'error' : 'done',
                      prompt: res.prompt || '',
                      error: res.error,
                      engineLabel: res.engineLabel,
                      durationMs: res.durationMs,
                    }
                  : entry
              )
            );
          } else if (ev.type === 'error') {
            setPanelError(ev.error);
          }
        }
      }

      onNotify?.('Album prompt generation complete!');
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setPanelError(err?.message || 'Album prompt generation failed.');
      }
    } finally {
      abortRef.current = null;
      setIsRunning(false);
      setProgressText('');
    }
  };

  const handleCancelRun = () => {
    abortRef.current?.abort();
  };

  const handleCopyAll = async () => {
    const text = formatFinalPromptList(items, {
      format: exportFormat,
      albumName: albumName || 'Album Prompts',
      style: promptStyle,
    });
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 2000);
      onNotify?.('Copied full prompt list to clipboard!');
    } catch {
      onNotify?.('Failed to copy to clipboard.');
    }
  };

  const handleDownloadExport = () => {
    const text = formatFinalPromptList(items, {
      format: exportFormat,
      albumName: albumName || 'Album Prompts',
      style: promptStyle,
    });
    if (!text) return;
    const ext = exportFormat === 'json' ? 'json' : exportFormat === 'csv' ? 'csv' : 'txt';
    const filename = `${(albumName || 'album-prompts').toLowerCase().replace(/[^a-z0-9_-]+/g, '-')}-prompts.${ext}`;
    const mime = exportFormat === 'json' ? 'application/json' : exportFormat === 'csv' ? 'text/csv' : 'text/plain';
    triggerTextDownload(text, filename, mime);
    onNotify?.(`Downloaded prompts as ${filename}`);
  };

  const handleCopySingle = async (id: string, promptText: string) => {
    if (!promptText) return;
    try {
      await navigator.clipboard.writeText(promptText);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
      onNotify?.('Copied prompt to clipboard');
    } catch {
      onNotify?.('Failed to copy prompt');
    }
  };

  return (
    <div
      data-testid="album-to-prompts-panel"
      className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-4 sm:p-6 space-y-6"
    >
      {/* Header Info */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[#E2E2DF] dark:border-white/[0.08]">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Layers className="w-4 h-4" />
            </span>
            <h2 className="font-display text-base font-bold text-[#111113] dark:text-[#F4F4F6]">
              Album to Prompts Studio
            </h2>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Take a folder of images (album), generate a tailored generation prompt for each thumbnail, and export a ready-to-run prompt list.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) void handleAddFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={(el) => {
              folderInputRef.current = el;
              if (el) {
                el.setAttribute('webkitdirectory', '');
                el.setAttribute('directory', '');
              }
            }}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) void handleAddFiles(e.target.files);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            disabled={isRunning}
            onClick={() => fileInputRef.current?.click()}
            className="h-9 px-3 rounded-xl border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#09090B] hover:border-blue-500/40 text-xs font-semibold text-[#111113] dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>Select Images</span>
          </button>
          <button
            type="button"
            disabled={isRunning}
            onClick={() => folderInputRef.current?.click()}
            className="h-9 px-3 rounded-xl border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#09090B] hover:border-blue-500/40 text-xs font-semibold text-[#111113] dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <FolderOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>Pick Folder</span>
          </button>
          {items.length > 0 && !isRunning && (
            <button
              type="button"
              onClick={() => setItems([])}
              className="h-9 px-2.5 rounded-xl border border-[#E2E2DF] dark:border-white/[0.1] text-xs font-medium text-zinc-500 hover:text-red-500 cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Configuration Bar */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08]">
        {/* Style Preset */}
        <div className="space-y-1.5">
          <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
            Prompt Style Preset
          </label>
          <select
            value={promptStyle}
            disabled={isRunning}
            onChange={(e) => setPromptStyle(normalizeAlbumPromptStyle(e.target.value))}
            className="w-full h-9 px-2.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-1 focus:ring-blue-600"
          >
            {ALBUM_PROMPT_STYLES.map((st) => (
              <option key={st.id} value={st.id}>
                {st.label} — {st.shortDescription}
              </option>
            ))}
          </select>
        </div>

        {/* Engine selector */}
        <div className="space-y-1.5">
          <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
            Vision Inference Engine
          </label>
          <select
            value={engineChoice}
            disabled={isRunning}
            onChange={(e) => setEngineChoice(e.target.value === 'gemma' ? 'gemma' : 'gemini')}
            className="w-full h-9 px-2.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-1 focus:ring-blue-600"
          >
            <option value="gemini">Online Gemini Vision (Fast &amp; Accurate)</option>
            <option value="gemma">Local Gemma 4 E2B (Offline / On-Device)</option>
          </select>
        </div>

        {/* Album Label / Optional Name */}
        <div className="space-y-1.5">
          <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
            Album Title
          </label>
          <input
            type="text"
            value={albumName}
            disabled={isRunning}
            onChange={(e) => setAlbumName(e.target.value)}
            placeholder="e.g. Lookbook Autumn 2026"
            className="w-full h-9 px-2.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-1 focus:ring-blue-600"
          />
        </div>
      </div>

      {/* Advanced Affixes & Custom Guidance */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="space-y-1">
          <label className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Global Prefix
          </label>
          <input
            type="text"
            disabled={isRunning}
            value={sharedPrefix}
            onChange={(e) => setSharedPrefix(e.target.value)}
            placeholder="e.g. 35mm editorial photograph,"
            className="w-full h-8 px-2.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] text-xs text-[#111113] dark:text-[#F4F4F6]"
          />
        </div>
        <div className="space-y-1">
          <label className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Global Suffix
          </label>
          <input
            type="text"
            disabled={isRunning}
            value={sharedSuffix}
            onChange={(e) => setSharedSuffix(e.target.value)}
            placeholder="e.g. volumetric lighting, sharp focus"
            className="w-full h-8 px-2.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] text-xs text-[#111113] dark:text-[#F4F4F6]"
          />
        </div>
        <div className="space-y-1">
          <label className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Custom Subject Guidance
          </label>
          <input
            type="text"
            disabled={isRunning}
            value={customGuidance}
            onChange={(e) => setCustomGuidance(e.target.value)}
            placeholder="e.g. Focus on architectural lines & materials"
            className="w-full h-8 px-2.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] text-xs text-[#111113] dark:text-[#F4F4F6]"
          />
        </div>
      </div>

      {/* Error Feedback */}
      {panelError && (
        <div
          role="alert"
          className="flex items-start gap-2 p-3 rounded-xl bg-red-500/8 border border-red-500/25 text-xs text-red-700 dark:text-red-300"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{panelError}</span>
        </div>
      )}

      {/* Run Action Bar */}
      {items.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-blue-600/5 border border-blue-600/20">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
            <span>
              {items.length} image{items.length === 1 ? '' : 's'} loaded
            </span>
            <span>·</span>
            <span className="text-blue-600 dark:text-blue-400">
              {summary.done} generated
            </span>
            {summary.error > 0 && (
              <span className="text-red-600 dark:text-red-400">
                · {summary.error} failed
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {isRunning ? (
              <button
                type="button"
                onClick={handleCancelRun}
                className="h-9 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Pause ({summary.done + summary.error}/{summary.total})</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleStartRun()}
                className="h-9 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors shadow-xs"
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  {summary.done > 0 ? 'Resume / Regenerate All Prompts' : 'Generate Prompts for Album'}
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Progress Bar when running */}
      {isRunning && (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
            <span className="truncate">{progressText || 'Processing album images...'}</span>
            <span className="font-mono tabular-nums shrink-0">{summary.completedPercent}%</span>
          </div>
          <progress
            max={100}
            value={Math.max(4, summary.completedPercent)}
            aria-label="Album prompt generation progress"
            className="w-full h-1.5 rounded-full overflow-hidden accent-blue-600 [&::-webkit-progress-bar]:bg-[#EEEEEC] dark:[&::-webkit-progress-bar]:bg-white/[0.08] [&::-webkit-progress-value]:bg-blue-600"
          />
        </div>
      )}

      {/* Image & Generated Prompt Cards Grid */}
      {items.length === 0 ? (
        <div className="border border-dashed border-zinc-300 dark:border-white/[0.12] rounded-2xl p-10 text-center space-y-3 bg-[#F6F6F4]/50 dark:bg-[#09090B]/50">
          <span className="w-12 h-12 rounded-2xl bg-blue-600/10 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
            <ImagePlus className="w-6 h-6" />
          </span>
          <div className="max-w-sm mx-auto space-y-1">
            <h3 className="text-xs sm:text-sm font-semibold text-[#111113] dark:text-[#F4F4F6]">
              No Album Selected
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
              Click &quot;Select Images&quot; or &quot;Pick Folder&quot; above to load a set of photos. Each image will receive an AI-generated prompt.
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Export & Bulk Actions Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[#111113] dark:text-[#F4F4F6]">
                Generated Prompts List
              </span>
              <select
                value={exportFormat}
                onChange={(e) => setExportFormat(e.target.value as AlbumPromptExportFormat)}
                className="h-8 px-2 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs font-medium text-zinc-700 dark:text-zinc-200"
              >
                <option value="double-newline">Format: Double Newline (Workflow Ready)</option>
                <option value="numbered">Format: Numbered (1. ... 2. ...)</option>
                <option value="one-per-line">Format: One Prompt Per Line</option>
                <option value="filename-prefixed">Format: Filename | Prompt</option>
                <option value="json">Format: JSON Bundle (.json)</option>
                <option value="csv">Format: Formula-Safe CSV (.csv)</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={summary.done === 0}
                onClick={handleCopyAll}
                className="h-8 px-3 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#09090B] hover:border-blue-500/40 text-xs font-semibold text-[#111113] dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                {copiedAll ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />}
                <span>{copiedAll ? 'Copied All!' : 'Copy All Prompts'}</span>
              </button>
              <button
                type="button"
                disabled={summary.done === 0}
                onClick={handleDownloadExport}
                className="h-8 px-3 rounded-lg bg-[#111113] hover:bg-zinc-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Export</span>
              </button>
            </div>
          </div>

          {/* Item Cards List */}
          <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
            {items.map((item, idx) => (
              <div
                key={item.id}
                className="p-3.5 rounded-xl fv-surface border border-[#E2E2DF] dark:border-white/[0.08] flex flex-col sm:flex-row gap-3 items-start sm:items-center"
              >
                {/* Thumbnail */}
                <div className="w-16 h-16 rounded-lg overflow-hidden bg-[#EEEEEC] dark:bg-[#09090B] shrink-0 border border-[#E2E2DF] dark:border-white/[0.08] relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={item.previewUrl} alt={item.filename} className="w-full h-full object-cover" />
                  <span className="absolute top-1 left-1 px-1 rounded bg-black/70 text-white font-mono text-[9px] font-semibold tabular-nums">
                    #{idx + 1}
                  </span>
                </div>

                {/* Content / Prompt Editor */}
                <div className="flex-1 min-w-0 space-y-1.5 w-full">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
                      {item.relativePath || item.filename}
                    </span>
                    <div className="flex items-center gap-2 font-mono text-[10px]">
                      {item.status === 'done' && (
                        <span className="text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{(item.durationMs! / 1000).toFixed(1)}s</span>
                        </span>
                      )}
                      {item.status === 'processing' && (
                        <span className="text-blue-600 dark:text-blue-400 inline-flex items-center gap-1">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>Generating...</span>
                        </span>
                      )}
                      {item.status === 'error' && (
                        <span className="text-red-600 dark:text-red-400 truncate max-w-[180px]">
                          {item.error || 'Failed'}
                        </span>
                      )}
                      {item.status === 'pending' && <span className="text-zinc-400">Pending</span>}
                    </div>
                  </div>

                  <textarea
                    rows={2}
                    value={item.prompt}
                    onChange={(e) => {
                      const val = e.target.value;
                      setItems((prev) =>
                        prev.map((it) => (it.id === item.id ? { ...it, prompt: val } : it))
                      );
                    }}
                    placeholder="Generated prompt appears here after running..."
                    className="w-full p-2 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-1 focus:ring-blue-600 resize-y"
                  />
                </div>

                {/* Item Actions */}
                <div className="flex sm:flex-col items-center gap-1.5 shrink-0 self-end sm:self-center">
                  <button
                    type="button"
                    disabled={!item.prompt}
                    onClick={() => handleCopySingle(item.id, item.prompt)}
                    title="Copy Prompt"
                    className="p-2 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] hover:border-blue-500/40 text-zinc-600 dark:text-zinc-300 cursor-pointer disabled:opacity-40"
                  >
                    {copiedId === item.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                  {onSendToPromptBox && (
                    <button
                      type="button"
                      disabled={!item.prompt}
                      onClick={() => onSendToPromptBox(item.prompt)}
                      title="Send to AI Gen prompt box"
                      className="p-2 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] hover:border-blue-500/40 text-zinc-600 dark:text-zinc-300 cursor-pointer disabled:opacity-40"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    </button>
                  )}
                  {onUseAsImg2ImgReference && (
                    <button
                      type="button"
                      disabled={!item.prompt}
                      onClick={() => onUseAsImg2ImgReference(item.previewUrl, item.prompt)}
                      title="Use as Img2Img Reference + Prompt"
                      className="p-2 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] hover:border-blue-500/40 text-zinc-600 dark:text-zinc-300 cursor-pointer disabled:opacity-40"
                    >
                      <Layers className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setItems((prev) => prev.filter((it) => it.id !== item.id))}
                    title="Remove item"
                    className="p-2 rounded-lg text-zinc-400 hover:text-red-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
