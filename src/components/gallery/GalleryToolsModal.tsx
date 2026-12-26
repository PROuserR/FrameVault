'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Columns2,
  Copy,
  FileCode,
  FolderArchive,
  Loader2,
  PenLine,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type { FolderGalleryItem } from '@/utils/gallery/folderGalleryLogic';
import { formatGalleryDate } from '@/utils/gallery/folderGalleryLogic';
import { formatBytesCompact } from '@/utils/editor/imageTransformLogic';
import {
  DEFAULT_BULK_RENAME_CONFIG,
  buildBulkRenamePlan,
  buildBulkRenameShellScript,
  type BulkRenameCaseMode,
  type BulkRenameConfig,
  type BulkRenamePlan,
} from '@/utils/gallery/galleryToolsLogic';
import {
  DUPLICATE_MODE_OPTIONS,
  DUPLICATE_SENSITIVITY_SPECS,
  buildDuplicateIntelligenceReport,
  selectDuplicateIntelExtraIds,
  type DuplicateIntelGroup,
  type DuplicateIntelReport,
  type DuplicateIntelligenceMode,
  type DuplicateKeepStrategyExtended,
  type DuplicateSensitivity,
} from '@/utils/gallery/duplicateIntelligenceLogic';
import {
  prepareItemsForDuplicateScan,
  runDuplicateIntelligenceScan,
  type PreparedDuplicateCandidate,
} from '@/utils/gallery/duplicateIntelligenceClient';
import { triggerBrowserFileDownload } from '@/utils/smb/smbDownloadLogic';

export type GalleryToolsTab = 'duplicates' | 'rename';

interface GalleryToolsModalProps {
  isOpen: boolean;
  initialTab: GalleryToolsTab;
  allItems: FolderGalleryItem[];
  targetItems: FolderGalleryItem[];
  selectedCount: number;
  scope?: string;
  onClose: () => void;
  onSelectIds: (ids: Set<string>, summary: string) => void;
  onCompareIds?: (ids: Set<string>) => void;
  onApplyRename: (plan: BulkRenamePlan) => void;
  onExportRenamedZip?: (plan: BulkRenamePlan) => void;
  onNotify?: (msg: string) => void;
}

const RENAME_TOKENS = [
  { token: '{name}', label: 'Original name' },
  { token: '{date}', label: 'File date' },
  { token: '{folder}', label: 'Folder' },
  { token: '{index3}', label: '001, 002…' },
  { token: '{w}x{h}', label: 'Dimensions' },
];

const KEEP_STRATEGY_LABELS: Record<DuplicateKeepStrategyExtended, string> = {
  'best-quality': 'Best Quality',
  'highest-res': 'Highest Resolution',
  newest: 'Newest',
  oldest: 'Oldest',
  largest: 'Largest File',
  smallest: 'Smallest File',
};

function needsContentScan(mode: DuplicateIntelligenceMode): boolean {
  return mode === 'smart' || mode === 'exact-content' || mode === 'perceptual';
}

