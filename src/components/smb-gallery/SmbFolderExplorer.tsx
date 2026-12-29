'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  ChevronDown,
  ChevronRight,
  CornerLeftUp,
  Download,
  FileText,
  Folder,
  FolderOpen,
  FolderTree,
  Layers,
  LayoutGrid,
  Loader2,
  Lock,
  PanelLeft,
} from 'lucide-react';
import {
  formatFolderMetaSummary,
  getFolderBreadcrumbs,
  getParentFolderPath,
  type FolderBrowseMode,
  type FolderTreeNode,
  type LocalOtherFileRecord,
} from '@/utils/gallery/folderTreeLogic';
import { formatGalleryDate } from '@/utils/gallery/folderGalleryLogic';
import {
  buildSmbFileDownloadUrl,
  type SmbRemoteFileRecord,
} from '@/utils/smb/smbGalleryLogic';
import { formatBytesCompact } from '@/utils/editor/imageTransformLogic';

interface FolderCoverTileProps {
  src: string;
  alt: string;
}

const FolderCoverTile: React.FC<FolderCoverTileProps> = ({ src, alt }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed || !src) {
    return (
      <div className="w-full h-full bg-[#EEEEEC] dark:bg-[#141418] flex items-center justify-center">
        <Folder className="w-5 h-5 text-zinc-400 dark:text-zinc-600" />
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className="w-full h-full object-cover"
    />
  );
};

interface FolderMosaicPreviewProps {
  node: FolderTreeNode;
}

const FolderMosaicPreview: React.FC<FolderMosaicPreviewProps> = ({ node }) => {
  const urls = node.coverUrls;

  if (urls.length >= 4) {
    return (
      <div className="w-full h-full grid grid-cols-2 grid-rows-2 gap-px bg-[#E2E2DF] dark:bg-white/[0.06]">
        {urls.slice(0, 4).map((url, idx) => (
          <div key={`${node.path}-cov-${idx}`} className="overflow-hidden bg-[#EEEEEC] dark:bg-[#09090B]">
            <FolderCoverTile src={url} alt={`${node.name} preview ${idx + 1}`} />
          </div>
        ))}
      </div>
    );
  }

  if (urls.length === 3) {
    return (
      <div className="w-full h-full grid grid-cols-[1.35fr_1fr] gap-px bg-[#E2E2DF] dark:bg-white/[0.06]">
        <div className="overflow-hidden bg-[#EEEEEC] dark:bg-[#09090B]">
          <FolderCoverTile src={urls[0]} alt={`${node.name} preview 1`} />
        </div>
        <div className="grid grid-rows-2 gap-px bg-[#E2E2DF] dark:bg-white/[0.06] min-h-0">
          <div className="overflow-hidden bg-[#EEEEEC] dark:bg-[#09090B]">
            <FolderCoverTile src={urls[1]} alt={`${node.name} preview 2`} />
          </div>
          <div className="overflow-hidden bg-[#EEEEEC] dark:bg-[#09090B]">
            <FolderCoverTile src={urls[2]} alt={`${node.name} preview 3`} />
          </div>
        </div>
      </div>
    );
  }

  if (urls.length >= 2) {
    return (
      <div className="w-full h-full grid grid-cols-2 gap-px bg-[#E2E2DF] dark:bg-white/[0.06]">
        {urls.slice(0, 2).map((url, idx) => (
          <div key={`${node.path}-cov-${idx}`} className="overflow-hidden bg-[#EEEEEC] dark:bg-[#09090B]">
            <FolderCoverTile src={url} alt={`${node.name} preview ${idx + 1}`} />
          </div>
        ))}
      </div>
    );
  }

  if (urls.length === 1) {
    return (
      <div className="w-full h-full overflow-hidden bg-[#EEEEEC] dark:bg-[#09090B]">
        <FolderCoverTile src={urls[0]} alt={`${node.name} cover preview`} />
      </div>
    );
  }

  return (
    <div className="w-full h-full bg-[#EEEEEC] dark:bg-[#0F0F13] flex items-center justify-center">
      <Folder className="w-8 h-8 text-zinc-400 dark:text-zinc-600" />
    </div>
  );
};

