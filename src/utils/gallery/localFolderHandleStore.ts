/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Lightweight IndexedDB store for FileSystemDirectoryHandle references.
 * Stores ONLY the browser folder handle pointer (zero image bytes, zero SQLite caching)
 * so large folders can be reloaded straight from the local filesystem on refresh.
 */

export type FsPermissionState = 'granted' | 'prompt' | 'denied';

export interface MinimalFileHandle {
  kind: 'file';
  name: string;
  getFile: () => Promise<File>;
}

export interface MinimalDirectoryHandle {
  kind: 'directory';
  name: string;
  entries?: () => AsyncIterable<[string, MinimalFileHandle | MinimalDirectoryHandle]>;
  values?: () => AsyncIterable<MinimalFileHandle | MinimalDirectoryHandle>;
  queryPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<FsPermissionState>;
  requestPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<FsPermissionState>;
}

export interface FilesystemFileEntry {
  file: File;
  relativePath: string;
}

const DB_NAME = 'framevault_local_fs';
const DB_VERSION = 1;
const STORE_NAME = 'handles';
const ACTIVE_FOLDER_KEY = 'activeLocalFolder';

function hasIndexedDb(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openHandleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Unable to open handle store.'));
  });
}

/**
 * Returns true when the browser supports the File System Access API directory picker
 * in a top-level context (cross-origin iframes block `showDirectoryPicker`).
 */
export function canUseDirectoryPicker(win?: {
  showDirectoryPicker?: unknown;
  self?: unknown;
  top?: unknown;
}): boolean {
  const target =
    win ?? (typeof window !== 'undefined' ? (window as unknown as { showDirectoryPicker?: unknown; self?: unknown; top?: unknown }) : undefined);
  if (!target || typeof target.showDirectoryPicker !== 'function') {
    return false;
  }
  try {
    if (target.self !== undefined && target.top !== undefined && target.self !== target.top) {
      return false;
    }
  } catch {
    return false;
  }
  return true;
}

export function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: unknown }).name;
  return name === 'AbortError';
}

/**
 * Returns true when a directory picker failure means we should fall back to
 * `<input type="file" webkitdirectory>` instead of treating it as a cancel.
 */
export function shouldFallbackFromPickerError(err: unknown): boolean {
  if (isAbortError(err)) return false;
  if (!err || typeof err !== 'object') return true;
  const name = String((err as { name?: unknown }).name || '');
  return (
    name === 'SecurityError' ||
    name === 'NotAllowedError' ||
    name === 'TypeError' ||
    name === 'NotSupportedError'
  );
}

export async function saveLocalFolderHandle(handle: MinimalDirectoryHandle): Promise<boolean> {
  if (!hasIndexedDb()) return false;
  let db: IDBDatabase | null = null;
  try {
    db = await openHandleDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(handle, ACTIVE_FOLDER_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to store folder handle.'));
      tx.onabort = () => reject(tx.error || new Error('Folder handle transaction aborted.'));
    });
    return true;
  } catch {
    return false;
  } finally {
    db?.close();
  }
}

export async function loadLocalFolderHandle(): Promise<MinimalDirectoryHandle | null> {
  if (!hasIndexedDb()) return null;
  let db: IDBDatabase | null = null;
  try {
    db = await openHandleDb();
    const result = await new Promise<unknown>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(ACTIVE_FOLDER_KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Failed to read folder handle.'));
    });
    if (
      result &&
      typeof result === 'object' &&
      (result as { kind?: unknown }).kind === 'directory' &&
      typeof (result as { name?: unknown }).name === 'string'
    ) {
      return result as MinimalDirectoryHandle;
    }
    return null;
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

export async function clearLocalFolderHandle(): Promise<void> {
  if (!hasIndexedDb()) return;
  let db: IDBDatabase | null = null;
  try {
    db = await openHandleDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(ACTIVE_FOLDER_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to delete folder handle.'));
    });
  } catch {
    // ignore cleanup failures
  } finally {
    db?.close();
  }
}

export async function queryHandleReadPermission(
  handle: MinimalDirectoryHandle
): Promise<FsPermissionState> {
  if (typeof handle.queryPermission !== 'function') {
    return 'granted';
  }
  try {
    const state = await handle.queryPermission({ mode: 'read' });
    return state === 'granted' || state === 'denied' ? state : 'prompt';
  } catch {
    return 'prompt';
  }
}

export async function requestHandleReadPermission(
  handle: MinimalDirectoryHandle
): Promise<FsPermissionState> {
  if (typeof handle.requestPermission !== 'function') {
    return 'granted';
  }
  try {
    const state = await handle.requestPermission({ mode: 'read' });
    return state === 'granted' || state === 'denied' ? state : 'prompt';
  } catch {
    return 'denied';
  }
}

async function* iterateDirectoryChildren(
  handle: MinimalDirectoryHandle
): AsyncIterable<MinimalFileHandle | MinimalDirectoryHandle> {
  if (typeof handle.values === 'function') {
    for await (const child of handle.values()) {
      yield child;
    }
    return;
  }
  if (typeof handle.entries === 'function') {
    for await (const [, child] of handle.entries()) {
      yield child;
    }
  }
}

/**
 * Recursively reads all files straight from a FileSystemDirectoryHandle without caching bytes.
 * Skips individual unreadable files so one permission/lock glitch never empties the folder.
 */
export async function readDirectoryHandleEntries(
  rootHandle: MinimalDirectoryHandle,
  options?: { shouldAbort?: () => boolean }
): Promise<FilesystemFileEntry[]> {
  const results: FilesystemFileEntry[] = [];

  const walk = async (dir: MinimalDirectoryHandle, prefix: string): Promise<void> => {
    if (options?.shouldAbort?.()) return;
    try {
      for await (const child of iterateDirectoryChildren(dir)) {
        if (options?.shouldAbort?.()) return;
        const childPath = prefix ? `${prefix}/${child.name}` : child.name;
        if (child.kind === 'directory') {
          await walk(child, childPath);
        } else if (child.kind === 'file') {
          try {
            const file = await child.getFile();
            results.push({ file, relativePath: childPath });
          } catch {
            // Skip unreadable individual files cleanly
          }
        }
      }
    } catch {
      // Skip unreadable directories cleanly
    }
  };

  await walk(rootHandle, rootHandle.name || 'Local Folder');
  return results;
}

export type ReloadRecoveryPlan =
  | { kind: 'auto-read' }
  | { kind: 'prompt-handle'; folderName: string }
  | { kind: 'repick'; folderName: string }
  | { kind: 'none' };

/**
 * Pure decision helper for what the Local Gallery should do on page refresh.
 */
export function resolveReloadRecoveryPlan(params: {
  hasSavedHandle: boolean;
  handleName?: string;
  permissionState?: FsPermissionState;
  savedViewFolderName?: string;
  isSampleFolder?: boolean;
}): ReloadRecoveryPlan {
  if (params.isSampleFolder) {
    return { kind: 'none' };
  }
  if (params.hasSavedHandle) {
    if (params.permissionState === 'granted') {
      return { kind: 'auto-read' };
    }
    return {
      kind: 'prompt-handle',
      folderName: (params.handleName || params.savedViewFolderName || 'Local Folder').trim(),
    };
  }
  const viewFolder = String(params.savedViewFolderName || '').trim();
  if (viewFolder && viewFolder !== 'Curated_Atelier') {
    return { kind: 'repick', folderName: viewFolder };
  }
  return { kind: 'none' };
}
