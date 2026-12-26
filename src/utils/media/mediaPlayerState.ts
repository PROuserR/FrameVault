/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  VIDEO_FIT_MODES,
  VIDEO_PLAYBACK_RATES,
  clampVolume,
  type VideoFitMode,
} from '@/utils/media/videoPlayerLogic';
import { saveWorkspaceSettingToSqlite } from '@/utils/core/workspaceSqliteClient';
import { SQLITE_KV_KEYS } from '@/utils/core/workspacePersistenceLogic';

export const PLAYER_PREFS_STORAGE_KEY = 'fv_player_prefs_v1';
export const PLAYER_POSITIONS_STORAGE_KEY = 'fv_player_positions_v1';
export const PLAYER_MARKERS_STORAGE_KEY = 'fv_player_markers_v1';

const MAX_SAVED_POSITIONS = 250;
const MAX_MARKERS_PER_FILE = 60;
const MAX_MARKER_FILES = 150;
const MIN_RESUME_DURATION_SEC = 8;
const MIN_RESUME_OFFSET_SEC = 3;
const MAX_RESUME_RATIO = 0.96;

export interface SavedPlayerPreferences {
  volume: number;
  isMuted: boolean;
  playbackRate: number;
  isLooping: boolean;
  autoPlayNext: boolean;
  showRemaining: boolean;
  fitMode: VideoFitMode;
}

export const DEFAULT_PLAYER_PREFERENCES: SavedPlayerPreferences = {
  volume: 1,
  isMuted: false,
  playbackRate: 1,
  isLooping: false,
  autoPlayNext: true,
  showRemaining: false,
  fitMode: 'contain',
};

export interface SavedPlaybackPosition {
  timeSec: number;
  durationSec: number;
  updatedAt: number;
}

export type MediaMarkerKind = 'bookmark' | 'clip';

export interface MediaMarker {
  id: string;
  kind: MediaMarkerKind;
  label: string;
  timeSec: number;
  endSec?: number;
  createdAt: number;
}

export interface MediaMarkerTick {
  id: string;
  kind: MediaMarkerKind;
  label: string;
  startPct: number;
  widthPct: number;
}

export interface MediaKeySource {
  id: string;
  filename: string;
  subfolder?: string;
  sizeBytes?: number;
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

function getSafeStorage(override?: StorageLike | null): StorageLike | null {
  if (override !== undefined) return override;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function safeReadJson<T>(storage: StorageLike | null, key: string, fallback: T): T {
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(storage: StorageLike | null, key: string, value: unknown): void {
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Quota exceeded or storage blocked — keep player running cleanly
  }
}

/**
 * Generates a stable key across browser reloads for local files and LAN SMB items.
 * Never embeds blob URLs, tokens, or credentials.
 */
export function buildMediaStorageKey(item: MediaKeySource): string {
  const folder = (item.subfolder || '').trim().toLowerCase();
  const name = (item.filename || '').trim().toLowerCase();
  const size =
    typeof item.sizeBytes === 'number' && Number.isFinite(item.sizeBytes) && item.sizeBytes > 0
      ? Math.round(item.sizeBytes)
      : 0;
  if (!name) return item.id || 'media_unknown';
  return `${folder}|${name}|${size}`;
}

export function sanitizePlayerPreferences(raw: unknown): SavedPlayerPreferences {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PLAYER_PREFERENCES };
  const obj = raw as Record<string, unknown>;
  const rate = Number(obj.playbackRate);
  const validRate = (VIDEO_PLAYBACK_RATES as readonly number[]).includes(rate) ? rate : 1;
  const fitRaw = String(obj.fitMode || '');
  const validFit: VideoFitMode = (VIDEO_FIT_MODES as readonly string[]).includes(fitRaw)
    ? (fitRaw as VideoFitMode)
    : 'contain';

  return {
    volume:
      typeof obj.volume === 'number' && Number.isFinite(obj.volume)
        ? clampVolume(obj.volume)
        : DEFAULT_PLAYER_PREFERENCES.volume,
    isMuted: typeof obj.isMuted === 'boolean' ? obj.isMuted : DEFAULT_PLAYER_PREFERENCES.isMuted,
    playbackRate: validRate,
    isLooping:
      typeof obj.isLooping === 'boolean' ? obj.isLooping : DEFAULT_PLAYER_PREFERENCES.isLooping,
    autoPlayNext:
      typeof obj.autoPlayNext === 'boolean'
        ? obj.autoPlayNext
        : DEFAULT_PLAYER_PREFERENCES.autoPlayNext,
    showRemaining:
      typeof obj.showRemaining === 'boolean'
        ? obj.showRemaining
        : DEFAULT_PLAYER_PREFERENCES.showRemaining,
    fitMode: validFit,
  };
}

export function loadPlayerPreferences(storage?: StorageLike | null): SavedPlayerPreferences {
  const s = getSafeStorage(storage);
  const parsed = safeReadJson<unknown>(s, PLAYER_PREFS_STORAGE_KEY, null);
  return sanitizePlayerPreferences(parsed);
}

export function savePlayerPreferences(
  patch: Partial<SavedPlayerPreferences>,
  storage?: StorageLike | null
): SavedPlayerPreferences {
  const s = getSafeStorage(storage);
  const current = loadPlayerPreferences(s);
  const merged = sanitizePlayerPreferences({ ...current, ...patch });
  safeWriteJson(s, PLAYER_PREFS_STORAGE_KEY, merged);
  if (
    typeof window !== 'undefined' &&
    (!storage || storage === window.localStorage)
  ) {
    saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.playerPrefs, merged, 150);
  }
  return merged;
}

