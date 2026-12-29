'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { motion } from 'motion/react';
import {
  Camera,
  FolderOpen,
  LayoutGrid,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import type { WorkspaceTabId } from '@/utils/editor/unifiedEditorLogic';
import {
  PRIMARY_MOBILE_BOTTOM_TABS,
  getActiveMobileBottomTab,
  isMobileMoreTabActive,
  type MobileBottomTabId,
} from '@/utils/core/mobileNavLogic';

interface MobileBottomNavProps {
  activeTab: WorkspaceTabId;
  isDrawerOpen: boolean;
  onSelectTab: (tab: WorkspaceTabId) => void;
  onPrefetchTab?: (tab: WorkspaceTabId) => void;
  onOpenMore: () => void;
}

const TAB_ICONS: Record<MobileBottomTabId, React.ComponentType<{ className?: string }>> = {
  scraper: Camera,
  gallery: FolderOpen,
  editor: SlidersHorizontal,
  generate: Sparkles,
  more: LayoutGrid,
};

/**
 * Native-style frosted bottom tab bar for phone viewports (< md).
 * Anchors the 4 core studios + "More" drawer trigger inside the thumb zone.
 */
export const MobileBottomNav: React.FC<MobileBottomNavProps> = React.memo(({
  activeTab,
  isDrawerOpen,
  onSelectTab,
  onPrefetchTab,
  onOpenMore,
}) => {
  const activeBottomId = getActiveMobileBottomTab(activeTab, isDrawerOpen);
  const secondaryActive = isMobileMoreTabActive(activeTab);

  return (
    <nav
      aria-label="Primary mobile navigation"
      data-testid="mobile-bottom-nav"
      className="fixed inset-x-0 bottom-0 z-40 md:hidden bg-[var(--fv-header-bg)] backdrop-blur-2xl border-t border-[var(--fv-border)] pb-safe shadow-[0_-8px_24px_-12px_rgba(0,0,0,0.28)]"
    >
      <div className="h-[60px] px-1.5 grid grid-cols-5 items-center">
        {PRIMARY_MOBILE_BOTTOM_TABS.map((tab) => {
          const Icon = TAB_ICONS[tab.id];
          const isActive = activeBottomId === tab.id;
          const showSecondaryDot = tab.id === 'more' && secondaryActive && !isDrawerOpen;

          return (
            <button
              key={tab.id}
              type="button"
              data-testid={`mobile-bottom-tab-${tab.id}`}
              aria-label={tab.ariaLabel}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => {
                if (tab.targetTab) {
                  onSelectTab(tab.targetTab);
                } else {
                  onOpenMore();
                }
              }}
              onTouchStart={() => {
                if (tab.targetTab) onPrefetchTab?.(tab.targetTab);
              }}
              className={`relative h-[52px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                isActive
                  ? 'text-blue-600 dark:text-blue-400'
                  : 'text-[#64646D] dark:text-[#8E909C] active:text-[#111113] dark:active:text-white'
              }`}
            >
              <span
                className={`relative w-11 h-7 rounded-full flex items-center justify-center transition-colors ${
                  isActive ? 'bg-blue-600/12 dark:bg-blue-500/18' : ''
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="mobile-bottom-tab-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    className="absolute inset-0 rounded-full bg-blue-600/12 dark:bg-blue-500/18"
                  />
                )}
                <Icon className="relative z-10 w-[19px] h-[19px] stroke-[2]" />
                {showSecondaryDot && (
                  <span
                    aria-hidden="true"
                    className="absolute top-1 right-2 w-1.5 h-1.5 rounded-full bg-blue-600 dark:bg-blue-400"
                  />
                )}
              </span>
              <span
                className={`text-[10px] leading-none tracking-tight ${
                  isActive ? 'font-bold' : 'font-medium'
                }`}
              >
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
});

MobileBottomNav.displayName = 'MobileBottomNav';
