'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Command, Settings, X } from 'lucide-react';
import type { WorkspaceTabId } from '@/utils/editor/unifiedEditorLogic';
import { SIDEBAR_PARTITION_GROUPS } from '@/utils/editor/unifiedEditorLogic';
import { FrameVaultLogo } from '@/components/layout/FrameVaultLogo';
import { STUDIO_NAV_ITEMS } from '@/components/layout/StudioSidebar';
import { SidebarAccountFooter } from '@/components/layout/SidebarAccountFooter';

interface MobileNavDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab: WorkspaceTabId;
  onSelectTab: (tab: WorkspaceTabId) => void;
  onPrefetchTab?: (tab: WorkspaceTabId) => void;
  onOpenCommandPalette: () => void;
  extractedCount: number;
  themeName?: string;
  onOpenSettingsSection?: (sectionId: 'settings-section-account' | 'settings-section-backup') => void;
  onNotify?: (message: string) => void;
}

/**
 * Slide-over grouped studio navigation drawer for mobile and compact tablet viewports (< md).
 * Replaces the cramped horizontal scrolling header strip while reusing the canonical sidebar partitions.
 */
export const MobileNavDrawer: React.FC<MobileNavDrawerProps> = React.memo(({
  isOpen,
  onClose,
  activeTab,
  onSelectTab,
  onPrefetchTab,
  onOpenCommandPalette,
  extractedCount,
  themeName = 'Obsidian Atelier',
  onOpenSettingsSection,
  onNotify,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Let an open profile popover inside the drawer consume Escape first.
      if (document.querySelector('[data-testid="sidebar-profile-popover"]')) return;
      onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  const handleSelect = (tab: WorkspaceTabId) => {
    onSelectTab(tab);
    onClose();
  };

  const handleOpenSettingsSection = (
    sectionId: 'settings-section-account' | 'settings-section-backup'
  ) => {
    onClose();
    onOpenSettingsSection?.(sectionId);
  };

  const handleQuickJump = () => {
    onClose();
    onOpenCommandPalette();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Studio Navigation Menu"
          data-testid="mobile-nav-drawer"
        >
          {/* Scrim Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            onClick={onClose}
            aria-hidden="true"
            className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
          />

          {/* Slide-over Navigation Sheet */}
          <motion.aside
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ type: 'spring', stiffness: 420, damping: 38, mass: 0.9 }}
            className="relative z-10 w-[min(86vw,304px)] max-w-full h-full pt-safe pb-safe flex flex-col bg-[#FBFBFA] dark:bg-[#0D0D10] border-r border-[var(--fv-border)] shadow-2xl select-none"
          >
            {/* Brand Header + Close */}
            <div className="h-14 px-4 flex items-center justify-between gap-2 border-b border-[var(--fv-border)] shrink-0">
              <button
                type="button"
                onClick={() => handleSelect('scraper')}
                className="flex items-center gap-2.5 text-[#111113] dark:text-[#F4F4F6] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-md min-w-0"
                aria-label="FrameVault Home"
              >
                <FrameVaultLogo className="w-7 h-7 shrink-0" />
                <span className="font-display font-bold text-[15px] tracking-tight truncate">
                  FrameVault
                </span>
              </button>

              <div className="flex items-center gap-2 shrink-0">
                {extractedCount > 0 && (
                  <span className="text-[11px] font-mono tabular-nums text-blue-600 dark:text-blue-400 font-semibold">
                    {extractedCount} img
                  </span>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  data-testid="mobile-nav-close"
                  aria-label="Close studio navigation menu"
                  className="w-10 h-10 rounded-lg flex items-center justify-center text-[#52525B] dark:text-[#989AA6] hover:text-[#111113] dark:hover:text-white hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Spotlight Quick Jump Trigger */}
            <div className="px-3.5 pt-3 pb-1.5 shrink-0">
              <button
                type="button"
                onClick={handleQuickJump}
                data-testid="mobile-nav-quick-jump"
                className="w-full min-h-[44px] px-3 flex items-center justify-between gap-2 rounded-xl bg-white dark:bg-[#141418] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-medium text-[#64646D] dark:text-[#989AA6] hover:text-[#111113] dark:hover:text-white transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 truncate">
                  <Command className="w-3.5 h-3.5 opacity-75 shrink-0" />
                  <span className="truncate">Quick jump or search...</span>
                </span>
              </button>
            </div>

            {/* Grouped Studio List */}
            <nav
              aria-label="Mobile Studio Groups"
              className="flex-1 overflow-y-auto px-3.5 py-2.5 space-y-4 overscroll-contain"
            >
              {SIDEBAR_PARTITION_GROUPS.map((group, groupIdx) => {
                const items = STUDIO_NAV_ITEMS.filter((it) => it.group === group);
                return (
                  <div
                    key={group}
                    data-testid={`mobile-nav-group-${group.toLowerCase().replace(/\s+/g, '-')}`}
                    className={
                      groupIdx > 0
                        ? 'pt-3 border-t border-[#E2E2DF]/75 dark:border-white/[0.06] space-y-1'
                        : 'space-y-1'
                    }
                  >
                    <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#7A7A84] dark:text-[#787A86]">
                      {group}
                    </div>

                    {items.map((item) => {
                      const Icon = item.icon;
                      const isActive = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          id={`tab-mobile-${item.id}`}
                          data-testid={`mobile-nav-item-${item.id}`}
                          aria-current={isActive ? 'page' : undefined}
                          onClick={() => handleSelect(item.id)}
                          onTouchStart={() => onPrefetchTab?.(item.id)}
                          onFocus={() => onPrefetchTab?.(item.id)}
                          className={`w-full min-h-[44px] px-2.5 py-2 rounded-xl flex items-center gap-3 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                            isActive
                              ? 'bg-white dark:bg-[#17171C] border border-[#E2E2DF] dark:border-white/[0.1] shadow-[0_1px_2px_rgba(0,0,0,0.03)] text-[#111113] dark:text-white'
                              : 'border border-transparent text-[#52525B] dark:text-[#989AA6] hover:bg-[#EEEEEC]/75 dark:hover:bg-white/[0.05] hover:text-[#111113] dark:hover:text-[#F4F4F6]'
                          }`}
                        >
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                              isActive
                                ? 'bg-blue-600/12 text-blue-600 dark:text-blue-400'
                                : 'bg-[#F0F0ED] dark:bg-white/[0.04] text-[#71717A] dark:text-[#8E909C]'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="text-[13px] font-semibold leading-tight truncate">
                              {item.label}
                            </div>
                            <div className="text-[11px] text-[#7A7A84] dark:text-[#787A86] leading-tight truncate mt-0.5">
                              {item.subtitle}
                            </div>
                          </div>

                          {isActive && (
                            <span
                              aria-hidden="true"
                              className="w-1.5 h-1.5 rounded-full bg-blue-600 dark:bg-blue-400 shrink-0 mr-1"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </nav>

            {/* Pinned Bottom Section: Settings & Active Local Profile Chip */}
            <div className="shrink-0 border-t border-[#E2E2DF]/75 dark:border-white/[0.06] pt-2 space-y-1.5">
              <div className="px-3.5">
                <button
                  type="button"
                  id="tab-mobile-settings"
                  data-testid="mobile-nav-item-settings"
                  aria-current={activeTab === 'settings' ? 'page' : undefined}
                  onClick={() => handleSelect('settings')}
                  onTouchStart={() => onPrefetchTab?.('settings')}
                  onFocus={() => onPrefetchTab?.('settings')}
                  className={`w-full min-h-[44px] px-2.5 py-2 rounded-xl flex items-center gap-3 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    activeTab === 'settings'
                      ? 'bg-white dark:bg-[#17171C] border border-[#E2E2DF] dark:border-white/[0.1] shadow-[0_1px_2px_rgba(0,0,0,0.03)] text-[#111113] dark:text-white'
                      : 'border border-transparent text-[#52525B] dark:text-[#989AA6] hover:bg-[#EEEEEC]/75 dark:hover:bg-white/[0.05] hover:text-[#111113] dark:hover:text-[#F4F4F6]'
                  }`}
                >
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      activeTab === 'settings'
                        ? 'bg-blue-600/12 text-blue-600 dark:text-blue-400'
                        : 'bg-[#F0F0ED] dark:bg-white/[0.04] text-[#71717A] dark:text-[#8E909C]'
                    }`}
                  >
                    <Settings className="w-4 h-4" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-semibold leading-tight truncate">
                      Settings
                    </div>
                    <div className="text-[11px] text-[#7A7A84] dark:text-[#787A86] leading-tight truncate mt-0.5">
                      Themes, AI engines, presets & studio
                    </div>
                  </div>

                  {activeTab === 'settings' && (
                    <span
                      aria-hidden="true"
                      className="w-1.5 h-1.5 rounded-full bg-blue-600 dark:bg-blue-400 shrink-0 mr-1"
                    />
                  )}
                </button>
              </div>

              <SidebarAccountFooter
                collapsed={false}
                onOpenSettingsSection={handleOpenSettingsSection}
                onNotify={onNotify}
              />
              <div className="py-2 px-4 border-t border-[var(--fv-border)] text-[10px] text-[#64646D] dark:text-[#7A7C88] flex items-center justify-between">
                <span className="truncate">{themeName}</span>
                <span className="font-mono tabular-nums shrink-0">
                  {STUDIO_NAV_ITEMS.length} studios
                </span>
              </div>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
});

MobileNavDrawer.displayName = 'MobileNavDrawer';
