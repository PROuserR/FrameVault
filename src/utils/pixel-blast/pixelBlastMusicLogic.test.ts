import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PIXEL_BLAST_MUSIC_PREFS,
  PIXEL_BLAST_MUSIC_STORAGE_KEY,
  PIXEL_BLAST_MUSIC_TRACKS,
  computeStepEvents,
  getMusicTrackById,
  getNextMusicTrackId,
  midiToFreq,
  readPixelBlastMusicPrefs,
  writePixelBlastMusicPrefs,
} from '@/utils/pixel-blast/pixelBlastMusicLogic';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

describe('pixelBlastMusicLogic', () => {
  it('provides 3 original royalty-free arcade tracks with valid 64-step arrangements', () => {
    assert.equal(PIXEL_BLAST_MUSIC_TRACKS.length, 3);
    for (const track of PIXEL_BLAST_MUSIC_TRACKS) {
      assert.ok(track.bpm >= 120 && track.bpm <= 160);
      assert.ok(track.licenseLabel.includes('Royalty-Free'));
      assert.equal(track.leadNotes.length, track.barSteps);
      assert.equal(track.bassNotes.length, track.barSteps);
      assert.equal(track.arpNotes.length, track.barSteps);
      assert.equal(track.kickSteps.length, track.barSteps);
      assert.equal(track.snareSteps.length, track.barSteps);
      assert.equal(track.hatSteps.length, track.barSteps);
      assert.ok(track.leadNotes.some((n) => n !== null));
      assert.ok(track.bassNotes.some((n) => n !== null));
      assert.ok(track.kickSteps.some(Boolean));
    }
  });

  it('converts MIDI notes to accurate Hz frequencies', () => {
    assert.ok(Math.abs(midiToFreq(69) - 440) < 0.001);
    assert.ok(Math.abs(midiToFreq(81) - 880) < 0.001);
    assert.ok(Math.abs(midiToFreq(57) - 220) < 0.001);
  });

  it('computes deterministic step events across loop boundaries and cycles tracks cleanly', () => {
    const first = getMusicTrackById('neon-cipher');
    const step0 = computeStepEvents(first, 0);
    const step64 = computeStepEvents(first, 64);
    assert.deepEqual(step0, step64);
    assert.equal(step0.kick, true);
    assert.ok(step0.bassFreq !== null && step0.bassFreq > 80);
    assert.ok(step0.leadFreq !== null && step0.leadFreq > 300);

    const t1 = getNextMusicTrackId('neon-cipher');
    const t2 = getNextMusicTrackId(t1);
    const t3 = getNextMusicTrackId(t2);
    assert.equal(t1, 'turbo-grid');
    assert.equal(t2, 'hyper-pulse');
    assert.equal(t3, 'neon-cipher');
  });

  it('reads, writes, and sanitizes music preferences cleanly', () => {
    const store = createMemoryStorage();
    assert.deepEqual(readPixelBlastMusicPrefs(store), DEFAULT_PIXEL_BLAST_MUSIC_PREFS);

    writePixelBlastMusicPrefs(
      { enabled: false, trackId: 'turbo-grid', volume: 1.8 },
      store
    );
    const loaded = readPixelBlastMusicPrefs(store);
    assert.equal(loaded.enabled, false);
    assert.equal(loaded.trackId, 'turbo-grid');
    assert.equal(loaded.volume, 1);

    store.setItem(
      PIXEL_BLAST_MUSIC_STORAGE_KEY,
      JSON.stringify({ enabled: true, trackId: 'unknown', volume: -2 })
    );
    const fallback = readPixelBlastMusicPrefs(store);
    assert.equal(fallback.trackId, 'neon-cipher');
    assert.equal(fallback.volume, 0);
  });
});
