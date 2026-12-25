'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Lightweight Web Audio synthesizer for Pixel Blast SFX.
 * Zero external audio files required; unlocks gracefully on first user gesture.
 */

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) return null;
  if (!sharedCtx) {
    sharedCtx = new AudioCtor();
  }
  if (sharedCtx.state === 'suspended') {
    void sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

function playTone(
  freq: number,
  durationSec: number,
  type: OscillatorType = 'triangle',
  volume = 0.08,
  delaySec = 0,
  endFreq?: number
): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const start = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (typeof endFreq === 'number') {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), start + durationSec);
    }
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + durationSec + 0.02);
  } catch {
    // ignore audio failures on restricted browsers
  }
}

export const pixelBlastAudio = {
  playPlace() {
    playTone(320, 0.075, 'triangle', 0.07, 0, 520);
  },
  playInvalid() {
    playTone(150, 0.09, 'sawtooth', 0.05, 0, 100);
  },
  playClear() {
    playTone(440, 0.14, 'square', 0.05, 0, 880);
    playTone(660, 0.18, 'triangle', 0.06, 0.05, 990);
  },
  playDoubleBlast() {
    playTone(392, 0.14, 'square', 0.06, 0, 784);
    playTone(523.25, 0.16, 'triangle', 0.07, 0.06, 1046.5);
    playTone(659.25, 0.24, 'triangle', 0.08, 0.12, 1318.5);
  },
  playBlastPowerUp() {
    playTone(220, 0.22, 'sawtooth', 0.07, 0, 75);
    playTone(580, 0.14, 'square', 0.04, 0.02, 140);
  },
  playFrenzy() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => playTone(n, 0.14, 'triangle', 0.07, idx * 0.055));
  },
  playLevelUp() {
    const notes = [392, 523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => playTone(n, 0.19, 'triangle', 0.08, idx * 0.07));
  },
  playGameOver() {
    const notes = [330, 293.66, 261.63, 196];
    notes.forEach((n, idx) => playTone(n, 0.22, 'sawtooth', 0.05, idx * 0.11));
  },
};
