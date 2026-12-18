/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pure hierarchical folder-tree builder, breadcrumb generator, and Explorer-style
 * filtering helpers for organizing gallery photos into real nested folders.
 * Zero DOM or Node-only dependencies so all logic runs deterministically under `tsx --test`.
 */

import type { FolderGalleryItem } from './folderGalleryLogic';

export type FolderBrowseMode = 'folders' | 'flat';

export interface FolderTreeNode {
  /** Normalized slash-separated relative path (`''` for share root, `'2026/Summer'` for nested). */
  path: string;
  /** Display name of this single folder segment (or `rootLabel` for root). */
  name: string;
  /** Nesting depth (`0` for root, `1` for top-level folder, etc.). */
  depth: number;
  /** Number of photos located directly inside this folder (not nested children). */
  directCount: number;
  /** Total number of photos inside this folder AND all descendant subfolders. */
  totalCount: number;
  /** Total bytes of all photos inside this folder AND all descendant subfolders. */
  totalBytes: number;
  /** Number of direct child subfolders. */
  subfolderCount: number;
  /** Up to 4 preview thumbnail URLs (direct photos prioritized, then descendants) for folder mosaics. */
  coverUrls: string[];
  /** Number of non-image regular files directly inside this folder. */
  directOtherFileCount?: number;
  /** Total non-image regular files inside this folder AND all descendant subfolders. */
  totalOtherFileCount?: number;
  /** True when the remote server reported this folder was partially capped during bulk scan. */
  folderTruncated?: boolean;
  /** True when the remote server denied access to this folder. */
  folderSkipped?: boolean;
  /** Sorted direct child subfolder nodes. */
  children: FolderTreeNode[];
}

export interface FolderSeedMetadata {
  path: string;
  directImageCount?: number;
  directOtherFileCount?: number;
  directBytes?: number;
  coverUrls?: string[];
  truncated?: boolean;
  skipped?: boolean;
}

export interface FolderBreadcrumb {
  label: string;
  path: string;
}

const naturalCompare = (a: string, b: string) =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

/**
 * Normalizes a gallery item's `subfolder` string into a canonical tree path
 * (`''` for share root / `'Root'`, `'2026/Summer'` for nested folders).
 */
