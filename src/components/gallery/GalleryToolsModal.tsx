'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileCode,
  FolderArchive,
  PenLine,
  X,
} from 'lucide-react';
import type { FolderGalleryItem } from '@/utils/gallery/folderGalleryLogic';
import { formatGalleryDate } from '@/utils/gallery/folderGalleryLogic';
import { formatBytesCompact } from '@/utils/editor/imageTransformLogic';
import {
  DEFAULT_BULK_RENAME_CONFIG,
  buildBulkRenamePlan,
  buildBulkRenameShellScript,
  detectGalleryDuplicates,
  selectDuplicateCopyIds,
  type BulkRenameCaseMode,
  type BulkRenameConfig,
  type BulkRenamePlan,
  type DuplicateKeepStrategy,
  type DuplicateMatchMode,
} from '@/utils/gallery/galleryToolsLogic';
import { triggerBrowserFileDownload } from '@/utils/smb/smbDownloadLogic';

export type GalleryToolsTab = 'duplicates' | 'rename';

interface GalleryToolsModalProps {
  isOpen: boolean;
  initialTab: GalleryToolsTab;
  allItems: FolderGalleryItem[];
  targetItems: FolderGalleryItem[];
  selectedCount: number;
  onClose: () => void;
  onSelectIds: (ids: Set<string>, summary: string) => void;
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

export const GalleryToolsModal: React.FC<GalleryToolsModalProps> = ({
  isOpen,
  initialTab,
  allItems,
  targetItems,
  selectedCount,
  onClose,
  onSelectIds,
  onApplyRename,
  onExportRenamedZip,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<GalleryToolsTab>(initialTab);
  const [dupMode, setDupMode] = useState<DuplicateMatchMode>('exact');
  const [keepStrategy, setKeepStrategy] = useState<DuplicateKeepStrategy>('newest');
  const [renameConfig, setRenameConfig] = useState<BulkRenameConfig>(DEFAULT_BULK_RENAME_CONFIG);

  // Sync initial tab cleanly whenever reopened
  const [trackedOpen, setTrackedOpen] = useState(isOpen);
  if (isOpen !== trackedOpen) {
    setTrackedOpen(isOpen);
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }

  const duplicateReport = useMemo(
    () => detectGalleryDuplicates(allItems, dupMode),
    [allItems, dupMode]
  );

  const renamePlan = useMemo(
    () => buildBulkRenamePlan(targetItems, renameConfig),
    [targetItems, renameConfig]
  );

  if (!isOpen) return null;

  const handleSelectExtraCopies = () => {
    const ids = selectDuplicateCopyIds(duplicateReport.groups, keepStrategy);
    if (ids.size === 0) {
      onNotify?.('No duplicate copies found to select.');
      return;
    }
    onSelectIds(
      ids,
      `Selected ${ids.size} extra duplicate copy(ies) (kept ${keepStrategy}).`
    );
    onClose();
  };

  const handleSelectAllGrouped = () => {
    const ids = new Set<string>();
    for (const g of duplicateReport.groups) {
      for (const it of g.items) ids.add(it.id);
    }
    if (ids.size === 0) return;
    onSelectIds(ids, `Selected all ${ids.size} items across ${duplicateReport.groups.length} duplicate group(s).`);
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
              {duplicateReport.duplicateItemCount > 0 && (
                <span className={`font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded ${
                  activeTab === 'duplicates' ? 'bg-white/20 text-white' : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                }`}>
                  {duplicateReport.duplicateItemCount}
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
              <span className={`font-mono tabular-nums text-[10px] ${
                activeTab === 'rename' ? 'text-blue-100' : 'text-zinc-400'
              }`}>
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
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-zinc-600 dark:text-zinc-300">Match by:</span>
                  {(
                    [
                      { id: 'exact', label: 'Exact (Name + Size)' },
                      { id: 'size', label: 'Same File Size' },
                      { id: 'name', label: 'Similar Name' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDupMode(opt.id)}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                        dupMode === opt.id
                          ? 'bg-[#111113] dark:bg-white text-white dark:text-[#111113] border-transparent'
                          : 'bg-[#F6F6F4] dark:bg-[#09090B] border-[#E2E2DF] dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300 hover:border-blue-500/60'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-zinc-500 dark:text-zinc-400">Keep:</span>
                  <select
                    aria-label="Duplicate keep strategy"
                    value={keepStrategy}
                    onChange={(e) => setKeepStrategy(e.target.value as DuplicateKeepStrategy)}
                    className="h-8 px-2 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs text-[#111113] dark:text-[#F4F4F6] cursor-pointer"
                  >
                    <option value="newest">Newest</option>
                    <option value="oldest">Oldest</option>
                    <option value="largest">Largest</option>
                    <option value="smallest">Smallest</option>
                  </select>
                </div>
              </div>

              {duplicateReport.groups.length === 0 ? (
                <div className="rounded-xl border border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4]/60 dark:bg-white/[0.02] p-8 text-center space-y-1">
                  <p className="font-semibold text-[#111113] dark:text-[#F4F4F6]">
                    No duplicate files detected
                  </p>
                  <p className="text-zinc-500 dark:text-zinc-400">
                    Try switching match mode to &ldquo;Same File Size&rdquo; or &ldquo;Similar Name&rdquo; to spot near copies.
                  </p>
                </div>
              ) : (
                <>
                  <div className="rounded-xl border border-amber-500/30 bg-amber-50/60 dark:bg-amber-950/20 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-amber-800 dark:text-amber-200 font-medium">
                      {duplicateReport.groups.length} group(s) · {duplicateReport.duplicateItemCount} extra copy(ies)
                      {duplicateReport.reclaimableBytes > 0
                        ? ` · ${formatBytesCompact(duplicateReport.reclaimableBytes)} reclaimable`
                        : ''}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleSelectAllGrouped}
                        className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] font-semibold text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500 cursor-pointer"
                      >
                        Select All ({duplicateReport.totalGroupedItems})
                      </button>
                      <button
                        type="button"
                        onClick={handleSelectExtraCopies}
                        className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
                      >
                        Select Extra Copies ({duplicateReport.duplicateItemCount})
                      </button>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {duplicateReport.groups.map((group) => (
                      <div
                        key={group.key}
                        className="rounded-xl border border-[#E2E2DF] dark:border-white/[0.08] overflow-hidden"
                      >
                        <div className="px-3 py-2 bg-[#F6F6F4] dark:bg-white/[0.03] border-b border-[#E2E2DF]/70 dark:border-white/[0.06] flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
                            {group.label}
                          </span>
                          <span className="font-mono tabular-nums text-[11px] text-zinc-500 shrink-0">
                            {group.items.length} copies
                          </span>
                        </div>
                        <div className="divide-y divide-[#E2E2DF]/60 dark:divide-white/[0.05]">
                          {group.items.map((item) => (
                            <div key={item.id} className="px-3 py-2 flex items-center justify-between gap-3">
                              <div className="flex items-center gap-2.5 min-w-0">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={item.thumbnailUrl || item.previewUrl}
                                  alt={item.filename}
                                  className="w-10 h-8 rounded object-cover bg-[#EEEEEC] dark:bg-[#09090B] shrink-0"
                                />
                                <div className="min-w-0">
                                  <p className="font-medium text-[#111113] dark:text-[#F4F4F6] truncate">
                                    {item.filename}
                                  </p>
                                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate font-mono">
                                    {item.subfolder} · {formatGalleryDate(item.lastModified)}
                                  </p>
                                </div>
                              </div>
                              <span className="font-mono tabular-nums text-[11px] text-zinc-500 shrink-0">
                                {formatBytesCompact(item.sizeBytes)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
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