export const GalleryToolsModal: React.FC<GalleryToolsModalProps> = ({
  isOpen,
  initialTab,
  allItems,
  targetItems,
  selectedCount,
  scope = 'local',
  onClose,
  onSelectIds,
  onCompareIds,
  onApplyRename,
  onExportRenamedZip,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<GalleryToolsTab>(initialTab);
  const [dupMode, setDupMode] = useState<DuplicateIntelligenceMode>('smart');
  const [sensitivity, setSensitivity] = useState<DuplicateSensitivity>('balanced');
  const [keepStrategy, setKeepStrategy] = useState<DuplicateKeepStrategyExtended>('best-quality');
  const [renameConfig, setRenameConfig] = useState<BulkRenameConfig>(DEFAULT_BULK_RENAME_CONFIG);

  const [scanLoading, setScanLoading] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanReport, setScanReport] = useState<DuplicateIntelReport | null>(null);
  const [scanMeta, setScanMeta] = useState<{
    scannedCount: number;
    durationMs: number;
    cachedCount: number;
    computedCount: number;
  } | null>(null);

  const preparedCacheRef = useRef<{ sig: string; items: PreparedDuplicateCandidate[] } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Sync initial tab cleanly whenever reopened
  const [trackedOpen, setTrackedOpen] = useState(isOpen);
  if (isOpen !== trackedOpen) {
    setTrackedOpen(isOpen);
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }

  const itemsById = useMemo(() => {
    const map = new Map<string, FolderGalleryItem>();
    for (const it of allItems) map.set(it.id, it);
    return map;
  }, [allItems]);

  const itemsSignature = useMemo(
    () =>
      allItems
        .map((it) => `${it.id}:${it.sizeBytes}:${it.lastModified}:${it.filename}`)
        .join('|'),
    [allItems]
  );

  // Instant metadata-only report for 'size' and 'name' modes
  const metadataReport = useMemo<DuplicateIntelReport | null>(() => {
    if (needsContentScan(dupMode)) return null;
    return buildDuplicateIntelligenceReport(
      allItems.map((it) => ({
        id: it.id,
        itemKey: it.id,
        filename: it.filename,
        subfolder: it.subfolder,
        sizeBytes: it.sizeBytes,
        width: it.width,
        height: it.height,
        lastModified: it.lastModified,
      })),
      { mode: dupMode, sensitivity, keepStrategy }
    );
  }, [allItems, dupMode, sensitivity, keepStrategy]);

  const executeScan = useCallback(
    async (opts?: { forceRefresh?: boolean }) => {
      if (!needsContentScan(dupMode)) return;
      if (allItems.length === 0) {
        setScanReport(
          buildDuplicateIntelligenceReport([], { mode: dupMode, sensitivity, keepStrategy })
        );
        setScanMeta({ scannedCount: 0, durationMs: 0, cachedCount: 0, computedCount: 0 });
        setScanError(null);
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setScanLoading(true);
      setScanError(null);

      try {
        let prepared: PreparedDuplicateCandidate[];
        if (
          !opts?.forceRefresh &&
          preparedCacheRef.current &&
          preparedCacheRef.current.sig === itemsSignature
        ) {
          prepared = preparedCacheRef.current.items;
        } else {
          prepared = await prepareItemsForDuplicateScan(allItems, 80, controller.signal);
          if (controller.signal.aborted) return;
          preparedCacheRef.current = { sig: itemsSignature, items: prepared };
        }

        if (prepared.length === 0) {
          setScanReport(
            buildDuplicateIntelligenceReport([], { mode: dupMode, sensitivity, keepStrategy })
          );
          setScanMeta({ scannedCount: 0, durationMs: 0, cachedCount: 0, computedCount: 0 });
          return;
        }

        const res = await runDuplicateIntelligenceScan({
          scope,
          mode: dupMode,
          sensitivity,
          keepStrategy,
          items: prepared,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        if (res.ok === false) {
          setScanError(res.error);
          return;
        }

        setScanReport(res.data);
        setScanMeta({
          scannedCount: res.data.scannedCount,
          durationMs: res.data.durationMs,
          cachedCount: res.data.cachedCount,
          computedCount: res.data.computedCount,
        });
      } catch (err) {
        if (controller.signal.aborted) return;
        const name = err instanceof Error ? err.name : '';
        if (name === 'AbortError') return;
        setScanError(err instanceof Error ? err.message : 'Duplicate scan failed. Please retry.');
      } finally {
        if (!controller.signal.aborted) {
          setScanLoading(false);
        }
      }
    },
    [allItems, dupMode, itemsSignature, keepStrategy, scope, sensitivity]
  );

  // Auto-run Duplicate Intelligence scan when modal opens on Duplicates tab or parameters change
  useEffect(() => {
    if (!isOpen || activeTab !== 'duplicates') return;
    if (!needsContentScan(dupMode)) {
      abortRef.current?.abort();
      setScanLoading(false);
      setScanError(null);
      return;
    }
    void executeScan();
    return () => {
      abortRef.current?.abort();
    };
  }, [isOpen, activeTab, dupMode, sensitivity, keepStrategy, executeScan]);

  const activeReport: DuplicateIntelReport = useMemo(() => {
    if (!needsContentScan(dupMode) && metadataReport) return metadataReport;
    if (scanReport && scanReport.mode === dupMode) return scanReport;
    return buildDuplicateIntelligenceReport([], { mode: dupMode, sensitivity, keepStrategy });
  }, [dupMode, metadataReport, scanReport, sensitivity, keepStrategy]);

  const renamePlan = useMemo(
    () => buildBulkRenamePlan(targetItems, renameConfig),
    [targetItems, renameConfig]
  );

  if (!isOpen) return null;

  const handleSelectExtraCopies = () => {
    const ids = selectDuplicateIntelExtraIds(activeReport.groups);
    if (ids.size === 0) {
      onNotify?.('No duplicate copies found to select.');
      return;
    }
    onSelectIds(
      ids,
      `Selected ${ids.size} extra duplicate copy(ies) (keeping ${KEEP_STRATEGY_LABELS[keepStrategy]}).`
    );
    onClose();
  };

  const handleSelectAllGrouped = () => {
    const ids = new Set<string>();
    for (const g of activeReport.groups) {
      for (const m of g.members) ids.add(m.id);
    }
    if (ids.size === 0) return;
    onSelectIds(
      ids,
      `Selected all ${ids.size} items across ${activeReport.groups.length} duplicate group(s).`
    );
    onClose();
  };

  const handleCompareGroup = (group: DuplicateIntelGroup) => {
    if (!onCompareIds || group.members.length < 2) return;
    const ids = new Set(group.members.map((m) => m.id));
    onCompareIds(ids);
    onClose();
  };

  const handleDownloadRenameScript = () => {
    const script = buildBulkRenameShellScript(renamePlan);
    const blob = new Blob([script], { type: 'text/x-shellscript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    triggerBrowserFileDownload(url, 'framevault_bulk_rename.sh');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    onNotify?.(`Downloaded rename script for ${renamePlan.changedCount} file(s).`);
  };

  const handleAppendToken = (token: string) => {
    setRenameConfig((prev) => ({
      ...prev,
      template: prev.template.trim() ? `${prev.template}_${token}` : token,
    }));
  };

  const showSensitivity = dupMode === 'smart' || dupMode === 'perceptual';
  const summaryParts: string[] = [];
  if (activeReport.exactGroupCount > 0) {
    summaryParts.push(`${activeReport.exactGroupCount} exact`);
  }
  if (activeReport.perceptualGroupCount > 0) {
    summaryParts.push(`${activeReport.perceptualGroupCount} perceptual`);
  }
  if (summaryParts.length === 0 && activeReport.groups.length > 0) {
    summaryParts.push(`${activeReport.groups.length} group(s)`);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Gallery Organize Tools"
      data-testid="gallery-tools-modal"
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] flex flex-col fv-surface border border-[#E2E2DF] dark:border-white/[0.1] rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header className="px-4 sm:px-5 py-3.5 border-b border-[#E2E2DF] dark:border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-1.5" role="tablist" aria-label="Gallery tool mode">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'duplicates'}
              data-testid="tools-tab-duplicates"
              onClick={() => setActiveTab('duplicates')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'duplicates'
                  ? 'bg-blue-600 text-white'
                  : 'text-zinc-600 dark:text-zinc-300 hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08]'
              }`}
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Duplicates</span>
              {activeReport.duplicateItemCount > 0 && (
                <span
                  className={`font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded ${
                    activeTab === 'duplicates'
                      ? 'bg-white/20 text-white'
                      : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {activeReport.duplicateItemCount}
                </span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'rename'}
              data-testid="tools-tab-rename"
              onClick={() => setActiveTab('rename')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'rename'
                  ? 'bg-blue-600 text-white'
                  : 'text-zinc-600 dark:text-zinc-300 hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08]'
              }`}
            >
              <PenLine className="w-3.5 h-3.5" />
              <span>Bulk Rename</span>
              <span
                className={`font-mono tabular-nums text-[10px] ${
                  activeTab === 'rename' ? 'text-blue-100' : 'text-zinc-400'
                }`}
              >
                ({targetItems.length})
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close gallery tools"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-zinc-500 hover:text-[#111113] dark:hover:text-white hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4 text-xs">
          {activeTab === 'duplicates' ? (
            <>
              {/* Title & Description */}
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6] flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span>Duplicate Intelligence</span>
                  </h2>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                    Exact SHA-256 byte matching and perceptual near-duplicate detection, running locally with zero uploads.
                  </p>
                </div>
                {needsContentScan(dupMode) && (
                  <button
                    type="button"
                    disabled={scanLoading}
                    onClick={() => void executeScan({ forceRefresh: true })}
                    data-testid="duplicate-rescan-btn"
                    className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-[11px] font-semibold text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500/60 disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${scanLoading ? 'animate-spin' : ''}`} />
                    <span>{scanLoading ? 'Scanning…' : 'Re-scan'}</span>
                  </button>
                )}
              </div>

              {/* Detection Mode Selector */}
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Duplicate match mode">
                {DUPLICATE_MODE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`dup-mode-${opt.id}`}
                    onClick={() => setDupMode(opt.id)}
                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                      dupMode === opt.id
                        ? 'bg-[#111113] dark:bg-white text-white dark:text-[#111113] border-transparent'
                        : 'bg-[#F6F6F4] dark:bg-[#09090B] border-[#E2E2DF] dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300 hover:border-blue-500/60'
                    }`}
                  >
                    {opt.shortLabel}
                  </button>
                ))}
              </div>

              {/* Sensitivity & Keep Strategy Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
                {showSensitivity ? (
                  <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Perceptual sensitivity">
                    <span className="text-[11px] text-zinc-500 dark:text-zinc-400 mr-0.5">Sensitivity:</span>
                    {(['strict', 'balanced', 'broad'] as const).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        data-testid={`dup-sensitivity-${lvl}`}
                        title={DUPLICATE_SENSITIVITY_SPECS[lvl].description}
                        onClick={() => setSensitivity(lvl)}
                        className={`px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                          sensitivity === lvl
                            ? 'bg-blue-600/15 text-blue-700 dark:text-blue-300 border border-blue-500/40'
                            : 'bg-transparent text-zinc-500 dark:text-zinc-400 border border-[#E2E2DF] dark:border-white/[0.08] hover:text-[#111113] dark:hover:text-white'
                        }`}
                      >
                        {DUPLICATE_SENSITIVITY_SPECS[lvl].label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {dupMode === 'exact-content'
                      ? 'Matches identical file contents even if renamed or moved.'
                      : dupMode === 'size'
                        ? 'Matches files with the exact same byte count.'
                        : 'Matches similar filenames after stripping copy suffixes.'}
                  </div>
                )}

                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400">Keep:</span>
                  <select
                    aria-label="Duplicate keep strategy"
                    data-testid="dup-keep-strategy"
                    value={keepStrategy}
                    onChange={(e) => setKeepStrategy(e.target.value as DuplicateKeepStrategyExtended)}
                    className="h-8 px-2 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs text-[#111113] dark:text-[#F4F4F6] cursor-pointer"
                  >
                    <option value="best-quality">Best Quality</option>
                    <option value="highest-res">Highest Resolution</option>
                    <option value="newest">Newest</option>
                    <option value="oldest">Oldest</option>
                    <option value="largest">Largest File</option>
                    <option value="smallest">Smallest File</option>
                  </select>
                </div>
              </div>

              {/* Error State */}
              {scanError && (
                <div className="rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
                  <span>{scanError}</span>
                  <button
                    type="button"
                    onClick={() => void executeScan({ forceRefresh: true })}
                    className="px-2 py-1 rounded bg-red-600 text-white font-semibold cursor-pointer shrink-0"
                  >
                    Retry
                  </button>
                </div>
              )}

              {/* Loading / Empty / Results */}
              {scanLoading && activeReport.groups.length === 0 ? (
                <div className="rounded-xl border border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4]/60 dark:bg-white/[0.02] p-8 flex flex-col items-center justify-center gap-2 text-center">
                  <Loader2 className="w-5 h-5 text-blue-600 dark:text-blue-400 animate-spin" />
                  <p className="font-semibold text-[#111113] dark:text-[#F4F4F6]">
                    Analyzing {allItems.length} gallery item(s)…
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Computing SHA-256 content hashes and perceptual visual fingerprints.
                  </p>
                </div>
              ) : activeReport.groups.length === 0 ? (
                <div
                  data-testid="duplicate-empty-state"
                  className="rounded-xl border border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4]/60 dark:bg-white/[0.02] p-8 text-center space-y-1.5"
                >
                  <div className="w-9 h-9 mx-auto rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                    <Check className="w-4 h-4" />
                  </div>
                  <p className="font-semibold text-[#111113] dark:text-[#F4F4F6]">
                    No duplicate images detected
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
                    {needsContentScan(dupMode) && scanMeta
                      ? `Scanned ${scanMeta.scannedCount} image(s) in ${scanMeta.durationMs} ms with no exact or near-duplicate matches.`
                      : 'No matching duplicates found under the current detection rule.'}
                    {showSensitivity && sensitivity !== 'broad'
                      ? ' Switch sensitivity to Broad to check for heavier crops or edits.'
                      : ''}
                  </p>
                </div>
              ) : (
                <>
                  {/* Summary & Bulk Selection Bar */}
                  <div
                    data-testid="duplicate-summary-bar"
                    className="rounded-xl border border-amber-500/30 bg-amber-50/60 dark:bg-amber-950/20 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="text-amber-800 dark:text-amber-200 font-medium flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>{summaryParts.join(' · ')}</span>
                      <span className="opacity-50">·</span>
                      <span>{activeReport.duplicateItemCount} extra copy(ies)</span>
                      {activeReport.reclaimableBytes > 0 && (
                        <>
                          <span className="opacity-50">·</span>
                          <span className="font-mono tabular-nums font-semibold">
                            {formatBytesCompact(activeReport.reclaimableBytes)} reclaimable
                          </span>
                        </>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleSelectAllGrouped}
                        className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] font-semibold text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500 cursor-pointer"
                      >
                        Select All ({activeReport.totalGroupedItems})
                      </button>
                      <button
                        type="button"
                        data-testid="duplicate-select-extra-btn"
                        onClick={handleSelectExtraCopies}
                        className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
                      >
                        Select Extra Copies ({activeReport.duplicateItemCount})
                      </button>
                    </div>
                  </div>

                  {/* Duplicate Groups */}
                  <div className="space-y-3" data-testid="duplicate-groups-list">
                    {activeReport.groups.map((group) => {
                      const isExactOnly = group.hasExact && !group.hasPerceptual;
                      const isMixed = group.hasExact && group.hasPerceptual;
                      return (
                        <div
                          key={group.key}
                          className="rounded-xl border border-[#E2E2DF] dark:border-white/[0.08] overflow-hidden"
                        >
                          <div className="px-3 py-2 bg-[#F6F6F4] dark:bg-white/[0.03] border-b border-[#E2E2DF]/70 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0 flex items-center gap-2">
                              <span
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                                  isExactOnly
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    : isMixed
                                      ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                                      : group.matchKind === 'perceptual'
                                        ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
                                        : 'bg-zinc-500/15 text-zinc-700 dark:text-zinc-300'
                                }`}
                              >
                                {isExactOnly ? (
                                  <>
                                    <ShieldCheck className="w-3 h-3" />
                                    <span>Exact SHA-256</span>
                                  </>
                                ) : isMixed ? (
                                  <>
                                    <Sparkles className="w-3 h-3" />
                                    <span>Exact + {group.similarity}%</span>
                                  </>
                                ) : group.matchKind === 'perceptual' ? (
                                  <>
                                    <Sparkles className="w-3 h-3" />
                                    <span>{group.similarity}% Match</span>
                                  </>
                                ) : group.matchKind === 'size' ? (
                                  <span>Same Size</span>
                                ) : (
                                  <span>Similar Name</span>
                                )}
                              </span>
                              <div className="min-w-0">
                                <p className="font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
                                  {group.label}
                                </p>
                                <p className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
                                  {group.reason}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {group.reclaimableBytes > 0 && (
                                <span className="font-mono tabular-nums text-[10px] text-amber-700 dark:text-amber-300">
                                  −{formatBytesCompact(group.reclaimableBytes)}
                                </span>
                              )}
                              {onCompareIds && group.members.length >= 2 && (
                                <button
                                  type="button"
                                  onClick={() => handleCompareGroup(group)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] hover:border-blue-500 text-[10px] font-semibold text-[#111113] dark:text-[#F4F4F6] cursor-pointer"
                                >
                                  <Columns2 className="w-3 h-3" />
                                  <span>Compare</span>
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="divide-y divide-[#E2E2DF]/60 dark:divide-white/[0.05]">
                            {group.members.map((member) => {
                              const sourceItem = itemsById.get(member.id);
                              const dims =
                                member.width > 0 && member.height > 0
                                  ? `${member.width}×${member.height}`
                                  : null;
                              const fmt = member.format ? member.format.toUpperCase() : null;
                              return (
                                <div
                                  key={member.id}
                                  className={`px-3 py-2 flex items-center justify-between gap-3 ${
                                    member.isRecommendedKeep
                                      ? 'bg-emerald-500/[0.04]'
                                      : ''
                                  }`}
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    {sourceItem ? (
                                      /* eslint-disable-next-line @next/next/no-img-element */
                                      <img
                                        src={sourceItem.thumbnailUrl || sourceItem.previewUrl}
                                        alt={member.filename}
                                        className="w-11 h-8 rounded object-cover bg-[#EEEEEC] dark:bg-[#09090B] shrink-0"
                                      />
                                    ) : (
                                      <div className="w-11 h-8 rounded bg-[#EEEEEC] dark:bg-[#09090B] shrink-0" />
                                    )}
                                    <div className="min-w-0">
                                      <p className="font-medium text-[#111113] dark:text-[#F4F4F6] truncate">
                                        {member.filename}
                                      </p>
                                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate font-mono">
                                        {[
                                          member.subfolder || 'Root',
                                          dims,
                                          fmt,
                                          formatGalleryDate(member.lastModified),
                                        ]
                                          .filter(Boolean)
                                          .join(' · ')}
                                      </p>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-2.5 shrink-0">
                                    <span className="font-mono tabular-nums text-[11px] text-zinc-500">
                                      {formatBytesCompact(member.sizeBytes)}
                                    </span>
                                    {member.isRecommendedKeep ? (
                                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                                        <Check className="w-2.5 h-2.5" />
                                        <span>Keep</span>
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-zinc-500/12 text-zinc-600 dark:text-zinc-400 text-[10px] font-mono tabular-nums">
                                        {member.matchKind === 'exact-content'
                                          ? 'Exact'
                                          : member.matchKind === 'perceptual'
                                            ? `${member.similarity}%`
                                            : 'Copy'}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {scanMeta && needsContentScan(dupMode) && (
                    <p className="text-[10px] text-zinc-400 dark:text-zinc-500 text-right font-mono tabular-nums">
                      Checked {scanMeta.scannedCount} image(s) in {scanMeta.durationMs} ms
                      {allItems.length > 80 ? ' (first 80 scanned)' : ''}
                    </p>
                  )}
                </>
              )}
            </>
          ) : (
            <>
              <p className="text-zinc-500 dark:text-zinc-400">
                Renaming {selectedCount > 0 ? `${targetItems.length} selected` : `${targetItems.length}`} item(s). Changes update your gallery immediately; export a renamed ZIP or shell script to rename originals on disk.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1 sm:col-span-2">
                  <label htmlFor="bulk-rename-template" className="font-semibold text-[#111113] dark:text-[#F4F4F6]">
                    Filename Template
                  </label>
                  <input
                    id="bulk-rename-template"
                    type="text"
                    value={renameConfig.template}
                    onChange={(e) => setRenameConfig((p) => ({ ...p, template: e.target.value }))}
                    placeholder="{date}_{folder}_{index3}"
                    className="w-full h-9 px-3 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {RENAME_TOKENS.map((t) => (
                      <button
                        key={t.token}
                        type="button"
                        onClick={() => handleAppendToken(t.token)}
                        title={`Insert ${t.label}`}
                        className="px-2 py-0.5 rounded bg-[#EEEEEC] dark:bg-white/[0.06] hover:bg-blue-600 hover:text-white font-mono text-[11px] text-zinc-700 dark:text-zinc-300 cursor-pointer transition-colors"
                      >
                        {t.token}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="bulk-rename-find" className="font-semibold text-[#111113] dark:text-[#F4F4F6]">
                    Find Text
                  </label>
                  <input
                    id="bulk-rename-find"
                    type="text"
                    value={renameConfig.findText}
                    onChange={(e) => setRenameConfig((p) => ({ ...p, findText: e.target.value }))}
                    placeholder="IMG_"
                    className="w-full h-9 px-3 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="bulk-rename-replace" className="font-semibold text-[#111113] dark:text-[#F4F4F6]">
                    Replace With
                  </label>
                  <input
                    id="bulk-rename-replace"
                    type="text"
                    value={renameConfig.replaceText}
                    onChange={(e) => setRenameConfig((p) => ({ ...p, replaceText: e.target.value }))}
                    placeholder="Trip_"
                    className="w-full h-9 px-3 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="bulk-rename-case" className="font-semibold text-[#111113] dark:text-[#F4F4F6]">
                    Case Style
                  </label>
                  <select
                    id="bulk-rename-case"
                    value={renameConfig.caseMode}
                    onChange={(e) =>
                      setRenameConfig((p) => ({ ...p, caseMode: e.target.value as BulkRenameCaseMode }))
                    }
                    className="w-full h-9 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs text-[#111113] dark:text-[#F4F4F6] cursor-pointer"
                  >
                    <option value="keep">Keep Original Case</option>
                    <option value="lower">lowercase</option>
                    <option value="upper">UPPERCASE</option>
                    <option value="kebab">kebab-case</option>
                    <option value="snake">snake_case</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="bulk-rename-start" className="font-semibold text-[#111113] dark:text-[#F4F4F6]">
                    Start Number
                  </label>
                  <input
                    id="bulk-rename-start"
                    type="number"
                    min={0}
                    value={renameConfig.startNumber}
                    onChange={(e) =>
                      setRenameConfig((p) => ({
                        ...p,
                        startNumber: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full h-9 px-3 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-xs text-[#111113] dark:text-[#F4F4F6]"
                  />
                </div>
              </div>

              {/* Preview Table */}
              <div className="rounded-xl border border-[#E2E2DF] dark:border-white/[0.08] overflow-hidden">
                <div className="px-3 py-2 bg-[#F6F6F4] dark:bg-white/[0.03] border-b border-[#E2E2DF]/70 dark:border-white/[0.06] flex items-center justify-between text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                  <span>Preview ({renamePlan.changedCount} changed)</span>
                  {renamePlan.collisionCount > 0 && (
                    <span className="text-amber-600 dark:text-amber-400">
                      {renamePlan.collisionCount} auto-deduplicated
                    </span>
                  )}
                </div>
                <div className="max-h-52 overflow-y-auto divide-y divide-[#E2E2DF]/60 dark:divide-white/[0.05] font-mono text-[11px]">
                  {renamePlan.entries.slice(0, 60).map((entry) => (
                    <div key={entry.id} className="px-3 py-1.5 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                      <span className="truncate text-zinc-500">{entry.originalFilename}</span>
                      <span className="text-zinc-400">→</span>
                      <span
                        className={`truncate ${
                          entry.changed
                            ? 'text-blue-600 dark:text-blue-400 font-semibold'
                            : 'text-zinc-500'
                        }`}
                      >
                        {entry.nextFilename}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        {activeTab === 'rename' && (
          <footer className="px-4 sm:px-5 py-3 border-t border-[#E2E2DF] dark:border-white/[0.08] flex flex-wrap items-center justify-end gap-2 shrink-0 bg-[#F6F6F4]/50 dark:bg-white/[0.015]">
            <button
              type="button"
              disabled={renamePlan.changedCount === 0}
              onClick={handleDownloadRenameScript}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] hover:border-blue-500 disabled:opacity-45 text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] cursor-pointer"
            >
              <FileCode className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Save Script (.sh)</span>
            </button>
            {onExportRenamedZip && (
              <button
                type="button"
                disabled={targetItems.length === 0}
                onClick={() => {
                  onExportRenamedZip(renamePlan);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] hover:border-blue-500 disabled:opacity-45 text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] cursor-pointer"
              >
                <FolderArchive className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>Export Renamed .ZIP</span>
              </button>
            )}
            <button
              type="button"
              disabled={renamePlan.changedCount === 0}
              onClick={() => {
                onApplyRename(renamePlan);
                onClose();
              }}
              data-testid="bulk-rename-apply-btn"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white text-xs font-semibold cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Apply in Gallery ({renamePlan.changedCount})</span>
            </button>
          </footer>
        )}
      </div>
    </div>
  );
};
