'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Original royalty-free & commercial-free Web Audio arcade soundtrack synthesizer
 * for Pixel Blast. Zero external audio dependencies; uses tight lookahead scheduling
 * for rock-solid BPM groove, punchy drums, warm synth bass, and catchy chiptune hooks.
 */

import {
  computeStepEvents,
  getMusicTrackById,
  type PixelBlastMusicTrack,
  type PixelBlastMusicTrackId,
} from '@/utils/pixel-blast/pixelBlastMusicLogic';

class PixelBlastMusicEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private warmthFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private timerId: number | null = null;
  private running = false;
  private track: PixelBlastMusicTrack = getMusicTrackById('neon-cipher');
  private volume = 0.55;
  private stepIndex = 0;
  private nextNoteTime = 0;

  private ensureGraph(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtor();
      this.warmthFilter = this.ctx.createBiquadFilter();
      this.warmthFilter.type = 'lowpass';
      this.warmthFilter.frequency.value = 6400;
      this.warmthFilter.Q.value = 0.7;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume * 0.42;

      this.warmthFilter.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      // Shared white noise buffer for snare & hi-hat synthesis
      const bufSize = Math.floor(this.ctx.sampleRate * 0.16);
      const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private scheduleKick(ctx: AudioContext, dest: AudioNode, time: number) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.095);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.55, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.13);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + 0.15);
  }

  private scheduleSnare(ctx: AudioContext, dest: AudioNode, time: number) {
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 1400;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.22, time + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.11);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      noise.start(time);
      noise.stop(time + 0.12);
    }

    const body = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(195, time);
    body.frequency.exponentialRampToValueAtTime(110, time + 0.06);
    bodyGain.gain.setValueAtTime(0.0001, time);
    bodyGain.gain.linearRampToValueAtTime(0.2, time + 0.004);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.08);
    body.connect(bodyGain);
    bodyGain.connect(dest);
    body.start(time);
    body.stop(time + 0.09);
  }

  private scheduleHat(ctx: AudioContext, dest: AudioNode, time: number, accent: boolean) {
    if (!this.noiseBuffer) return;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7200;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(accent ? 0.09 : 0.045, time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);

    noise.connect(hp);
    hp.connect(gain);
    gain.connect(dest);
    noise.start(time);
    noise.stop(time + 0.055);
  }

  private scheduleBass(ctx: AudioContext, dest: AudioNode, time: number, freq: number, stepDur: number) {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1150, time);
    filter.frequency.exponentialRampToValueAtTime(240, time + stepDur * 0.9);
    filter.Q.value = 2.4;

    const dur = Math.max(0.06, stepDur * 0.85);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.24, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + dur + 0.015);
  }

  private scheduleLead(ctx: AudioContext, dest: AudioNode, time: number, freq: number, stepDur: number) {
    const main = ctx.createOscillator();
    const shimmer = ctx.createOscillator();
    const gain = ctx.createGain();

    main.type = 'square';
    main.frequency.setValueAtTime(freq, time);

    shimmer.type = 'triangle';
    shimmer.frequency.setValueAtTime(freq * 1.0035, time);

    const dur = Math.max(0.09, stepDur * 1.45);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.115, time + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    main.connect(gain);
    shimmer.connect(gain);
    gain.connect(dest);
    main.start(time);
    shimmer.start(time);
    main.stop(time + dur + 0.02);
    shimmer.stop(time + dur + 0.02);
  }

  private scheduleArp(ctx: AudioContext, dest: AudioNode, time: number, freq: number, stepDur: number) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    const dur = Math.max(0.05, stepDur * 0.72);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.065, time + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + dur + 0.01);
  }

  private schedulerTick = () => {
    if (!this.running || !this.ctx || !this.warmthFilter) return;
    const ctx = this.ctx;
    const dest = this.warmthFilter;
    const stepDur = 60 / this.track.bpm / 4; // 16th-note grid
    const scheduleAheadSec = 0.14;

    try {
      while (this.nextNoteTime < ctx.currentTime + scheduleAheadSec) {
        const events = computeStepEvents(this.track, this.stepIndex);
        const t = Math.max(ctx.currentTime, this.nextNoteTime);

        if (events.kick) this.scheduleKick(ctx, dest, t);
        if (events.snare) this.scheduleSnare(ctx, dest, t);
        if (events.hat) this.scheduleHat(ctx, dest, t, events.step % 4 === 2);
        if (events.bassFreq) this.scheduleBass(ctx, dest, t, events.bassFreq, stepDur);
        if (events.leadFreq) this.scheduleLead(ctx, dest, t, events.leadFreq, stepDur);
        if (events.arpFreq) this.scheduleArp(ctx, dest, t, events.arpFreq, stepDur);

        this.nextNoteTime += stepDur;
        this.stepIndex = (this.stepIndex + 1) % this.track.barSteps;
      }
    } catch {
      // Ignore audio scheduler errors on restricted/headless environments
    }
  };

  start(trackId: PixelBlastMusicTrackId, volume: number): void {
    this.track = getMusicTrackById(trackId);
    this.volume = Math.min(1, Math.max(0, volume));
    const ctx = this.ensureGraph();
    if (!ctx) return;

    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.volume * 0.42, ctx.currentTime, 0.04);
    }

    if (this.running) return;
    this.running = true;
    this.stepIndex = 0;
    this.nextNoteTime = ctx.currentTime + 0.03;
    this.schedulerTick();
    if (this.timerId !== null) window.clearInterval(this.timerId);
    this.timerId = window.setInterval(this.schedulerTick, 35);
  }

  setTrack(trackId: PixelBlastMusicTrackId): void {
    const next = getMusicTrackById(trackId);
    if (next.id === this.track.id) return;
    this.track = next;
    this.stepIndex = 0;
    if (this.ctx && this.running) {
      this.nextNoteTime = this.ctx.currentTime + 0.03;
    }
  }

  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume));
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.volume * 0.42, this.ctx.currentTime, 0.04);
    }
  }

  stop(): void {
    this.running = false;
    if (this.timerId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.ctx && this.masterGain) {
      try {
        this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.03);
      } catch {
        // ignore
      }
    }
  }

  isPlaying(): boolean {
    return this.running;
  }
}

export const pixelBlastMusic = new PixelBlastMusicEngine();