export interface FolderBreadcrumbBarProps {
  rootLabel: string;
  currentFolderPath: string;
  browseMode: FolderBrowseMode;
  includeNestedInFolder: boolean;
  currentHasSubfolders: boolean;
  showSidebar: boolean;
  totalCount: number;
  ariaLabel?: string;
  itemNoun?: string;
  nestedToggleLabel?: string;
  nestedToggleShortLabel?: string;
  onToggleSidebar: () => void;
  onNavigateFolder: (path: string) => void;
  onChangeBrowseMode: (mode: FolderBrowseMode) => void;
  onToggleIncludeNested: () => void;
}

export const FolderBreadcrumbBar: React.FC<FolderBreadcrumbBarProps> = ({
  rootLabel,
  currentFolderPath,
  browseMode,
  includeNestedInFolder,
  currentHasSubfolders,
  showSidebar,
  totalCount,
  ariaLabel = 'Folder breadcrumbs',
  itemNoun = 'photos',
  nestedToggleLabel = 'Show nested photos',
  nestedToggleShortLabel = 'Nested',
  onToggleSidebar,
  onNavigateFolder,
  onChangeBrowseMode,
  onToggleIncludeNested,
}) => {
  const breadcrumbs = getFolderBreadcrumbs(currentFolderPath, rootLabel);
  const parentPath = getParentFolderPath(currentFolderPath);

  return (
    <div className="px-3 sm:px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 bg-white/70 dark:bg-[#111115]/60">
      <div className="flex items-center gap-1.5 min-w-0 flex-1 basis-full lg:basis-auto">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-pressed={showSidebar}
          aria-label={showSidebar ? 'Hide folder tree sidebar' : 'Show folder tree sidebar'}
          className={`h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
            showSidebar
              ? 'bg-[#EEEEEC] dark:bg-[#1E1E26] border-[#E2E2DF] dark:border-white/[0.12] text-[#111113] dark:text-[#F4F4F6]'
              : 'bg-transparent border-transparent text-zinc-600 dark:text-zinc-400 hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06] hover:text-[#111113] dark:hover:text-white'
          }`}
        >
          <PanelLeft className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          <span className="hidden sm:inline">Folders</span>
        </button>

        {browseMode === 'folders' && (
          <>
            <button
              type="button"
              disabled={parentPath === null}
              onClick={() => {
                if (parentPath !== null) onNavigateFolder(parentPath);
              }}
              aria-label="Go to parent folder"
              title="Up one folder"
              className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#E2E2DF] dark:border-white/[0.08] bg-white dark:bg-[#18181D] text-zinc-700 dark:text-zinc-300 hover:border-blue-500/60 hover:text-[#111113] dark:hover:text-white disabled:opacity-35 disabled:cursor-not-allowed transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <CornerLeftUp className="w-3.5 h-3.5" />
            </button>

            <nav
              aria-label={ariaLabel}
              className="fv-mobile-rail flex items-center gap-0.5 min-w-0 py-0.5"
            >
              {breadcrumbs.map((crumb, idx) => {
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <React.Fragment key={crumb.path || '__root__'}>
                    {idx > 0 && (
                      <ChevronRight
                        aria-hidden="true"
                        className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-600 shrink-0"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => onNavigateFolder(crumb.path)}
                      aria-current={isLast ? 'location' : undefined}
                      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                        isLast
                          ? 'font-semibold text-[#111113] dark:text-[#F4F4F6] bg-[#EEEEEC] dark:bg-white/[0.08]'
                          : 'font-medium text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white hover:bg-[#EEEEEC]/70 dark:hover:bg-white/[0.05]'
                      }`}
                    >
                      {idx === 0 && (
                        <FolderOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                      )}
                      <span className="max-w-[180px] truncate">{crumb.label}</span>
                    </button>
                  </React.Fragment>
                );
              })}
            </nav>
          </>
        )}

        {browseMode === 'flat' && (
          <div className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400 min-w-0 px-1">
            <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
              All {itemNoun} in {rootLabel}
            </span>
            <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
              · {totalCount}
            </span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 max-w-full">
        {browseMode === 'folders' && currentHasSubfolders && (
          <label className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer whitespace-nowrap shrink-0">
            <input
              type="checkbox"
              checked={includeNestedInFolder}
              onChange={onToggleIncludeNested}
              className="accent-blue-600"
            />
            <span className="sm:hidden">{nestedToggleShortLabel}</span>
            <span className="hidden sm:inline">{nestedToggleLabel}</span>
          </label>
        )}

        <div
          role="group"
          aria-label="Folder organization mode"
          className="inline-flex p-0.5 rounded-lg bg-[#EEEEEC] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] shrink-0"
        >
          {(
            [
              { id: 'folders', label: 'By Folder', icon: FolderTree },
              { id: 'flat', label: 'All', icon: LayoutGrid },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = browseMode === id;
            const pillId = `folder-browse-mode-${ariaLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChangeBrowseMode(id)}
                aria-pressed={active}
                className={`relative inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer fv-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  active
                    ? 'text-[#111113] dark:text-white'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={pillId}
                    transition={{ type: 'spring', stiffness: 480, damping: 36, mass: 0.8 }}
                    className="absolute inset-0 rounded-md bg-white dark:bg-[#1E1E26] shadow-xs pointer-events-none"
                  />
                )}
                <Icon className="relative z-10 w-3.5 h-3.5" />
                <span className="relative z-10">{label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

interface FolderTreeSidebarProps {
  root: FolderTreeNode;
  currentFolderPath: string;
  browseMode: FolderBrowseMode;
  expandedPaths: Set<string>;
  ariaLabel?: string;
  allLabel?: string;
  onSelectFolder: (path: string) => void;
  onSelectAllFlat: () => void;
  onToggleExpand: (path: string) => void;
  onExpandAll?: () => void;
  onCollapseAll?: () => void;
}

export const FolderTreeSidebar: React.FC<FolderTreeSidebarProps> = ({
  root,
  currentFolderPath,
  browseMode,
  expandedPaths,
  ariaLabel = 'Folder structure',
  allLabel = 'All Photos',
  onSelectFolder,
  onSelectAllFlat,
  onToggleExpand,
  onExpandAll,
  onCollapseAll,
}) => {
  const treePillId = `folder-tree-active-${ariaLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

  const renderNode = (node: FolderTreeNode): React.ReactNode => {
    const hasChildren = node.children.length > 0;
    const isExpanded = expandedPaths.has(node.path);
    const isActive = browseMode === 'folders' && currentFolderPath === node.path;
    const indentPx = Math.min(node.depth, 6) * 14;

    return (
      <li key={node.path || '__root__'} role="treeitem" aria-expanded={hasChildren ? isExpanded : undefined} aria-selected={isActive}>
        <div
          className={`relative flex items-center gap-0.5 pr-2 py-1 rounded-lg transition-colors duration-150 ${
            isActive
              ? 'text-blue-700 dark:text-blue-300'
              : 'text-zinc-700 dark:text-zinc-300 hover:bg-[#EEEEEC] dark:hover:bg-white/[0.05]'
          }`}
          style={{ paddingLeft: `${6 + indentPx}px` }}
        >
          {isActive && (
            <motion.span
              layoutId={treePillId}
              transition={{ type: 'spring', stiffness: 460, damping: 36, mass: 0.85 }}
              className="absolute inset-0 rounded-lg bg-blue-50 dark:bg-blue-950/45 pointer-events-none"
            />
          )}
          {hasChildren ? (
            <button
              type="button"
              onClick={() => onToggleExpand(node.path)}
              aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${node.name}`}
              className="relative z-10 w-5 h-5 inline-flex items-center justify-center rounded hover:bg-black/5 dark:hover:bg-white/10 text-zinc-400 hover:text-[#111113] dark:hover:text-white shrink-0 cursor-pointer fv-press"
            >
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-150 ease-out ${
                  isExpanded ? 'rotate-0' : '-rotate-90'
                }`}
              />
            </button>
          ) : (
            <span className="relative z-10 w-5 h-5 shrink-0" aria-hidden="true" />
          )}

          <button
            type="button"
            onClick={() => onSelectFolder(node.path)}
            className="relative z-10 flex-1 min-w-0 flex items-center justify-between gap-2 py-0.5 text-left text-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
          >
            <span className="flex items-center gap-1.5 min-w-0">
              {isActive || (hasChildren && isExpanded) ? (
                <FolderOpen
                  className={`w-3.5 h-3.5 shrink-0 transition-colors duration-150 ${
                    isActive ? 'text-blue-600 dark:text-blue-400' : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                />
              ) : (
                <Folder className="w-3.5 h-3.5 shrink-0 text-zinc-400 dark:text-zinc-500 transition-colors duration-150" />
              )}
              <span className={`truncate ${isActive ? 'font-semibold' : 'font-medium'}`}>
                {node.name}
              </span>
            </span>
            <span
              className={`font-mono tabular-nums text-[11px] shrink-0 transition-colors duration-150 ${
                isActive ? 'text-blue-700 dark:text-blue-300' : 'text-zinc-400 dark:text-zinc-500'
              }`}
              title={`${node.totalCount} photo(s)${node.totalOtherFileCount ? `, ${node.totalOtherFileCount} other file(s)` : ''} inside ${node.name}`}
            >
              {node.folderSkipped
                ? '—'
                : node.totalCount > 0
                  ? node.totalCount
                  : node.totalOtherFileCount || 0}
            </span>
          </button>
        </div>

        {hasChildren && isExpanded && (
          <ul role="group" className="mt-0.5 space-y-0.5 fv-tree-branch">
            {node.children.map((child) => renderNode(child))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <aside
      aria-label={ariaLabel}
      className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-3 lg:sticky lg:top-4 self-start max-h-[70vh] overflow-y-auto"
    >
      <div className="px-2 pb-2 mb-2 border-b border-[#E2E2DF]/70 dark:border-white/[0.06] space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] whitespace-nowrap">
            Folder Structure
          </span>
          <span
            className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0"
            title={`${root.totalCount} media item(s)${root.totalOtherFileCount ? `, ${root.totalOtherFileCount} other file(s)` : ''}`}
          >
            {root.totalCount}
          </span>
        </div>
        {onExpandAll && onCollapseAll && root.children.some((c) => c.children.length > 0) && (
          <div className="flex items-center gap-2 text-[11px] font-medium">
            <button
              type="button"
              onClick={onExpandAll}
              className="text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white transition-colors cursor-pointer"
              title="Expand all nested folders"
            >
              Expand all
            </button>
            <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">·</span>
            <button
              type="button"
              onClick={onCollapseAll}
              className="text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white transition-colors cursor-pointer"
              title="Collapse all nested folders"
            >
              Collapse all
            </button>
          </div>
        )}
      </div>

      <div className="space-y-1">
        <button
          type="button"
          onClick={onSelectAllFlat}
          className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
            browseMode === 'flat'
              ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-semibold'
              : 'text-zinc-700 dark:text-zinc-300 hover:bg-[#EEEEEC] dark:hover:bg-white/[0.05] font-medium'
          }`}
        >
          <span className="flex items-center gap-1.5 min-w-0">
            <Layers
              className={`w-3.5 h-3.5 shrink-0 ${
                browseMode === 'flat'
                  ? 'text-blue-600 dark:text-blue-400'
                  : 'text-zinc-400 dark:text-zinc-500'
              }`}
            />
            <span className="truncate">{allLabel}</span>
          </span>
          <span className="font-mono tabular-nums text-[11px] opacity-80">{root.totalCount}</span>
        </button>

        <ul role="tree" aria-label="Folders" className="space-y-0.5 pt-1">
          {renderNode(root)}
        </ul>
      </div>
    </aside>
  );
};

interface FolderCardGridProps {
  folders: FolderTreeNode[];
  testId?: string;
  onOpenFolder: (path: string) => void;
  onDownloadFolder?: (folder: FolderTreeNode) => void;
  downloadingFolderPath?: string | null;
}

const FOLDER_CARDS_INITIAL_BATCH = 48;

export const FolderCardGrid: React.FC<FolderCardGridProps> = ({
  folders,
  testId = 'smb-folder-grid',
  onOpenFolder,
  onDownloadFolder,
  downloadingFolderPath,
}) => {
  const [visibleFoldersLimit, setVisibleFoldersLimit] = useState<number>(FOLDER_CARDS_INITIAL_BATCH);

  useEffect(() => {
    setVisibleFoldersLimit(FOLDER_CARDS_INITIAL_BATCH);
  }, [folders.length]);

  if (folders.length === 0) return null;

  const renderedFolders = folders.slice(0, visibleFoldersLimit);
  const remainingFolders = Math.max(0, folders.length - renderedFolders.length);

  return (
    <section aria-label="Subfolders" className="space-y-2.5">
      <div className="flex items-center justify-between px-0.5">
        <h2 className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
          Folders <span className="font-mono tabular-nums text-zinc-400 dark:text-zinc-500">({folders.length})</span>
        </h2>
      </div>

      <div
        data-testid={testId}
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4"
      >
        {renderedFolders.map((folder) => {
          const metaText = formatFolderMetaSummary(folder);
          const isDownloadingThis = downloadingFolderPath === folder.path;
          const isAnyDownloading = Boolean(downloadingFolderPath);
          const canDownload = Boolean(onDownloadFolder && (folder.totalCount > 0 || folder.totalOtherFileCount > 0));
          return (
            <div
              key={folder.path}
              className="relative group fv-surface border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/60 transition-colors rounded-xl overflow-hidden"
            >
              <button
                type="button"
                onClick={() => onOpenFolder(folder.path)}
                aria-label={`Open folder ${folder.name} (${metaText})`}
                className="w-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 block"
              >
                <div className="aspect-[16/10] bg-[#EEEEEC] dark:bg-[#09090B] overflow-hidden border-b border-[#E2E2DF]/70 dark:border-white/[0.06] relative">
                  <FolderMosaicPreview node={folder} />
                  {folder.folderSkipped && (
                    <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
                      <Lock className="w-5 h-5 text-white/90" />
                    </div>
                  )}
                </div>

                <div className="p-2.5 space-y-0.5 min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Folder className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                    <span className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
                      {folder.name}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
                    <span className="truncate">
                      {metaText}
                      {folder.folderTruncated ? ' · partial' : ''}
                    </span>
                    {folder.totalBytes > 0 && (
                      <span className="shrink-0 text-zinc-400 dark:text-zinc-500">
                        {formatBytesCompact(folder.totalBytes)}
                      </span>
                    )}
                  </div>
                </div>
              </button>

              {canDownload && (
                <button
                  type="button"
                  disabled={isAnyDownloading}
                  onClick={() => onDownloadFolder?.(folder)}
                  aria-label={`Download folder ${folder.name} as ZIP`}
                  title={`Download ${folder.name} (.ZIP)`}
                  className="absolute top-2.5 right-2.5 h-7 px-2 rounded-lg bg-black/60 hover:bg-blue-600 border border-white/20 disabled:opacity-55 text-white backdrop-blur-xs inline-flex items-center gap-1 text-[11px] font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  {isDownloadingThis ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden sm:inline">{isDownloadingThis ? 'Zipping' : 'ZIP'}</span>
                </button>
              )}
            </div>
          );
        })}
      </div>

      {remainingFolders > 0 && (
        <div className="pt-1 flex justify-center">
          <button
            type="button"
            onClick={() => setVisibleFoldersLimit((prev) => prev + FOLDER_CARDS_INITIAL_BATCH)}
            className="px-4 py-1.5 rounded-xl bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/60 text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] transition-colors cursor-pointer"
          >
            Show Next {Math.min(FOLDER_CARDS_INITIAL_BATCH, remainingFolders)} Folders ({remainingFolders} remaining)
          </button>
        </div>
      )}
    </section>
  );
};

interface OtherFilesSectionProps {
  files: SmbRemoteFileRecord[];
  sessionId: string;
  isVirtualDemo: boolean;
  onDownloadDemoFile?: (file: SmbRemoteFileRecord) => void;
}

const OTHER_FILES_INITIAL_BATCH = 60;

export const OtherFilesSection: React.FC<OtherFilesSectionProps> = ({
  files,
  sessionId,
  isVirtualDemo,
  onDownloadDemoFile,
}) => {
  const [visibleLimit, setVisibleLimit] = useState<number>(OTHER_FILES_INITIAL_BATCH);

  useEffect(() => {
    setVisibleLimit(OTHER_FILES_INITIAL_BATCH);
  }, [files.length]);

  if (files.length === 0) return null;

  const renderedFiles = files.slice(0, visibleLimit);
  const remaining = Math.max(0, files.length - renderedFiles.length);

  return (
    <section aria-label="Other files in folder" className="space-y-2.5 animate-fadeIn">
      <h2 className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 px-0.5">
        Other Files <span className="font-mono tabular-nums text-zinc-400 dark:text-zinc-500">({files.length})</span>
      </h2>

      <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E2E2DF] dark:border-white/[0.08] text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                <th className="py-2 pl-4 pr-3">File</th>
                <th className="py-2 px-3 hidden sm:table-cell">Type</th>
                <th className="py-2 px-3 hidden md:table-cell">Size</th>
                <th className="py-2 px-3 hidden lg:table-cell">Modified</th>
                <th className="py-2 pl-3 pr-4 text-right">Download</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E2DF]/70 dark:divide-white/[0.06] text-xs">
              {renderedFiles.map((file) => (
                <tr
                  key={file.relativePath}
                  className="hover:bg-[#F6F6F4] dark:hover:bg-white/[0.03] transition-colors"
                >
                  <td className="py-2 pl-4 pr-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      <span className="font-medium text-[#111113] dark:text-[#F4F4F6] truncate max-w-[260px]">
                        {file.filename}
                      </span>
                    </div>
                  </td>
                  <td className="py-2 px-3 hidden sm:table-cell font-mono text-zinc-500 dark:text-zinc-400">
                    {file.ext}
                  </td>
                  <td className="py-2 px-3 hidden md:table-cell font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    {formatBytesCompact(file.sizeBytes)}
                  </td>
                  <td className="py-2 px-3 hidden lg:table-cell font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    {formatGalleryDate(file.lastModified)}
                  </td>
                  <td className="py-2 pl-3 pr-4 text-right">
                    {!isVirtualDemo && sessionId ? (
                      <a
                        href={buildSmbFileDownloadUrl(sessionId, file.relativePath)}
                        download={file.filename}
                        aria-label={`Download ${file.filename}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F6F6F4] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/60 text-[11px] font-semibold text-[#111113] dark:text-[#F4F4F6] transition-colors"
                      >
                        <Download className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                        <span>Save</span>
                      </a>
                    ) : onDownloadDemoFile ? (
                      <button
                        type="button"
                        onClick={() => onDownloadDemoFile(file)}
                        aria-label={`Download ${file.filename}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F6F6F4] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/60 text-[11px] font-semibold text-[#111113] dark:text-[#F4F4F6] transition-colors cursor-pointer"
                      >
                        <Download className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                        <span>Save</span>
                      </button>
                    ) : (
                      <span className="text-[11px] text-zinc-400 font-mono">Demo</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {remaining > 0 && (
        <div className="pt-1 flex justify-center">
          <button
            type="button"
            onClick={() => setVisibleLimit((prev) => prev + OTHER_FILES_INITIAL_BATCH)}
            className="px-4 py-1.5 rounded-xl bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/60 text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] transition-colors cursor-pointer"
          >
            Load Next {Math.min(OTHER_FILES_INITIAL_BATCH, remaining)} Files ({remaining} remaining)
          </button>
        </div>
      )}
    </section>
  );
};

interface LocalOtherFilesSectionProps {
  files: LocalOtherFileRecord[];
  showFolderColumn?: boolean;
}

export const LocalOtherFilesSection: React.FC<LocalOtherFilesSectionProps> = ({
  files,
  showFolderColumn = false,
}) => {
  const [visibleLimit, setVisibleLimit] = useState<number>(OTHER_FILES_INITIAL_BATCH);

  useEffect(() => {
    setVisibleLimit(OTHER_FILES_INITIAL_BATCH);
  }, [files.length]);

  if (files.length === 0) return null;

  const renderedFiles = files.slice(0, visibleLimit);
  const remaining = Math.max(0, files.length - renderedFiles.length);

  return (
    <section aria-label="Other files in folder" data-testid="local-other-files" className="space-y-2.5 animate-fadeIn">
      <h2 className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 px-0.5">
        Other Files <span className="font-mono tabular-nums text-zinc-400 dark:text-zinc-500">({files.length})</span>
      </h2>

      <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E2E2DF] dark:border-white/[0.08] text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                <th className="py-2 pl-4 pr-3">File</th>
                {showFolderColumn && (
                  <th className="py-2 px-3 hidden sm:table-cell">Folder</th>
                )}
                <th className="py-2 px-3 hidden sm:table-cell">Type</th>
                <th className="py-2 px-3 hidden md:table-cell">Size</th>
                <th className="py-2 px-3 hidden lg:table-cell">Modified</th>
                <th className="py-2 pl-3 pr-4 text-right">Save</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E2DF]/70 dark:divide-white/[0.06] text-xs">
              {renderedFiles.map((file) => (
                <tr
                  key={file.id}
                  className="hover:bg-[#F6F6F4] dark:hover:bg-white/[0.03] transition-colors"
                >
                  <td className="py-2 pl-4 pr-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      <span className="font-medium text-[#111113] dark:text-[#F4F4F6] truncate max-w-[260px]">
                        {file.filename}
                      </span>
                    </div>
                  </td>
                  {showFolderColumn && (
                    <td className="py-2 px-3 hidden sm:table-cell text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                      {file.subfolder || 'Root'}
                    </td>
                  )}
                  <td className="py-2 px-3 hidden sm:table-cell font-mono text-zinc-500 dark:text-zinc-400">
                    {file.ext}
                  </td>
                  <td className="py-2 px-3 hidden md:table-cell font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    {formatBytesCompact(file.sizeBytes)}
                  </td>
                  <td className="py-2 px-3 hidden lg:table-cell font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    {formatGalleryDate(file.lastModified)}
                  </td>
                  <td className="py-2 pl-3 pr-4 text-right">
                    {file.downloadUrl ? (
                      <a
                        href={file.downloadUrl}
                        download={file.filename}
                        aria-label={`Download ${file.filename}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F6F6F4] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/60 text-[11px] font-semibold text-[#111113] dark:text-[#F4F4F6] transition-colors"
                      >
                        <Download className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                        <span>Save</span>
                      </a>
                    ) : (
                      <span className="text-[11px] text-zinc-400 font-mono">Local</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {remaining > 0 && (
        <div className="pt-1 flex justify-center">
          <button
            type="button"
            onClick={() => setVisibleLimit((prev) => prev + OTHER_FILES_INITIAL_BATCH)}
            className="px-4 py-1.5 rounded-xl bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/60 text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] transition-colors cursor-pointer"
          >
            Load Next {Math.min(OTHER_FILES_INITIAL_BATCH, remaining)} Files ({remaining} remaining)
          </button>
        </div>
      )}
    </section>
  );
};
