/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Local SQLite persistence facade backed by domain repositories in `src/server/db/*`.
 * Zero cloud services, zero external native addons, parameterized prepared statements,
 * WAL journaling, and foreign-key cascades via Node's built-in `node:sqlite`.
 */

import { resolve } from 'node:path';
import { createAuthRepository } from './db/authRepository';
import { createDiagnosticsRepository } from './db/diagnosticsRepository';
import { createGalleryRepository } from './db/galleryRepository';
import { createPixelBlastRepository } from './db/pixelBlastRepository';
import {
  SqliteAuthError,
  openAndMigrateSqliteDb,
  type AlbumItemInput,
  type AlbumItemRecord,
  type AuthSessionResult,
  type BackupRestoreMode,
  type GalleryFolderCacheStats,
  type GalleryFolderFileInput,
  type GalleryFolderFileSavedMeta,
  type GalleryMetaEntryInput,
  type PixelBlastDeckRecord,
  type PixelBlastSavedCardInput,
  type PixelBlastSavedCardMeta,
  type SavedGalleryMetaRow,
  type SqliteStore,
  type StudioAssetInput,
  type StudioAssetSavedMeta,
  type StudioAssetScope,
  type VirtualAlbumRecord,
  type VisualIndexEntry,
  type VisualIndexUpsertInput,
  type WorkspaceBackupPayload,
  type WorkspaceBackupPixelBlastCard,
  type WorkspaceBackupPixelBlastDeck,
  type WorkspaceBackupRestoreResult,
  type WorkspaceSearchResult,
  type WorkspaceStorageStats,
} from './db/schema';
import { createVisualSearchRepository } from './db/visualSearchRepository';
import { createWorkspaceRepository } from './db/workspaceRepository';

export { SqliteAuthError };

export type {
  AlbumItemInput,
  AlbumItemRecord,
  AuthSessionResult,
  BackupRestoreMode,
  GalleryFolderCacheStats,
  GalleryFolderFileInput,
  GalleryFolderFileSavedMeta,
  GalleryMetaEntryInput,
  PixelBlastDeckRecord,
  PixelBlastSavedCardInput,
  PixelBlastSavedCardMeta,
  SavedGalleryMetaRow,
  SqliteStore,
  StudioAssetInput,
  StudioAssetSavedMeta,
  StudioAssetScope,
  VirtualAlbumRecord,
  VisualIndexEntry,
  VisualIndexUpsertInput,
  WorkspaceBackupPayload,
  WorkspaceBackupPixelBlastCard,
  WorkspaceBackupPixelBlastDeck,
  WorkspaceBackupRestoreResult,
  WorkspaceSearchResult,
  WorkspaceStorageStats,
};

export function createSqliteStore(dbPath: string): SqliteStore {
  const { db, isMemory, resolvedPath, ensureAtLeastOneDeck } = openAndMigrateSqliteDb(dbPath);

  const authRepo = createAuthRepository(db);
  const workspaceRepo = createWorkspaceRepository({ db, isMemory, resolvedPath });
  const galleryRepo = createGalleryRepository(db);
  const pixelBlastRepo = createPixelBlastRepository(db, ensureAtLeastOneDeck);
  const visualSearchRepo = createVisualSearchRepository(db);
  const diagnosticsRepo = createDiagnosticsRepository(db);

  return {
    dbPath: resolvedPath,
    ...authRepo,
    ...workspaceRepo,
    ...galleryRepo,
    ...pixelBlastRepo,
    ...visualSearchRepo,
    ...diagnosticsRepo,
    close() {
      db.close();
    },
  };
}

let singletonStore: SqliteStore | null = null;

export function getDefaultSqlitePath(): string {
  const override = (process.env.FRAMEVAULT_SQLITE_PATH || '').trim();
  if (override) return override;
  return resolve(/*turbopackIgnore: true*/ process.cwd(), 'data', 'framevault.sqlite');
}

/** Lazily initializes the process-wide local SQLite store on first API request. */
export function getSqliteStore(): SqliteStore {
  if (!singletonStore) {
    singletonStore = createSqliteStore(getDefaultSqlitePath());
  }
  return singletonStore;
}
