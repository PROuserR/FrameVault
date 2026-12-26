/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pure, royalty-free & commercial-free (original CC0 procedural composition)
 * soundtrack sequencer definitions for FrameVault's Pixel Blast.
 */

import { saveWorkspaceSettingToSqlite } from '@/utils/core/workspaceSqliteClient';
import { SQLITE_KV_KEYS } from '@/utils/core/workspacePersistenceLogic';

export type PixelBlastMusicTrackId = 'neon-cipher' | 'turbo-grid' | 'hyper-pulse';

export interface PixelBlastMusicTrack {
  id: PixelBlastMusicTrackId;
  title: string;
  vibe: string;
  bpm: number;
  licenseLabel: string;
  barSteps: number; // 64 x 16th notes = 4 bars
  leadNotes: ReadonlyArray<number | null>;
  bassNotes: ReadonlyArray<number | null>;
  arpNotes: ReadonlyArray<number | null>;
  kickSteps: ReadonlyArray<boolean>;
  snareSteps: ReadonlyArray<boolean>;
  hatSteps: ReadonlyArray<boolean>;
}

export interface PixelBlastMusicPrefs {
  enabled: boolean;
  trackId: PixelBlastMusicTrackId;
  volume: number; // 0..1
}

export interface StepAudioEvents {
  step: number;
  leadFreq: number | null;
  bassFreq: number | null;
  arpFreq: number | null;
  kick: boolean;
  snare: boolean;
  hat: boolean;
}

export const PIXEL_BLAST_MUSIC_STORAGE_KEY = 'fv_pixel_blast_music_v1';

export const DEFAULT_PIXEL_BLAST_MUSIC_PREFS: PixelBlastMusicPrefs = {
  enabled: true,
  trackId: 'neon-cipher',
  volume: 0.55,
};

export interface PixelBlastMusicStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// MIDI note helpers for clean readable scores:
// A2=45, Bb2=46, B2=47, C3=48, D3=50, E3=52, F3=53, F#3=54, G3=55, A3=57, B3=59
// C4=60, D4=62, E4=64, F4=65, F#4=66, G4=67, A4=69, Bb4=70, B4=71
// C5=72, D5=74, E5=76, F5=77, F#5=78, G5=79, A5=81, Bb5=82, B5=83, C6=84

// Shared drum groove builders for crisp 64-step (4-bar x 16 steps) phrases
function repeatBarPattern(bar16: ReadonlyArray<number>): ReadonlyArray<boolean> {
  const out: boolean[] = [];
  for (let b = 0; b < 4; b += 1) {
    for (let i = 0; i < 16; i += 1) {
      out.push(Boolean(bar16[i]));
    }
  }
  return out;
}

function makeFillPattern(
  base16: ReadonlyArray<number>,
  fillBar16: ReadonlyArray<number>
): ReadonlyArray<boolean> {
  const out: boolean[] = [];
  for (let b = 0; b < 3; b += 1) {
    for (let i = 0; i < 16; i += 1) out.push(Boolean(base16[i]));
  }
  for (let i = 0; i < 16; i += 1) out.push(Boolean(fillBar16[i]));
  return out;
}