export function normalizeFolderNodePath(rawSubfolder?: string): string {
  const cleaned = (rawSubfolder || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .split('/')
    .filter((seg) => seg.length > 0 && seg !== '.')
    .join('/');

  if (!cleaned || cleaned === 'Root') return '';
  return cleaned;
}

/**
 * Builds a complete recursive folder tree from flat gallery items, creating
 * intermediate parent nodes (e.g. `'2026'` when only `'2026/Summer/a.jpg'` exists),
 * aggregating recursive photo counts/sizes, and picking up to 4 cover thumbnails per folder.
 */
export function buildFolderTree(
  items: Pick<
    FolderGalleryItem,
    'subfolder' | 'sizeBytes' | 'thumbnailUrl' | 'previewUrl' | 'filename' | 'mediaKind'
  >[],
  rootLabel = 'Root',
  extraFolders?: FolderSeedMetadata[]
): FolderTreeNode {
  const root: FolderTreeNode = {
    path: '',
    name: (rootLabel || 'Root').trim() || 'Root',
    depth: 0,
    directCount: 0,
    totalCount: 0,
    totalBytes: 0,
    subfolderCount: 0,
    coverUrls: [],
    directOtherFileCount: 0,
    totalOtherFileCount: 0,
    children: [],
  };

  const nodeMap = new Map<string, FolderTreeNode>();
  nodeMap.set('', root);

  const ensureNode = (folderPath: string): FolderTreeNode => {
    const existing = nodeMap.get(folderPath);
    if (existing) return existing;

    const segments = folderPath.split('/');
    let parent = root;
    let accum = '';

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      accum = accum ? `${accum}/${seg}` : seg;
      let child = nodeMap.get(accum);
      if (!child) {
        child = {
          path: accum,
          name: seg,
          depth: i + 1,
          directCount: 0,
          totalCount: 0,
          totalBytes: 0,
          subfolderCount: 0,
          coverUrls: [],
          directOtherFileCount: 0,
          totalOtherFileCount: 0,
          children: [],
        };
        nodeMap.set(accum, child);
        parent.children.push(child);
      }
      parent = child;
    }

    return parent;
  };

  // Track direct size per node so bottom-up aggregation never double-counts
  const directBytesMap = new Map<string, number>();

  for (const item of items) {
    const folderPath = normalizeFolderNodePath(item.subfolder);
    const node = ensureNode(folderPath);
    node.directCount += 1;
    directBytesMap.set(folderPath, (directBytesMap.get(folderPath) || 0) + (item.sizeBytes || 0));

    const isImage = !item.mediaKind || item.mediaKind === 'image';
    const cover = isImage ? item.thumbnailUrl || item.previewUrl : '';
    if (cover && node.coverUrls.length < 4 && !node.coverUrls.includes(cover)) {
      node.coverUrls.push(cover);
    }
  }

  // Merge explicitly discovered remote folders (preserves empty, non-image-only, skipped, or capped folders)
  if (extraFolders && extraFolders.length > 0) {
    for (const seed of extraFolders) {
      const folderPath = normalizeFolderNodePath(seed.path);
      const node = ensureNode(folderPath);
      if (typeof seed.directImageCount === 'number' && seed.directImageCount > node.directCount) {
        node.directCount = seed.directImageCount;
      }
      if (typeof seed.directOtherFileCount === 'number' && seed.directOtherFileCount > (node.directOtherFileCount || 0)) {
        node.directOtherFileCount = seed.directOtherFileCount;
      }
      if (typeof seed.directBytes === 'number' && seed.directBytes > (directBytesMap.get(folderPath) || 0)) {
        directBytesMap.set(folderPath, seed.directBytes);
      }
      if (seed.truncated) node.folderTruncated = true;
      if (seed.skipped) node.folderSkipped = true;
      if (Array.isArray(seed.coverUrls) && node.coverUrls.length < 4) {
        for (const url of seed.coverUrls) {
          if (node.coverUrls.length >= 4) break;
          if (url && !node.coverUrls.includes(url)) {
            node.coverUrls.push(url);
          }
        }
      }
    }
  }

  const finalizeNode = (node: FolderTreeNode): void => {
    node.children.sort((a, b) => naturalCompare(a.name, b.name));
    node.subfolderCount = node.children.length;

    let totalCount = node.directCount;
    let totalOtherFileCount = node.directOtherFileCount || 0;
    let totalBytes = directBytesMap.get(node.path) || 0;

    for (const child of node.children) {
      finalizeNode(child);
      totalCount += child.totalCount;
      totalOtherFileCount += child.totalOtherFileCount || 0;
      totalBytes += child.totalBytes;

      if (node.coverUrls.length < 4) {
        for (const url of child.coverUrls) {
          if (node.coverUrls.length >= 4) break;
          if (!node.coverUrls.includes(url)) {
            node.coverUrls.push(url);
          }
        }
      }
    }

    node.totalCount = totalCount;
    node.totalOtherFileCount = totalOtherFileCount;
    node.totalBytes = totalBytes;
  };

  finalizeNode(root);
  return root;
}

/** Counts total non-root folder nodes inside a built folder tree. */
export function countFolderTreeNodes(root: FolderTreeNode): number {
  let count = 0;
  const walk = (node: FolderTreeNode) => {
    for (const child of node.children) {
      count += 1;
      walk(child);
    }
  };
  walk(root);
  return count;
}

/** Builds an O(1) lookup map of normalized folder path -> direct items in that folder. */
export function indexItemsByFolder<T extends { subfolder?: string }>(items: T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const key = normalizeFolderNodePath(item.subfolder);
    const bucket = map.get(key);
    if (bucket) bucket.push(item);
    else map.set(key, [item]);
  }
  return map;
}

/** Finds a folder node by normalized path inside a built folder tree. */
export function findFolderNode(root: FolderTreeNode, targetPath: string): FolderTreeNode | null {
  const normalized = normalizeFolderNodePath(targetPath);
  if (!normalized) return root;

  const segments = normalized.split('/');
  let current: FolderTreeNode | undefined = root;
  for (const seg of segments) {
    current = current.children.find((child) => child.name === seg);
    if (!current) return null;
  }
  return current;
}

/** Builds clickable breadcrumbs from the share root down to `targetPath`. */
export function getFolderBreadcrumbs(
  targetPath: string,
  rootLabel = 'Root'
): FolderBreadcrumb[] {
  const crumbs: FolderBreadcrumb[] = [{ label: (rootLabel || 'Root').trim() || 'Root', path: '' }];
  const normalized = normalizeFolderNodePath(targetPath);
  if (!normalized) return crumbs;

  const segments = normalized.split('/');
  let accum = '';
  for (const seg of segments) {
    accum = accum ? `${accum}/${seg}` : seg;
    crumbs.push({ label: seg, path: accum });
  }
  return crumbs;
}

