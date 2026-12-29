/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { WorkspaceTabId } from '@/utils/editor/unifiedEditorLogic';

export type MobileBottomTabId = Exclude<WorkspaceTabId, 'gif' | 'classifier' | 'pixelblast' | 'docs' | 'settings'> | 'more';

export interface MobileBottomTabDefinition {
  id: MobileBottomTabId;
  label: string;
  targetTab?: WorkspaceTabId;
  ariaLabel: string;
}

/**
 * Primary thumb-zone tabs shown in the fixed mobile bottom navigation bar (<= 5 items).
 * Remaining secondary studios (GIF89a, Face Sort, Pixel Blast, Docs, Settings) live under "More"
 * which opens the full grouped MobileNavDrawer sheet.
 */
export const PRIMARY_MOBILE_BOTTOM_TABS: readonly MobileBottomTabDefinition[] = [
  { id: 'scraper', label: 'Capture', targetTab: 'scraper', ariaLabel: 'Capture Studio' },
  { id: 'gallery', label: 'Gallery', targetTab: 'gallery', ariaLabel: 'Gallery' },
  { id: 'editor', label: 'Editor', targetTab: 'editor', ariaLabel: 'Photo Editor' },
  { id: 'generate', label: 'AI Gen', targetTab: 'generate', ariaLabel: 'AI Gen & Edit' },
  { id: 'more', label: 'More', ariaLabel: 'More studios and settings' },
] as const;

const PRIMARY_WORKSPACE_TAB_SET = new Set<WorkspaceTabId>(
  PRIMARY_MOBILE_BOTTOM_TABS.flatMap((t) => (t.targetTab ? [t.targetTab] : []))
);

/** Returns true when the active workspace tab is housed inside the mobile "More" drawer. */
export function isMobileMoreTabActive(activeTab: WorkspaceTabId): boolean {
  return !PRIMARY_WORKSPACE_TAB_SET.has(activeTab);
}

/** Resolves which bottom tab should render as active for a given workspace tab (or open drawer). */
export function getActiveMobileBottomTab(
  activeTab: WorkspaceTabId,
  isDrawerOpen: boolean
): MobileBottomTabId {
  if (isDrawerOpen) return 'more';
  return PRIMARY_WORKSPACE_TAB_SET.has(activeTab)
    ? (activeTab as MobileBottomTabId)
    : 'more';
}

/** Compact mobile sticky chrome metrics used to stay within the <= 15% viewport budget. */
export const MOBILE_HEADER_HEIGHT_PX = 48;
export const MOBILE_BOTTOM_NAV_HEIGHT_PX = 60;

export function getMobileStickyChromeRatio(viewportHeightPx: number): number {
  if (!Number.isFinite(viewportHeightPx) || viewportHeightPx <= 0) return 0;
  return (MOBILE_HEADER_HEIGHT_PX + MOBILE_BOTTOM_NAV_HEIGHT_PX) / viewportHeightPx;
}

export function isMobileStickyChromeWithinBudget(
  viewportHeightPx: number,
  maxRatio = 0.15
): boolean {
  return getMobileStickyChromeRatio(viewportHeightPx) <= maxRatio;
}
