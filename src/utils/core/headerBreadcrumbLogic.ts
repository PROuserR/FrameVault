/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  getFolderBreadcrumbs,
  getParentFolderPath,
  type FolderBrowseMode,
} from '@/utils/gallery/folderTreeLogic';
import type { WorkspaceTabId } from '@/utils/editor/unifiedEditorLogic';

export type GalleryHeaderSource = 'local' | 'smb';

export interface HeaderFolderNavState {
  source: GalleryHeaderSource;
  rootLabel: string;
  currentFolderPath: string;
  browseMode: FolderBrowseMode;
  totalCount: number;
  itemNoun: string;
  onNavigateFolder: (path: string) => void;
}

export interface HeaderBreadcrumbSegment {
  id: string;
  label: string;
  kind: 'home' | 'studio' | 'folder' | 'flat-summary';
  tabTarget?: WorkspaceTabId;
  folderPath?: string;
  isCurrent: boolean;
}

/**
 * Shallowly compares two `HeaderFolderNavState` snapshots so Zustand store writes
 * only notify subscribers when a visible breadcrumb property or handler changed.
 */
export function areHeaderFolderNavsEqual(
  a: HeaderFolderNavState | null,
  b: HeaderFolderNavState | null
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.source === b.source &&
    a.rootLabel === b.rootLabel &&
    a.currentFolderPath === b.currentFolderPath &&
    a.browseMode === b.browseMode &&
    a.totalCount === b.totalCount &&
    a.itemNoun === b.itemNoun &&
    a.onNavigateFolder === b.onNavigateFolder
  );
}

/**
 * Resolves the target path for the header "Up one folder" action.
 * Returns `''` when exiting flat `"All"` mode back to root folder view,
 * the parent folder path when inside a nested folder, or `null` at folder root.
 */
export function getHeaderUpFolderTarget(
  folderNav: Pick<HeaderFolderNavState, 'currentFolderPath' | 'browseMode'> | null
): string | null {
  if (!folderNav) return null;
  if (folderNav.browseMode === 'flat') return '';
  return getParentFolderPath(folderNav.currentFolderPath);
}

/**
 * Builds the continuous interactive breadcrumb chain for the top header bar:
 * `FrameVault > Gallery > foldername > subfolder > ...`
 */
export function buildHeaderBreadcrumbSegments(options: {
  activeTab: WorkspaceTabId;
  tabLabel: string;
  folderNav: HeaderFolderNavState | null;
}): HeaderBreadcrumbSegment[] {
  const { activeTab, tabLabel, folderNav } = options;

  const segments: HeaderBreadcrumbSegment[] = [
    {
      id: 'home',
      label: 'FrameVault',
      kind: 'home',
      tabTarget: 'scraper',
      isCurrent: false,
    },
  ];

  if (activeTab !== 'gallery' || !folderNav) {
    segments.push({
      id: `studio-${activeTab}`,
      label: tabLabel,
      kind: 'studio',
      isCurrent: true,
    });
    return segments;
  }

  segments.push({
    id: 'studio-gallery',
    label: tabLabel,
    kind: 'studio',
    folderPath: '',
    isCurrent: false,
  });

  const cleanRoot = folderNav.rootLabel.trim() || (folderNav.source === 'smb' ? 'Share Root' : 'Local Folder');

  if (folderNav.browseMode === 'flat') {
    segments.push({
      id: 'folder-root',
      label: cleanRoot,
      kind: 'folder',
      folderPath: '',
      isCurrent: false,
    });
    segments.push({
      id: 'flat-summary',
      label: `All ${folderNav.totalCount} ${folderNav.itemNoun}`,
      kind: 'flat-summary',
      isCurrent: true,
    });
    return segments;
  }

  const folderCrumbs = getFolderBreadcrumbs(folderNav.currentFolderPath, cleanRoot);
  folderCrumbs.forEach((crumb, idx) => {
    segments.push({
      id: crumb.path ? `folder-${crumb.path}` : 'folder-root',
      label: crumb.label,
      kind: 'folder',
      folderPath: crumb.path,
      isCurrent: idx === folderCrumbs.length - 1,
    });
  });

  return segments;
}