/** Returns the parent folder path, or `null` if already at the share root (`''`). */
export function getParentFolderPath(targetPath: string): string | null {
  const normalized = normalizeFolderNodePath(targetPath);
  if (!normalized) return null;
  const lastSlash = normalized.lastIndexOf('/');
  return lastSlash === -1 ? '' : normalized.slice(0, lastSlash);
}

/** Returns ancestor paths to auto-expand in a sidebar tree when navigating to `targetPath`. */
export function getAncestorFolderPaths(targetPath: string): string[] {
  const normalized = normalizeFolderNodePath(targetPath);
  if (!normalized) return [];
  const ancestors: string[] = [''];
  const segments = normalized.split('/');
  let accum = '';
  for (let i = 0; i < segments.length - 1; i++) {
    accum = accum ? `${accum}/${segments[i]}` : segments[i];
    ancestors.push(accum);
  }
  return ancestors;
}

/** Returns default expanded node paths so top-level structure is immediately readable. */
export function getDefaultExpandedFolderPaths(root: FolderTreeNode, maxDepth = 1): Set<string> {
  const expanded = new Set<string>(['']);
  const walk = (node: FolderTreeNode) => {
    if (node.depth < maxDepth && node.children.length > 0) {
      expanded.add(node.path);
      for (const child of node.children) {
        walk(child);
      }
    }
  };
  walk(root);
  return expanded;
}

/**
 * Checks whether `itemSubfolder` sits directly inside `targetPath` or inside any of its descendants.
 */
export function isFolderDescendantOrSelf(itemSubfolder: string, targetPath: string): boolean {
  const itemPath = normalizeFolderNodePath(itemSubfolder);
  const target = normalizeFolderNodePath(targetPath);
  if (!target) return true;
  return itemPath === target || itemPath.startsWith(`${target}/`);
}

/**
 * Filters gallery items according to the active folder browsing mode:
 * - `flat`: all items across the entire share.
 * - `folders` with `includeNestedInFolder: false`: strictly photos directly inside `currentFolderPath`.
 * - `folders` with `includeNestedInFolder: true`: photos inside `currentFolderPath` and nested subfolders.
 */
export function filterItemsForFolderView(
  items: FolderGalleryItem[],
  options: {
    currentFolderPath: string;
    mode: FolderBrowseMode;
    includeNestedInFolder?: boolean;
  }
): FolderGalleryItem[] {
  if (options.mode === 'flat') return items;

  const target = normalizeFolderNodePath(options.currentFolderPath);
  if (options.includeNestedInFolder) {
    if (!target) return items;
    return items.filter((item) => isFolderDescendantOrSelf(item.subfolder, target));
  }

  return items.filter((item) => normalizeFolderNodePath(item.subfolder) === target);
}

/** Filters direct child folders of a node by search query (case-insensitive). */
export function filterChildFoldersByQuery(
  node: FolderTreeNode | null,
  query: string
): FolderTreeNode[] {
  if (!node) return [];
  const q = (query || '').trim().toLowerCase();
  if (!q) return node.children;
  return node.children.filter(
    (child) => child.name.toLowerCase().includes(q) || child.path.toLowerCase().includes(q)
  );
}

/** Formats a folder summary string cleanly (no pill capsules, unboxed metadata). */
export function formatFolderMetaSummary(
  node: Pick<
    FolderTreeNode,
    'directCount' | 'totalCount' | 'subfolderCount' | 'totalOtherFileCount' | 'folderSkipped'
  >
): string {
  if (node.folderSkipped) return 'Access restricted';
  const parts: string[] = [];
  if (node.subfolderCount > 0) {
    parts.push(`${node.subfolderCount} folder${node.subfolderCount === 1 ? '' : 's'}`);
  }
  const otherTotal = node.totalOtherFileCount || 0;
  if (node.totalCount === 0 && otherTotal === 0) {
    parts.push('Empty');
  } else if (node.totalCount > 0) {
    if (node.subfolderCount > 0 && node.directCount > 0 && node.directCount !== node.totalCount) {
      parts.push(`${node.directCount} direct · ${node.totalCount} total`);
    } else {
      parts.push(`${node.totalCount} photo${node.totalCount === 1 ? '' : 's'}`);
    }
  }
  if (otherTotal > 0) {
    parts.push(`${otherTotal} file${otherTotal === 1 ? '' : 's'}`);
  }
  return parts.join(' · ');
}
