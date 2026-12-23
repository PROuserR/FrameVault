import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PLAYER_PREFERENCES,
  buildMediaStorageKey,
  clearPlaybackPosition,
  computeMarkerTickPercents,
  createBookmarkMarker,
  createClipMarker,
  deleteMediaMarker,
  loadMediaMarkers,
  loadPlaybackPosition,
  loadPlayerPreferences,
  saveMediaMarker,
  savePlaybackPosition,
  savePlayerPreferences,
  shouldResumePosition,
  type StorageLike,
} from '@/utils/media/mediaPlayerState.ts';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

describe('mediaPlayerState', () => {
  it('builds stable keys across reloads without blob URLs', () => {
    const keyA = buildMediaStorageKey({
      id: 'blob_1',
      subfolder: 'Trips/2026',
      filename: 'Sunset.MP4',
      sizeBytes: 123456,
    });
    const keyB = buildMediaStorageKey({
      id: 'blob_999',
      subfolder: 'trips/2026',
      filename: 'sunset.mp4',
      sizeBytes: 123456,
    });
    assert.equal(keyA, keyB);
    assert.equal(keyA, 'trips/2026|sunset.mp4|123456');
  });

  it('persists and sanitizes player preferences cleanly', () => {
    const storage = createMemoryStorage();
    assert.deepEqual(loadPlayerPreferences(storage), DEFAULT_PLAYER_PREFERENCES);

    savePlayerPreferences(
      { volume: 0.65, isMuted: true, playbackRate: 1.5, fitMode: 'cover', autoPlayNext: false },
      storage
    );
    const loaded = loadPlayerPreferences(storage);
    assert.equal(loaded.volume, 0.65);
    assert.equal(loaded.isMuted, true);
    assert.equal(loaded.playbackRate, 1.5);
    assert.equal(loaded.fitMode, 'cover');
    assert.equal(loaded.autoPlayNext, false);

    // Invalid rate/fit fall back cleanly
    savePlayerPreferences(
      { playbackRate: 99, fitMode: 'bogus' as never, volume: 3 },
      storage
    );
    const sanitized = loadPlayerPreferences(storage);
    assert.equal(sanitized.playbackRate, 1);
    assert.equal(sanitized.fitMode, 'contain');
    assert.equal(sanitized.volume, 1);
  });

  it('saves, resumes, auto-clears near-end positions, and supports manual clear', () => {
    const storage = createMemoryStorage();
    const key = 'demo|clip.mp4|5000';

    assert.equal(shouldResumePosition(1, 60), false);
    assert.equal(shouldResumePosition(4, 6), false);
    assert.equal(shouldResumePosition(59, 60), false);
    assert.equal(shouldResumePosition(24.5, 120), true);

    savePlaybackPosition(key, 42.34, 120, storage, 1000);
    const resumed = loadPlaybackPosition(key, storage);
    assert.ok(resumed);
    assert.equal(resumed.timeSec, 42.3);
    assert.equal(resumed.durationSec, 120);

    // Saving near end clears the stored entry automatically
    savePlaybackPosition(key, 118, 120, storage, 2000);
    assert.equal(loadPlaybackPosition(key, storage), null);

    // Manual clear removes entry
    savePlaybackPosition(key, 30, 120, storage, 3000);
    assert.ok(loadPlaybackPosition(key, storage));
    clearPlaybackPosition(key, storage);
    assert.equal(loadPlaybackPosition(key, storage), null);
  });

  it('creates, sorts, loads, deletes bookmarks and A-B clip markers, and computes seek ticks', () => {
    const storage = createMemoryStorage();
    const key = 'nas|lecture.mp4|9900';

    assert.equal(createClipMarker(10, 10, 'Too short'), null);

    const bmLate = createBookmarkMarker(50, 'Ending note', 100);
    const clip = createClipMarker(25, 12.5, 'Best riff', 200);
    assert.ok(clip);
    assert.equal(clip.timeSec, 12.5);
    assert.equal(clip.endSec, 25);

    const bmEarly = createBookmarkMarker(5, '  Intro   title  ', 300);
    assert.equal(bmEarly.label, 'Intro title');

    saveMediaMarker(key, bmLate, storage);
    saveMediaMarker(key, clip, storage);
    const saved = saveMediaMarker(key, bmEarly, storage);

    assert.deepEqual(
      saved.map((m) => m.id),
      [bmEarly.id, clip.id, bmLate.id]
    );

    const ticks = computeMarkerTickPercents(saved, 100);
    assert.equal(ticks[0].startPct, 5);
    assert.equal(ticks[0].widthPct, 0);
    assert.equal(ticks[1].startPct, 12.5);
    assert.equal(ticks[1].widthPct, 12.5);
    assert.equal(ticks[2].startPct, 50);

    const afterDelete = deleteMediaMarker(key, clip.id, storage);
    assert.equal(afterDelete.length, 2);
    assert.equal(loadMediaMarkers(key, storage).length, 2);
  });
});
