'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef } from 'react';
import { AnimatePresence, m } from 'motion/react';
import {
  Activity,
  ChevronRight,
  Command,
  CornerLeftUp,
  FolderOpen,
  Layers,
  Loader2,
  Menu,
  Moon,
  Sun,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { FrameVaultLogo } from '@/components/layout/FrameVaultLogo';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import { useBackgroundJobs } from '@/hooks/useBackgroundJobs';
import {
  buildHeaderBreadcrumbSegments,
  getHeaderUpFolderTarget,
} from '@/utils/core/headerBreadcrumbLogic';

import type { WorkspaceTabId } from '@/utils/editor/unifiedEditorLogic';

export type { WorkspaceTabId };

const GITHUB_REPO_URL =
  process.env.NEXT_PUBLIC_GITHUB_REPO_URL?.trim() || 'https://github.com/PROuserR/FrameVault';

function GitHubIcon({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
    </svg>
  );
}

interface HeaderProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  activeTab: WorkspaceTabId;
  onSelectTab: (tab: WorkspaceTabId) => void;
  onOpenCommandPalette: () => void;
  onOpenMobileMenu?: () => void;
  isMobileMenuOpen?: boolean;
  activeClientJobsCount?: number;
}

const TAB_LABELS: Record<WorkspaceTabId, string> = {
  scraper: 'Capture Studio',
  gallery: 'Gallery',
  editor: 'Photo Editor',
  gif: 'GIF89a Motion',
  classifier: 'Face & ID Sort',
  generate: 'AI Gen & Edit',
  pixelblast: 'Pixel Blast',
  docs: 'User Manual & Docs',
  settings: 'Settings',
};