export function shouldResumePosition(savedSec: number, durationSec: number): boolean {
  if (!Number.isFinite(savedSec) || !Number.isFinite(durationSec)) return false;
  if (durationSec < MIN_RESUME_DURATION_SEC) return false;
  if (savedSec < MIN_RESUME_OFFSET_SEC) return false;
  return savedSec / durationSec < MAX_RESUME_RATIO;
}

function readPositionsMap(storage: StorageLike | null): Record<string, SavedPlaybackPosition> {
  const raw = safeReadJson<unknown>(storage, PLAYER_POSITIONS_STORAGE_KEY, {});
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return raw as Record<string, SavedPlaybackPosition>;
}

export function loadPlaybackPosition(
  mediaKey: string,
  storage?: StorageLike | null
): SavedPlaybackPosition | null {
  if (!mediaKey) return null;
  const s = getSafeStorage(storage);
  const map = readPositionsMap(s);
  const entry = map[mediaKey];
  if (!entry || typeof entry.timeSec !== 'number' || typeof entry.durationSec !== 'number') {
    return null;
  }
  if (!shouldResumePosition(entry.timeSec, entry.durationSec)) return null;
  return entry;
}

export function savePlaybackPosition(
  mediaKey: string,
  timeSec: number,
  durationSec: number,
  storage?: StorageLike | null,
  nowMs = Date.now()
): void {
  if (!mediaKey) return;
  const s = getSafeStorage(storage);
  if (!s) return;
  const map = readPositionsMap(s);

  if (!shouldResumePosition(timeSec, durationSec)) {
    if (mediaKey in map) {
      delete map[mediaKey];
      safeWriteJson(s, PLAYER_POSITIONS_STORAGE_KEY, map);
      if (
        typeof window !== 'undefined' &&
        (!storage || storage === window.localStorage)
      ) {
        saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.playerPositions, map, 500);
      }
    }
    return;
  }

  map[mediaKey] = {
    timeSec: Math.round(timeSec * 10) / 10,
    durationSec: Math.round(durationSec * 10) / 10,
    updatedAt: nowMs,
  };

  const keys = Object.keys(map);
  if (keys.length > MAX_SAVED_POSITIONS) {
    keys.sort((a, b) => (map[a]?.updatedAt || 0) - (map[b]?.updatedAt || 0));
    const dropCount = keys.length - MAX_SAVED_POSITIONS;
    for (let i = 0; i < dropCount; i++) {
      delete map[keys[i]];
    }
  }

  safeWriteJson(s, PLAYER_POSITIONS_STORAGE_KEY, map);
  if (
    typeof window !== 'undefined' &&
    (!storage || storage === window.localStorage)
  ) {
    saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.playerPositions, map, 500);
  }
}

export function clearPlaybackPosition(mediaKey: string, storage?: StorageLike | null): void {
  if (!mediaKey) return;
  const s = getSafeStorage(storage);
  if (!s) return;
  const map = readPositionsMap(s);
  if (mediaKey in map) {
    delete map[mediaKey];
    safeWriteJson(s, PLAYER_POSITIONS_STORAGE_KEY, map);
    if (
      typeof window !== 'undefined' &&
      (!storage || storage === window.localStorage)
    ) {
      saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.playerPositions, map, 250);
    }
  }
}

function readMarkersMap(storage: StorageLike | null): Record<string, MediaMarker[]> {
  const raw = safeReadJson<unknown>(storage, PLAYER_MARKERS_STORAGE_KEY, {});
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return raw as Record<string, MediaMarker[]>;
}

function sortMarkers(markers: MediaMarker[]): MediaMarker[] {
  return [...markers].sort((a, b) => {
    if (a.timeSec !== b.timeSec) return a.timeSec - b.timeSec;
    return a.createdAt - b.createdAt;
  });
}

