/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { LocalProfilePayload, SafeUser } from '../authLogic';
import type { VisualFingerprint, VisualSearchIndexStats } from '@/utils/gallery/visualSearchLogic';
import type {
  AppLogRecord,
  CrashReportInput,
  CrashReportRecord,
  CrashStatus,
  DiagnosticLogInput,
  DiagnosticsSummary,
  LogLevel,
  TelemetrySource,
} from '@/utils/diagnostics/telemetryLogic';
import {
  DEFAULT_PIXEL_BLAST_DECK_ID,
  DEFAULT_PIXEL_BLAST_DECK_NAME,
  type AlbumItemInput,
  type AlbumItemRecord,
  type BackupRestoreMode,
  type GalleryFolderCacheStats,
  type GalleryFolderFileInput,
  type GalleryFolderFileListEntry,
  type GalleryFolderFileSavedMeta,
  type GalleryFolderManifestEntryInput,
  type GalleryMetaEntryInput,
  type PixelBlastDeckRecord,
  type PixelBlastSavedCardInput,
  type PixelBlastSavedCardMeta,
  type StudioAssetInput,
  type StudioAssetSavedMeta,
  type StudioAssetScope,
  type VirtualAlbumRecord,
  type WorkspaceBackupPayload,
  type WorkspaceBackupPixelBlastCard,
  type WorkspaceBackupPixelBlastDeck,
  type WorkspaceBackupRestoreResult,
  type WorkspaceSearchResult,
  type WorkspaceStorageStats,
} from '../storageValidation';

export type {
  AlbumItemInput,
  AlbumItemRecord,
  BackupRestoreMode,
  GalleryFolderCacheStats,
  GalleryFolderFileInput,
  GalleryFolderFileListEntry,
  GalleryFolderFileSavedMeta,
  GalleryFolderManifestEntryInput,
  GalleryMetaEntryInput,
  PixelBlastDeckRecord,
  PixelBlastSavedCardInput,
  PixelBlastSavedCardMeta,
  StudioAssetInput,
  StudioAssetSavedMeta,
  StudioAssetScope,
  VirtualAlbumRecord,
  WorkspaceBackupPayload,
  WorkspaceBackupPixelBlastCard,
  WorkspaceBackupPixelBlastDeck,
  WorkspaceBackupRestoreResult,
  WorkspaceSearchResult,
  WorkspaceStorageStats,
};

export interface SavedGalleryMetaRow {
  starred?: boolean;
  rating?: number;
  tags?: string[];
  updatedAt: number;
}

export interface VisualIndexEntry {
  itemKey: string;
  scope: string;
  filename: string;
  contentHash: string;
  fingerprint: VisualFingerprint;
  embeddingModel: string;
  embedding: number[] | null;
  caption: string;
  tags: string[];
  dominantColors: string[];
  updatedAt: number;
}

export interface VisualIndexUpsertInput {
  itemKey: string;
  scope?: string;
  filename?: string;
  contentHash: string;
  fingerprint: VisualFingerprint;
  embeddingModel?: string;
  embedding?: number[] | null;
  caption?: string;
  tags?: string[];
  dominantColors?: string[];
}

export class SqliteAuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'SqliteAuthError';
    this.status = status;
  }
}

export interface AuthSessionResult {
  user: SafeUser;
  token: string;
  expiresAt: number;
}