export const PIXEL_BLAST_MUSIC_TRACKS: ReadonlyArray<PixelBlastMusicTrack> = [
  {
    id: 'neon-cipher',
    title: 'Neon Cipher',
    vibe: 'Driving Synthwave',
    bpm: 134,
    licenseLabel: 'CC0 · Royalty-Free',
    barSteps: 64,
    // Bar 1: Am | Bar 2: F | Bar 3: C | Bar 4: G (octave-pumping 16th/8th drive)
    bassNotes: [
      45, null, 57, null, 45, null, 57, null, 45, null, 57, null, 45, 45, 57, null,
      41, null, 53, null, 41, null, 53, null, 41, null, 53, null, 41, 41, 53, null,
      48, null, 60, null, 48, null, 60, null, 48, null, 60, null, 48, 48, 60, null,
      43, null, 55, null, 43, null, 55, null, 43, null, 55, null, 43, 47, 55, null,
    ],
    // Catchy arcade synth hook across Am -> F -> C -> G
    leadNotes: [
      76, null, 79, null, 81, null, null, 79, 76, null, 74, null, 72, null, 74, null,
      77, null, 76, null, 74, null, 72, null, 69, null, 72, null, 74, null, 76, null,
      79, null, 76, null, 72, null, null, 74, 76, null, 79, null, 84, null, 83, null,
      79, null, 74, null, 71, null, 74, null, 79, null, 83, null, 81, null, 79, null,
    ],
    // Sparkling background chiptune arpeggio
    arpNotes: [
      69, 72, 76, 72, 69, 72, 76, 81, 69, 72, 76, 72, 69, 72, 76, 81,
      65, 69, 72, 69, 65, 69, 72, 77, 65, 69, 72, 69, 65, 69, 72, 77,
      72, 76, 79, 76, 72, 76, 79, 84, 72, 76, 79, 76, 72, 76, 79, 84,
      67, 71, 74, 71, 67, 71, 74, 79, 67, 71, 74, 71, 74, 79, 83, 79,
    ],
    kickSteps: repeatBarPattern([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]),
    snareSteps: makeFillPattern(
      [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 1]
    ),
    hatSteps: repeatBarPattern([0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0]),
  },
  {
    id: 'turbo-grid',
    title: 'Turbo Grid',
    vibe: 'High-Energy Chiptune',
    bpm: 144,
    licenseLabel: 'CC0 · Royalty-Free',
    barSteps: 64,
    // Key of E minor (Em -> C -> D -> Bm/B7)
    bassNotes: [
      40, null, 52, 40, null, 52, 40, null, 40, null, 52, 40, 52, null, 47, null,
      48, null, 60, 48, null, 60, 48, null, 48, null, 60, 48, 60, null, 55, null,
      50, null, 62, 50, null, 62, 50, null, 50, null, 62, 50, 62, null, 57, null,
      47, null, 59, 47, null, 59, 47, null, 47, null, 59, 54, 47, null, 51, null,
    ],
    // Rapid-fire memorable arcade hero lead
    leadNotes: [
      76, null, 79, null, 83, null, 81, 79, 76, null, 74, 76, 79, null, 74, null,
      72, null, 76, null, 79, null, 84, null, 83, null, 79, null, 76, null, 72, null,
      74, null, 78, null, 81, null, 86, null, 81, null, 78, null, 74, null, 78, null,
      79, null, 78, null, 76, null, 74, null, 71, null, 75, null, 78, null, 83, null,
    ],
    arpNotes: [
      64, 67, 71, 76, 71, 67, 64, 71, 64, 67, 71, 76, 71, 67, 64, 71,
      60, 64, 67, 72, 67, 64, 60, 67, 60, 64, 67, 72, 67, 64, 60, 67,
      62, 66, 69, 74, 69, 66, 62, 69, 62, 66, 69, 74, 69, 66, 62, 69,
      59, 63, 66, 71, 66, 63, 59, 66, 59, 66, 71, 75, 78, 75, 71, 66,
    ],
    kickSteps: repeatBarPattern([1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
    snareSteps: makeFillPattern(
      [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      [0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 1, 1, 1]
    ),
    hatSteps: repeatBarPattern([1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1]),
  },
  {
    id: 'hyper-pulse',
    title: 'Hyper Pulse',
    vibe: 'Retro Arcade Groove',
    bpm: 126,
    licenseLabel: 'CC0 · Royalty-Free',
    barSteps: 64,
    // Key of D minor (Dm -> Bb -> F -> C)
    bassNotes: [
      38, null, 50, null, null, 38, 50, null, 38, null, 50, null, 45, null, 48, null,
      46, null, 58, null, null, 46, 58, null, 46, null, 58, null, 41, null, 43, null,
      41, null, 53, null, null, 41, 53, null, 41, null, 53, null, 48, null, 50, null,
      48, null, 60, null, null, 48, 60, null, 43, null, 55, null, 48, 50, 52, null,
    ],
    leadNotes: [
      74, null, null, 77, 81, null, 79, null, 77, null, 74, null, 72, null, 74, null,
      70, null, null, 74, 77, null, 82, null, 81, null, 77, null, 74, null, 70, null,
      77, null, null, 81, 84, null, 81, null, 79, null, 77, null, 76, null, 74, null,
      72, null, 76, null, 79, null, 84, null, 81, null, 79, null, 76, null, 72, null,
    ],
    arpNotes: [
      62, 65, 69, 65, 62, 65, 69, 74, 62, 65, 69, 65, 62, 65, 69, 74,
      58, 62, 65, 62, 58, 62, 65, 70, 58, 62, 65, 62, 58, 62, 65, 70,
      65, 69, 72, 69, 65, 69, 72, 77, 65, 69, 72, 69, 65, 69, 72, 77,
      60, 64, 67, 64, 60, 64, 67, 72, 67, 71, 74, 71, 67, 71, 74, 79,
    ],
    kickSteps: repeatBarPattern([1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0]),
    snareSteps: makeFillPattern(
      [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
      [0, 0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0]
    ),
    hatSteps: repeatBarPattern([1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 1]),
  },
];

export function getMusicTrackById(trackId: string): PixelBlastMusicTrack {
  return (
    PIXEL_BLAST_MUSIC_TRACKS.find((t) => t.id === trackId) ||
    PIXEL_BLAST_MUSIC_TRACKS[0]
  );
}

export function getNextMusicTrackId(
  currentId: PixelBlastMusicTrackId
): PixelBlastMusicTrackId {
  const idx = PIXEL_BLAST_MUSIC_TRACKS.findIndex((t) => t.id === currentId);
  const next = PIXEL_BLAST_MUSIC_TRACKS[(idx + 1) % PIXEL_BLAST_MUSIC_TRACKS.length];
  return next.id;
}

export function computeStepEvents(
  track: PixelBlastMusicTrack,
  rawStepIndex: number
): StepAudioEvents {
  const len = Math.max(1, track.barSteps);
  const step = ((rawStepIndex % len) + len) % len;
  const lead = track.leadNotes[step] ?? null;
  const bass = track.bassNotes[step] ?? null;
  const arp = track.arpNotes[step] ?? null;
  return {
    step,
    leadFreq: lead !== null ? midiToFreq(lead) : null,
    bassFreq: bass !== null ? midiToFreq(bass) : null,
    arpFreq: arp !== null ? midiToFreq(arp) : null,
    kick: Boolean(track.kickSteps[step]),
    snare: Boolean(track.snareSteps[step]),
    hat: Boolean(track.hatSteps[step]),
  };
}

export function readPixelBlastMusicPrefs(
  storage?: Pick<PixelBlastMusicStorageLike, 'getItem'> | null
): PixelBlastMusicPrefs {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  if (!target) return { ...DEFAULT_PIXEL_BLAST_MUSIC_PREFS };
  try {
    const raw = target.getItem(PIXEL_BLAST_MUSIC_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PIXEL_BLAST_MUSIC_PREFS };
    const parsed = JSON.parse(raw) as Partial<PixelBlastMusicPrefs>;
    const validTrack = PIXEL_BLAST_MUSIC_TRACKS.some((t) => t.id === parsed.trackId)
      ? (parsed.trackId as PixelBlastMusicTrackId)
      : DEFAULT_PIXEL_BLAST_MUSIC_PREFS.trackId;
    const rawVol = Number(parsed.volume);
    const volume = Number.isFinite(rawVol) ? Math.min(1, Math.max(0, rawVol)) : DEFAULT_PIXEL_BLAST_MUSIC_PREFS.volume;
    return {
      enabled:
        typeof parsed.enabled === 'boolean'
          ? parsed.enabled
          : DEFAULT_PIXEL_BLAST_MUSIC_PREFS.enabled,
      trackId: validTrack,
      volume,
    };
  } catch {
    return { ...DEFAULT_PIXEL_BLAST_MUSIC_PREFS };
  }
}

export function writePixelBlastMusicPrefs(
  prefs: PixelBlastMusicPrefs,
  storage?: Pick<PixelBlastMusicStorageLike, 'setItem'> | null
): PixelBlastMusicPrefs {
  const validTrack = PIXEL_BLAST_MUSIC_TRACKS.some((t) => t.id === prefs.trackId)
    ? prefs.trackId
    : DEFAULT_PIXEL_BLAST_MUSIC_PREFS.trackId;
  const rawVol = Number(prefs.volume);
  const clean: PixelBlastMusicPrefs = {
    enabled: Boolean(prefs.enabled),
    trackId: validTrack,
    volume: Number.isFinite(rawVol) ? Math.min(1, Math.max(0, rawVol)) : DEFAULT_PIXEL_BLAST_MUSIC_PREFS.volume,
  };
  const target =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  if (target) {
    try {
      target.setItem(PIXEL_BLAST_MUSIC_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // ignore storage quota errors
    }
    if (
      typeof window !== 'undefined' &&
      (!storage || storage === (window.localStorage as unknown))
    ) {
      saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.pixelBlastMusic, clean, 120);
    }
  }
  return clean;
}