function generateMarkerId(prefix: 'bm' | 'clip'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function sanitizeMarkerLabel(label: string | undefined, fallback: string): string {
  const trimmed = (label || '').trim().replace(/\s+/g, ' ');
  return trimmed ? trimmed.slice(0, 48) : fallback;
}

export function createBookmarkMarker(
  timeSec: number,
  label?: string,
  nowMs = Date.now()
): MediaMarker {
  const t = Math.max(0, Math.round(timeSec * 100) / 100);
  return {
    id: generateMarkerId('bm'),
    kind: 'bookmark',
    label: sanitizeMarkerLabel(label, 'Bookmark'),
    timeSec: t,
    createdAt: nowMs,
  };
}

export function createClipMarker(
  startSec: number,
  endSec: number,
  label?: string,
  nowMs = Date.now()
): MediaMarker | null {
  const start = Math.max(0, Math.round(Math.min(startSec, endSec) * 100) / 100);
  const end = Math.max(0, Math.round(Math.max(startSec, endSec) * 100) / 100);
  if (end - start < 0.1) return null;
  return {
    id: generateMarkerId('clip'),
    kind: 'clip',
    label: sanitizeMarkerLabel(label, 'Saved clip'),
    timeSec: start,
    endSec: end,
    createdAt: nowMs,
  };
}

export function loadMediaMarkers(
  mediaKey: string,
  storage?: StorageLike | null
): MediaMarker[] {
  if (!mediaKey) return [];
  const s = getSafeStorage(storage);
  const map = readMarkersMap(s);
  const list = map[mediaKey];
  if (!Array.isArray(list)) return [];
  const valid = list.filter(
    (m): m is MediaMarker =>
      Boolean(m) &&
      typeof m.id === 'string' &&
      (m.kind === 'bookmark' || m.kind === 'clip') &&
      typeof m.timeSec === 'number' &&
      Number.isFinite(m.timeSec)
  );
  return sortMarkers(valid);
}

export function saveMediaMarker(
  mediaKey: string,
  marker: MediaMarker,
  storage?: StorageLike | null
): MediaMarker[] {
  if (!mediaKey) return [];
  const s = getSafeStorage(storage);
  const map = readMarkersMap(s);
  const existing = Array.isArray(map[mediaKey]) ? map[mediaKey] : [];
  const deduped = existing.filter((m) => m.id !== marker.id);
  const next = sortMarkers([...deduped, marker]).slice(-MAX_MARKERS_PER_FILE);
  map[mediaKey] = next;

  const keys = Object.keys(map);
  if (keys.length > MAX_MARKER_FILES) {
    keys.sort((a, b) => {
      const aMax = Math.max(0, ...(map[a] || []).map((m) => m.createdAt || 0));
      const bMax = Math.max(0, ...(map[b] || []).map((m) => m.createdAt || 0));
      return aMax - bMax;
    });
    const dropCount = keys.length - MAX_MARKER_FILES;
    for (let i = 0; i < dropCount; i++) {
      delete map[keys[i]];
    }
  }

  safeWriteJson(s, PLAYER_MARKERS_STORAGE_KEY, map);
  if (
    typeof window !== 'undefined' &&
    (!storage || storage === window.localStorage)
  ) {
    saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.playerMarkers, map, 200);
  }
  return next;
}

export function deleteMediaMarker(
  mediaKey: string,
  markerId: string,
  storage?: StorageLike | null
): MediaMarker[] {
  if (!mediaKey) return [];
  const s = getSafeStorage(storage);
  const map = readMarkersMap(s);
  const existing = Array.isArray(map[mediaKey]) ? map[mediaKey] : [];
  const next = sortMarkers(existing.filter((m) => m.id !== markerId));
  if (next.length === 0) {
    delete map[mediaKey];
  } else {
    map[mediaKey] = next;
  }
  safeWriteJson(s, PLAYER_MARKERS_STORAGE_KEY, map);
  if (
    typeof window !== 'undefined' &&
    (!storage || storage === window.localStorage)
  ) {
    saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.playerMarkers, map, 200);
  }
  return next;
}

export function computeMarkerTickPercents(
  markers: ReadonlyArray<MediaMarker>,
  durationSec: number
): MediaMarkerTick[] {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return [];
  return markers.map((m) => {
    const startPct = Math.max(0, Math.min(100, (m.timeSec / durationSec) * 100));
    if (m.kind === 'clip' && typeof m.endSec === 'number' && m.endSec > m.timeSec) {
      const endPct = Math.max(startPct, Math.min(100, (m.endSec / durationSec) * 100));
      return {
        id: m.id,
        kind: 'clip',
        label: m.label,
        startPct,
        widthPct: Math.max(0.8, endPct - startPct),
      };
    }
    return {
      id: m.id,
      kind: 'bookmark',
      label: m.label,
      startPct,
      widthPct: 0,
    };
  });
}
