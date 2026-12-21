/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { FolderGalleryItem } from './folderGalleryLogic';
import type { SmbRemoteFileRecord } from './smbGalleryLogic';
import { normalizeFolderNodePath } from './folderTreeLogic';

export interface SmbFolderDownloadEntry {
  kind: 'media' | 'other';
  filename: string;
  relativePath: string;
  archivePath: string;
  sizeBytes: number;
  mediaItem?: FolderGalleryItem;
  otherFile?: SmbRemoteFileRecord;
}

/**
 * Sanitizes a remote filename for safe browser `download` attributes and ZIP entries.
 * Preserves Unicode letters and extensions while stripping control chars and path separators.
 */
export function sanitizeDownloadFilename(rawName: string, fallback = 'download'): string {
  const cleaned = String(rawName || '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[\\/:*?"<>|]+/g, '_')
    .trim()
    .replace(/^\.+/, '')
    .trim();
  const safe = cleaned || fallback;
  if (safe.length <= 180) return safe;
  const dotIdx = safe.lastIndexOf('.');
  if (dotIdx > 0 && dotIdx >= safe.length - 16) {
    const ext = safe.slice(dotIdx);
    const stem = safe.slice(0, Math.max(1, 180 - ext.length));
    return `${stem}${ext}`;
  }
  return safe.slice(0, 180);
}

/**
 * Produces a strictly ASCII-safe quoted filename fallback for HTTP Content-Disposition headers.
 */
export function sanitizeContentDispositionFallback(filename: string): string {
  const base = sanitizeDownloadFilename(filename, 'file');
  const ascii = base
    .replace(/[^\x20-\x7e]/g, '_')
    .replace(/["\\;\r\n]/g, '_')
    .trim();
  return ascii || 'file';
}

/**
 * Normalizes a relative archive/SMB path and drops any path traversal segments.
 */
export function normalizeRelativeArchivePath(rawPath: string): string {
  const parts = String(rawPath || '')
    .replace(/\\/g, '/')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .split('/')
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && p !== '.' && p !== '..');
  return parts.join('/');
}

function normalizeSubfolderDir(rawSubfolder: string): string {
  const norm = normalizeFolderNodePath(rawSubfolder);
  return norm.toLowerCase() === 'root' ? '' : norm;
}

function isDirInsideFolder(dirPath: string, folderPath: string): boolean {
  const normFolder = normalizeFolderNodePath(folderPath);
  if (!normFolder) return true;
  return dirPath === normFolder || dirPath.startsWith(`${normFolder}/`);
}

function buildArchivePathFromSubfolder(
  dirPath: string,
  filename: string,
  folderPath: string
): string {
  const normFolder = normalizeFolderNodePath(folderPath);
  const safeName = sanitizeDownloadFilename(filename, 'file');
  let relDir = dirPath;
  if (normFolder) {
    if (dirPath === normFolder) {
      relDir = '';
    } else if (dirPath.startsWith(`${normFolder}/`)) {
      relDir = dirPath.slice(normFolder.length + 1);
    }
  }
  const safeDir = relDir
    ? relDir
        .split('/')
        .map((seg) => sanitizeDownloadFilename(seg, 'folder'))
        .join('/')
    : '';
  return safeDir ? `${safeDir}/${safeName}` : safeName;
}

function makeUniqueArchivePath(candidate: string, usedLower: Set<string>): string {
  const normalized = normalizeRelativeArchivePath(candidate) || 'file';
  const lower = normalized.toLowerCase();
  if (!usedLower.has(lower)) {
    usedLower.add(lower);
    return normalized;
  }

  const slashIdx = normalized.lastIndexOf('/');
  const dir = slashIdx >= 0 ? normalized.slice(0, slashIdx + 1) : '';
  const name = slashIdx >= 0 ? normalized.slice(slashIdx + 1) : normalized;
  const dotIdx = name.lastIndexOf('.');
  const stem = dotIdx > 0 ? name.slice(0, dotIdx) : name;
  const ext = dotIdx > 0 ? name.slice(dotIdx) : '';

  let counter = 2;
  while (counter < 10000) {
    const next = `${dir}${stem} (${counter})${ext}`;
    const nextLower = next.toLowerCase();
    if (!usedLower.has(nextLower)) {
      usedLower.add(nextLower);
      return next;
    }
    counter++;
  }
  const fallback = `${dir}${stem}_${Date.now()}${ext}`;
  usedLower.add(fallback.toLowerCase());
  return fallback;
}

/**
 * Collects all media items and companion non-media files recursively inside a folder path
 * (or the entire share when folderPath is empty) with unique, prefix-stripped ZIP paths.
 */
export function collectSmbFolderDownloadEntries(params: {
  folderPath: string;
  items: FolderGalleryItem[];
  otherFiles?: SmbRemoteFileRecord[];
}): SmbFolderDownloadEntry[] {
  const normFolder = normalizeFolderNodePath(params.folderPath);
  const usedLower = new Set<string>();
  const entries: SmbFolderDownloadEntry[] = [];

  for (const item of params.items) {
    const rel = normalizeRelativeArchivePath(item.relativePath || item.filename);
    const dir = item.subfolder
      ? normalizeSubfolderDir(item.subfolder)
      : (() => {
          const lastSlash = rel.lastIndexOf('/');
          return lastSlash >= 0 ? rel.slice(0, lastSlash) : '';
        })();
    if (!isDirInsideFolder(dir, normFolder)) continue;
    const rawArchivePath = buildArchivePathFromSubfolder(dir, item.filename, normFolder);
    const archivePath = makeUniqueArchivePath(rawArchivePath, usedLower);
    entries.push({
      kind: 'media',
      filename: sanitizeDownloadFilename(item.filename, 'file'),
      relativePath: rel,
      archivePath,
      sizeBytes: Math.max(0, Number(item.sizeBytes) || 0),
      mediaItem: item,
    });
  }

  for (const file of params.otherFiles || []) {
    const rel = normalizeRelativeArchivePath(file.relativePath || file.filename);
    const dir = file.subfolder
      ? normalizeSubfolderDir(file.subfolder)
      : (() => {
          const lastSlash = rel.lastIndexOf('/');
          return lastSlash >= 0 ? rel.slice(0, lastSlash) : '';
        })();
    if (!isDirInsideFolder(dir, normFolder)) continue;
    const rawArchivePath = buildArchivePathFromSubfolder(dir, file.filename, normFolder);
    const archivePath = makeUniqueArchivePath(rawArchivePath, usedLower);
    entries.push({
      kind: 'other',
      filename: sanitizeDownloadFilename(file.filename, 'file'),
      relativePath: rel,
      archivePath,
      sizeBytes: Math.max(0, Number(file.sizeBytes) || 0),
      otherFile: file,
    });
  }

  return entries;
}

/**
 * Builds a clean, descriptive ZIP filename for a downloaded SMB folder or share root.
 */
export function buildSmbFolderZipFilename(
  folderPath: string,
  shareName: string,
  fileCount: number
): string {
  const normFolder = normalizeFolderNodePath(folderPath);
  const rawLabel = normFolder
    ? normFolder.split('/').pop() || shareName || 'smb_folder'
    : shareName || 'smb_share';
  const safeLabel = rawLabel
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'smb_folder';
  const safeCount = Math.max(0, Math.floor(fileCount));
  return `${safeLabel}_${safeCount}_files.zip`;
}

/**
 * Triggers a browser download using an anchor click without navigating away.
 */
export function triggerBrowserFileDownload(url: string, filename: string): void {
  if (typeof document === 'undefined' || !url) return;
  const trimmed = url.trim();
  if (
    !trimmed.startsWith('/') &&
    !trimmed.startsWith('blob:') &&
    !trimmed.startsWith('http://') &&
    !trimmed.startsWith('https://')
  ) {
    return;
  }
  const a = document.createElement('a');
  a.href = trimmed;
  a.download = sanitizeDownloadFilename(filename, 'download');
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}