export const Header: React.FC<HeaderProps> = React.memo(({
  theme,
  onToggleTheme,
  activeTab,
  onSelectTab,
  onOpenCommandPalette,
  onOpenMobileMenu,
  isMobileMenuOpen = false,
  activeClientJobsCount = 0,
}) => {
  const { galleryActiveSource, headerFolderNavBySource } = useWorkspaceStore(
    useShallow((s) => ({
      galleryActiveSource: s.galleryActiveSource,
      headerFolderNavBySource: s.headerFolderNavBySource,
    }))
  );

  const { activeJobsCount: activeServerJobsCount, isDrawerOpen, toggleDrawer, syncJobs } =
    useBackgroundJobs();
  const totalActiveJobs = activeServerJobsCount + activeClientJobsCount;

  useEffect(() => {
    void syncJobs();
  }, [syncJobs]);

  const activeFolderNav =
    activeTab === 'gallery' ? headerFolderNavBySource[galleryActiveSource] : null;

  const breadcrumbSegments = useMemo(
    () =>
      buildHeaderBreadcrumbSegments({
        activeTab,
        tabLabel: TAB_LABELS[activeTab],
        folderNav: activeFolderNav,
      }),
    [activeTab, activeFolderNav]
  );

  const upFolderTarget = useMemo(
    () => (activeTab === 'gallery' ? getHeaderUpFolderTarget(activeFolderNav) : null),
    [activeTab, activeFolderNav]
  );

  const desktopNavRef = useRef<HTMLElement | null>(null);
  const mobileNavRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!activeFolderNav) return;
    const scrollToEnd = (el: HTMLElement | null) => {
      if (!el) return;
      el.scrollLeft = el.scrollWidth;
    };
    scrollToEnd(desktopNavRef.current);
    scrollToEnd(mobileNavRef.current);
  }, [activeFolderNav]);

  const handleSelectSegment = (segment: (typeof breadcrumbSegments)[number]) => {
    if (segment.kind === 'home' && segment.tabTarget) {
      onSelectTab(segment.tabTarget);
      return;
    }
    if (segment.folderPath !== undefined && activeFolderNav) {
      activeFolderNav.onNavigateFolder(segment.folderPath);
    }
  };

  return (
    <header className="sticky top-0 z-40 pt-safe bg-[var(--fv-header-bg)] backdrop-blur-xl border-b border-[var(--fv-border)] transition-colors">
      <div className="px-3 sm:px-6 lg:px-8 h-12 md:h-14 flex items-center justify-between gap-2 sm:gap-4">
        {/* Left: Active Studio Identity (mobile) OR Desktop Contextual Breadcrumb */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={onOpenMobileMenu ?? onOpenCommandPalette}
            data-testid="mobile-nav-trigger"
            aria-label="Open studio navigation menu"
            aria-haspopup="dialog"
            aria-expanded={isMobileMenuOpen}
            className="md:hidden w-9 h-9 flex items-center justify-center rounded-xl text-[#111113] dark:text-[#F4F4F6] hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] active:scale-95 transition-all cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <Menu className="w-[18px] h-[18px]" />
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('scraper')}
            className="md:hidden flex items-center gap-1.5 text-[#111113] dark:text-[#F4F4F6] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-md"
            aria-label="FrameVault Home"
          >
            <FrameVaultLogo className="w-6 h-6 shrink-0" />
          </button>

          <button
            type="button"
            onClick={onOpenMobileMenu ?? onOpenCommandPalette}
            aria-label={`Current studio ${TAB_LABELS[activeTab]}, tap to switch`}
            className="md:hidden font-display font-bold text-[15px] tracking-tight text-[#111113] dark:text-[#F4F4F6] truncate cursor-pointer text-left"
          >
            {TAB_LABELS[activeTab]}
          </button>

          <nav
            ref={desktopNavRef}
            aria-label="Breadcrumb"
            data-testid="header-breadcrumb-nav"
            className="hidden md:flex items-center gap-1 text-xs sm:text-[13px] min-w-0 max-w-full overflow-x-auto fv-mobile-rail py-0.5"
          >
            {breadcrumbSegments.map((segment, idx) => {
              const isRootFolder = segment.id === 'folder-root';
              return (
                <React.Fragment key={segment.id}>
                  {idx > 0 && (
                    <ChevronRight
                      aria-hidden="true"
                      className="w-3.5 h-3.5 text-[#8E909C] shrink-0"
                    />
                  )}

                  {segment.kind === 'home' ? (
                    <button
                      type="button"
                      onClick={() => handleSelectSegment(segment)}
                      className="font-display font-semibold text-[#111113] dark:text-[#F4F4F6] hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer rounded-md px-1 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    >
                      {segment.label}
                    </button>
                  ) : segment.kind === 'studio' && !activeFolderNav ? (
                    <AnimatePresence mode="wait" initial={false}>
                      <m.span
                        key={activeTab}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                        className="font-medium text-[#64646D] dark:text-[#989AA6] truncate whitespace-nowrap"
                      >
                        {segment.label}
                      </m.span>
                    </AnimatePresence>
                  ) : segment.kind === 'flat-summary' ? (
                    <span
                      aria-current="location"
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#EEEEEC] dark:bg-white/[0.08] font-semibold text-[#111113] dark:text-[#F4F4F6] whitespace-nowrap shrink-0"
                    >
                      <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span>{segment.label}</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSelectSegment(segment)}
                      aria-current={segment.isCurrent ? 'location' : undefined}
                      title={segment.label}
                      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                        segment.isCurrent
                          ? 'font-semibold text-[#111113] dark:text-[#F4F4F6] bg-[#EEEEEC] dark:bg-white/[0.08]'
                          : 'font-medium text-[#64646D] dark:text-[#989AA6] hover:text-[#111113] dark:hover:text-white hover:bg-[#EEEEEC]/70 dark:hover:bg-white/[0.06]'
                      }`}
                    >
                      {isRootFolder && (
                        <FolderOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                      )}
                      <span className="max-w-[180px] truncate">{segment.label}</span>
                    </button>
                  )}
                </React.Fragment>
              );
            })}
          </nav>

          {activeTab === 'gallery' && activeFolderNav && upFolderTarget !== null && (
            <button
              type="button"
              data-testid="header-up-folder-btn"
              onClick={() => activeFolderNav.onNavigateFolder(upFolderTarget)}
              aria-label="Go to parent folder"
              title="Up one folder"
              className="hidden md:inline-flex items-center justify-center w-7 h-7 rounded-lg border border-[#E2E2DF] dark:border-white/[0.08] bg-white dark:bg-[#17171C] text-zinc-600 dark:text-zinc-300 hover:border-blue-500/60 hover:text-[#111113] dark:hover:text-white transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <CornerLeftUp className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Right Controls: Jobs Status Control + Quick Jump (mobile) + Theme Switch + GitHub Repo (desktop) */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleDrawer}
            data-testid="header-jobs-trigger"
            aria-haspopup="dialog"
            aria-expanded={isDrawerOpen}
            aria-label={
              totalActiveJobs > 0
                ? `Open Job Center (${totalActiveJobs} active job${totalActiveJobs === 1 ? '' : 's'})`
                : 'Open Job Center and worker monitor'
            }
            title={
              totalActiveJobs > 0
                ? `${totalActiveJobs} active background job${totalActiveJobs === 1 ? '' : 's'}`
                : 'Job Center & Workers'
            }
            className={`h-9 flex items-center justify-center gap-1.5 px-2.5 rounded-xl md:rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              totalActiveJobs > 0
                ? 'border-blue-500/45 bg-blue-600/10 text-blue-700 dark:text-blue-300 hover:bg-blue-600/15'
                : 'border-[#E2E2DF] dark:border-white/[0.09] bg-white dark:bg-[#17171C] text-[#52525B] hover:text-[#111113] dark:text-[#989AA6] dark:hover:text-white hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08]'
            }`}
          >
            {totalActiveJobs > 0 ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Activity className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="hidden sm:inline">Jobs</span>
            {totalActiveJobs > 0 && (
              <span className="font-mono tabular-nums text-[11px]">
                {totalActiveJobs}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenCommandPalette}
            aria-label="Open quick studio switcher"
            className="md:hidden w-9 h-9 flex items-center justify-center rounded-xl text-[#52525B] dark:text-[#989AA6] hover:text-[#111113] dark:hover:text-white hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] active:scale-95 transition-all cursor-pointer shrink-0"
          >
            <Command className="w-[18px] h-[18px]" />
          </button>

          <m.button
            type="button"
            onClick={onToggleTheme}
            whileTap={{ scale: 0.92 }}
            className="w-9 h-9 flex items-center justify-center text-[#52525B] hover:text-[#111113] dark:text-[#989AA6] dark:hover:text-white rounded-xl md:rounded-lg md:border md:border-[#E2E2DF] md:dark:border-white/[0.09] md:bg-white md:dark:bg-[#17171C] hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer shrink-0 overflow-hidden"
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          >
            <AnimatePresence mode="wait" initial={false}>
              <m.span
                key={theme}
                initial={{ opacity: 0, rotate: -45, scale: 0.75 }}
                animate={{ opacity: 1, rotate: 0, scale: 1 }}
                exit={{ opacity: 0, rotate: 45, scale: 0.75 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="inline-flex items-center justify-center"
              >
                {theme === 'dark' ? (
                  <Sun className="w-[18px] h-[18px] md:w-4 md:h-4" />
                ) : (
                  <Moon className="w-[18px] h-[18px] md:w-4 md:h-4" />
                )}
              </m.span>
            </AnimatePresence>
          </m.button>

          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="header-github-link"
            aria-label="Open FrameVault GitHub repository"
            title="View repository on GitHub"
            className="hidden md:flex items-center justify-center gap-2 px-3.5 h-9 text-xs font-semibold text-white bg-[#111113] hover:bg-[#27272B] dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
          >
            <GitHubIcon className="w-3.5 h-3.5 shrink-0" />
            <span>GitHub</span>
          </a>
        </div>
      </div>

      {/* Mobile Sticky Folder Path Bar */}
      {activeTab === 'gallery' && activeFolderNav && (
        <div
          data-testid="mobile-header-folder-bar"
          className="md:hidden border-t border-[var(--fv-border)]/70 px-3 py-1.5 flex items-center gap-1.5 min-w-0"
        >
          {upFolderTarget !== null && (
            <button
              type="button"
              data-testid="mobile-header-up-folder-btn"
              onClick={() => activeFolderNav.onNavigateFolder(upFolderTarget)}
              aria-label="Go to parent folder"
              title="Up one folder"
              className="h-7 w-7 inline-flex items-center justify-center rounded-lg border border-[#E2E2DF] dark:border-white/[0.08] bg-white dark:bg-[#18181D] text-zinc-700 dark:text-zinc-300 active:scale-95 transition-all shrink-0 cursor-pointer"
            >
              <CornerLeftUp className="w-3.5 h-3.5" />
            </button>
          )}

          <nav
            ref={mobileNavRef}
            aria-label="Mobile folder breadcrumbs"
            className="fv-mobile-rail flex items-center gap-0.5 min-w-0 flex-1 text-xs"
          >
            {breadcrumbSegments.map((segment, idx) => {
              const isRootFolder = segment.id === 'folder-root';
              return (
                <React.Fragment key={`m-${segment.id}`}>
                  {idx > 0 && (
                    <ChevronRight
                      aria-hidden="true"
                      className="w-3 h-3 text-[#8E909C] shrink-0"
                    />
                  )}
                  {segment.kind === 'flat-summary' ? (
                    <span
                      aria-current="location"
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#EEEEEC] dark:bg-white/[0.08] font-semibold text-[#111113] dark:text-[#F4F4F6] whitespace-nowrap shrink-0"
                    >
                      <Layers className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span>{segment.label}</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSelectSegment(segment)}
                      aria-current={segment.isCurrent ? 'location' : undefined}
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        segment.isCurrent
                          ? 'font-semibold text-[#111113] dark:text-[#F4F4F6] bg-[#EEEEEC] dark:bg-white/[0.08]'
                          : 'font-medium text-[#64646D] dark:text-[#989AA6] hover:text-[#111113] dark:hover:text-white'
                      }`}
                    >
                      {isRootFolder && (
                        <FolderOpen className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />
                      )}
                      <span className="max-w-[140px] truncate">{segment.label}</span>
                    </button>
                  )}
                </React.Fragment>
              );
            })}
          </nav>
        </div>
      )}
    </header>
  );
});

Header.displayName = 'Header';