export interface SqliteStore {
  dbPath: string;
  registerUser: (input: { username: string; password: string; displayName?: string }) => AuthSessionResult;
  loginUser: (input: { username: string; password: string }) => AuthSessionResult;
  verifySession: (token: string | null | undefined) => SafeUser | null;
  revokeSession: (token: string | null | undefined) => void;
  getUserProfile: (userId: string) => LocalProfilePayload;
  saveUserProfile: (userId: string, payload: unknown) => LocalProfilePayload;
  deleteUser: (userId: string) => boolean;
  getWorkspaceSetting: (key: string) => unknown | null;
  getAllWorkspaceSettings: () => Record<string, unknown>;
  setWorkspaceSetting: (key: string, value: unknown) => { key: string; updatedAt: number };
  deleteWorkspaceSetting: (key: string) => boolean;
  getGalleryMetadataMap: (scope?: string) => Record<string, SavedGalleryMetaRow>;
  upsertGalleryMetadataEntries: (entries: GalleryMetaEntryInput[]) => number;
  deleteGalleryMetadata: (metaKey: string) => boolean;
  listAlbums: () => VirtualAlbumRecord[];
  getAlbumById: (albumId: string) => VirtualAlbumRecord | null;
  createAlbum: (input: { name: string; description?: string; color?: string }) => VirtualAlbumRecord;
  updateAlbum: (
    albumId: string,
    input: { name?: string; description?: string; color?: string }
  ) => VirtualAlbumRecord | null;
  deleteAlbum: (albumId: string) => boolean;
  getAlbumItems: (albumId: string) => AlbumItemRecord[];
  addItemsToAlbum: (albumId: string, items: AlbumItemInput[]) => VirtualAlbumRecord | null;
  removeItemsFromAlbum: (albumId: string, metaKeys: string[]) => VirtualAlbumRecord | null;
  getStorageStats: () => WorkspaceStorageStats;
  exportWorkspaceBackup: () => WorkspaceBackupPayload;
  importWorkspaceBackup: (payload: unknown, mode?: BackupRestoreMode) => WorkspaceBackupRestoreResult;
  searchWorkspaceStorage: (query: string, limit?: number) => WorkspaceSearchResult[];
  listPixelBlastDecks: () => PixelBlastDeckRecord[];
  createPixelBlastDeck: (name: string) => PixelBlastDeckRecord;
  renamePixelBlastDeck: (deckId: string, name: string) => PixelBlastDeckRecord | null;
  reorderPixelBlastDecks: (orderedIds: string[]) => PixelBlastDeckRecord[];
  deletePixelBlastDeck: (deckId: string) => { deleted: boolean; decks: PixelBlastDeckRecord[] };
  listPixelBlastCards: (deckId?: string) => PixelBlastSavedCardMeta[];
  getPixelBlastCardBinary: (id: string) => { mimeType: string; bytes: Uint8Array; filename: string } | null;
  upsertPixelBlastCards: (cards: PixelBlastSavedCardInput[]) => PixelBlastSavedCardMeta[];
  reorderPixelBlastCards: (orderedIds: string[], deckId?: string) => PixelBlastSavedCardMeta[];
  movePixelBlastCardToDeck: (cardId: string, targetDeckId: string) => PixelBlastSavedCardMeta[];
  deletePixelBlastCard: (id: string) => boolean;
  upsertGalleryFolderManifest: (
    entries: GalleryFolderManifestEntryInput[],
    replaceExisting?: boolean
  ) => number;
  replaceGalleryFolderFiles: (
    entries: GalleryFolderFileInput[],
    replaceExisting?: boolean
  ) => GalleryFolderFileSavedMeta[];
  getGalleryFolderCacheStats: () => GalleryFolderCacheStats;
  listGalleryFolderFiles: () => GalleryFolderFileListEntry[];
  clearGalleryFolderFiles: () => number;
  getGalleryFolderFileBinary: (
    id: string
  ) => { mimeType: string; bytes: Uint8Array; filename: string; isInlineSafe: boolean } | null;
  saveStudioAssets: (
    scope: StudioAssetScope,
    entries: StudioAssetInput[],
    replaceScope?: boolean
  ) => StudioAssetSavedMeta[];
  clearStudioAssets: (scope: StudioAssetScope) => number;
  getStudioAssetBinary: (
    id: string
  ) => { mimeType: string; bytes: Uint8Array; filename: string; isInlineSafe: boolean; scope: StudioAssetScope } | null;
  getVisualIndexEntries: (itemKeys?: string[], scope?: string) => VisualIndexEntry[];
  upsertVisualIndexEntries: (entries: VisualIndexUpsertInput[]) => number;
  getVisualIndexStats: (scope?: string) => VisualSearchIndexStats;
  clearVisualIndex: (scope?: string) => number;
  insertDiagnosticLogs: (entries: DiagnosticLogInput[]) => number;
  queryDiagnosticLogs: (filter?: {
    level?: LogLevel | 'all';
    source?: TelemetrySource | 'all';
    search?: string;
    limit?: number;
  }) => AppLogRecord[];
  clearDiagnosticLogs: () => number;
  upsertCrashReport: (input: CrashReportInput) => CrashReportRecord;
  listCrashReports: (filter?: {
    status?: CrashStatus | 'all';
    source?: TelemetrySource | 'all';
    search?: string;
    limit?: number;
  }) => CrashReportRecord[];
  updateCrashStatus: (id: string, status: CrashStatus) => CrashReportRecord | null;
  clearCrashReports: () => number;
  getDiagnosticsSummary: () => DiagnosticsSummary;
  close: () => void;
}

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS user_profiles (
  user_id TEXT PRIMARY KEY,
  settings_json TEXT NOT NULL,
  presets_json TEXT NOT NULL,
  active_preset_id TEXT,
  gallery_meta_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS app_kv (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS gallery_metadata (
  meta_key TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  starred INTEGER,
  rating INTEGER NOT NULL DEFAULT 0,
  tags_json TEXT NOT NULL DEFAULT '[]',
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_gallery_metadata_scope ON gallery_metadata(scope);

CREATE TABLE IF NOT EXISTS virtual_albums (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '#2563EB',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS album_items (
  album_id TEXT NOT NULL,
  meta_key TEXT NOT NULL,
  scope TEXT NOT NULL,
  filename TEXT NOT NULL,
  relative_path TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  media_kind TEXT NOT NULL DEFAULT 'image',
  added_at INTEGER NOT NULL,
  PRIMARY KEY (album_id, meta_key),
  FOREIGN KEY (album_id) REFERENCES virtual_albums(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_album_items_album_id ON album_items(album_id);
CREATE INDEX IF NOT EXISTS idx_album_items_meta_key ON album_items(meta_key);
CREATE INDEX IF NOT EXISTS idx_album_items_filename ON album_items(filename COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_album_items_scope ON album_items(scope);
CREATE INDEX IF NOT EXISTS idx_virtual_albums_name ON virtual_albums(name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_gallery_metadata_updated_at ON gallery_metadata(updated_at DESC);

CREATE TABLE IF NOT EXISTS pixel_blast_decks (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pixel_blast_decks_sort ON pixel_blast_decks(sort_order ASC, created_at ASC);

CREATE TABLE IF NOT EXISTS pixel_blast_cards (
  id TEXT PRIMARY KEY,
  deck_id TEXT NOT NULL DEFAULT 'default',
  title TEXT NOT NULL,
  source_label TEXT NOT NULL DEFAULT 'Uploaded Image',
  source_kind TEXT NOT NULL DEFAULT 'upload',
  filename TEXT NOT NULL DEFAULT 'image.jpg',
  mime_type TEXT NOT NULL DEFAULT '',
  image_bytes BLOB,
  external_url TEXT NOT NULL DEFAULT '',
  width INTEGER,
  height INTEGER,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pixel_blast_cards_sort ON pixel_blast_cards(sort_order ASC, created_at DESC);

CREATE TABLE IF NOT EXISTS gallery_folder_files (
  id TEXT PRIMARY KEY,
  folder_name TEXT NOT NULL DEFAULT '',
  relative_path TEXT NOT NULL DEFAULT '',
  filename TEXT NOT NULL DEFAULT 'file',
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  file_bytes BLOB NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  is_inline_safe INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  width INTEGER NOT NULL DEFAULT 0,
  height INTEGER NOT NULL DEFAULT 0,
  last_modified INTEGER NOT NULL DEFAULT 0,
  original_size_bytes INTEGER NOT NULL DEFAULT 0,
  has_binary INTEGER NOT NULL DEFAULT 1,
  is_thumbnail INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_gallery_folder_files_created ON gallery_folder_files(created_at DESC);

CREATE TABLE IF NOT EXISTS studio_assets (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  filename TEXT NOT NULL DEFAULT 'asset.png',
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  size_bytes INTEGER NOT NULL DEFAULT 0,
  is_inline_safe INTEGER NOT NULL DEFAULT 0,
  asset_bytes BLOB NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_studio_assets_scope_created ON studio_assets(scope, created_at DESC);

CREATE TABLE IF NOT EXISTS visual_search_index (
  item_key TEXT PRIMARY KEY,
  scope TEXT NOT NULL DEFAULT 'local',
  filename TEXT NOT NULL DEFAULT '',
  content_hash TEXT NOT NULL DEFAULT '',
  fingerprint_json TEXT NOT NULL,
  embedding_model TEXT NOT NULL DEFAULT '',
  embedding_blob BLOB,
  caption TEXT NOT NULL DEFAULT '',
  tags_json TEXT NOT NULL DEFAULT '[]',
  dominant_colors_json TEXT NOT NULL DEFAULT '[]',
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_visual_search_scope ON visual_search_index(scope);
CREATE INDEX IF NOT EXISTS idx_visual_search_hash ON visual_search_index(content_hash);

CREATE TABLE IF NOT EXISTS app_logs (
  id TEXT PRIMARY KEY,
  ts INTEGER NOT NULL,
  level TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'server',
  module TEXT NOT NULL DEFAULT 'app',
  request_id TEXT NOT NULL DEFAULT '',
  session_id TEXT NOT NULL DEFAULT '',
  route TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL,
  context_json TEXT,
  stack TEXT
);

CREATE INDEX IF NOT EXISTS idx_app_logs_ts ON app_logs(ts DESC);
CREATE INDEX IF NOT EXISTS idx_app_logs_level_ts ON app_logs(level, ts DESC);
CREATE INDEX IF NOT EXISTS idx_app_logs_source_ts ON app_logs(source, ts DESC);

CREATE TABLE IF NOT EXISTS crash_reports (
  id TEXT PRIMARY KEY,
  fingerprint TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'open',
  source TEXT NOT NULL DEFAULT 'client',
  severity TEXT NOT NULL DEFAULT 'error',
  error_name TEXT NOT NULL DEFAULT 'Error',
  message TEXT NOT NULL,
  stack TEXT,
  component_stack TEXT,
  route TEXT NOT NULL DEFAULT '',
  release_version TEXT NOT NULL DEFAULT '1.1.0',
  session_id TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  breadcrumbs_json TEXT NOT NULL DEFAULT '[]',
  context_json TEXT,
  occurrence_count INTEGER NOT NULL DEFAULT 1,
  first_seen_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  acknowledged_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_crash_reports_last_seen ON crash_reports(last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_crash_reports_status ON crash_reports(status, last_seen_at DESC);
`;

export function openAndMigrateSqliteDb(dbPath: string): {
  db: DatabaseSync;
  isMemory: boolean;
  resolvedPath: string;
  ensureAtLeastOneDeck: () => void;
} {
  const isMemory = dbPath === ':memory:';
  const resolvedPath = isMemory ? ':memory:' : resolve(dbPath);
  if (!isMemory) {
    mkdirSync(dirname(resolvedPath), { recursive: true });
  }

  const db = new DatabaseSync(resolvedPath);
  db.exec('PRAGMA busy_timeout = 5000;');
  if (!isMemory) {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = NORMAL;');
  }
  db.exec('PRAGMA cache_size = -16000;');
  db.exec('PRAGMA temp_store = MEMORY;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA_SQL);

  // Migrate existing SQLite databases that created pixel_blast_cards before deck_id existed
  const pbCardColumns = db.prepare('PRAGMA table_info(pixel_blast_cards)').all() as Array<{
    name: string;
  }>;
  if (!pbCardColumns.some((col) => col.name === 'deck_id')) {
    db.exec(
      "ALTER TABLE pixel_blast_cards ADD COLUMN deck_id TEXT NOT NULL DEFAULT 'default';"
    );
  }
  db.exec(
    'CREATE INDEX IF NOT EXISTS idx_pixel_blast_cards_deck_sort ON pixel_blast_cards(deck_id, sort_order ASC, created_at DESC);'
  );

  // Migrate existing SQLite databases that created gallery_folder_files before manifest/dimension columns existed
  const galleryFileColumns = db.prepare('PRAGMA table_info(gallery_folder_files)').all() as Array<{
    name: string;
  }>;
  const existingGalleryColNames = new Set(galleryFileColumns.map((col) => col.name));
  const missingGalleryCols: Array<[string, string]> = [
    ['width', 'INTEGER NOT NULL DEFAULT 0'],
    ['height', 'INTEGER NOT NULL DEFAULT 0'],
    ['last_modified', 'INTEGER NOT NULL DEFAULT 0'],
    ['original_size_bytes', 'INTEGER NOT NULL DEFAULT 0'],
    ['has_binary', 'INTEGER NOT NULL DEFAULT 1'],
    ['is_thumbnail', 'INTEGER NOT NULL DEFAULT 0'],
  ];
  for (const [colName, colDef] of missingGalleryCols) {
    if (!existingGalleryColNames.has(colName)) {
      db.exec(`ALTER TABLE gallery_folder_files ADD COLUMN ${colName} ${colDef};`);
    }
  }

  const ensureAtLeastOneDeck = () => {
    const row = db.prepare('SELECT COUNT(*) AS c FROM pixel_blast_decks').get() as
      | { c: number }
      | undefined;
    if (Number(row?.c || 0) === 0) {
      const now = Date.now();
      db.prepare(
        'INSERT OR IGNORE INTO pixel_blast_decks (id, name, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
      ).run(DEFAULT_PIXEL_BLAST_DECK_ID, DEFAULT_PIXEL_BLAST_DECK_NAME, 0, now, now);
    }
  };
  ensureAtLeastOneDeck();

  return { db, isMemory, resolvedPath, ensureAtLeastOneDeck };
}
