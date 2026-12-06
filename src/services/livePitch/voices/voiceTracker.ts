// From raw pitch readings to a steady note, and from raw levels to 0..1.

import { LIVE_PARTS, type LivePart } from './liveVoicesTypes';

/** Level with automatic gain: 1 = as loud as this part was recently, but never boosted above `floor`. */
export class AutoLevel {
  private peak = 0;
  private value = 0;

  push(rms: number, seconds: number, floor = 0.01): number {
    this.peak = Math.max(rms, this.peak * 0.5 ** (seconds / 8));
    const target = Math.min(1, rms / Math.max(this.peak, floor));
    this.value = target > this.value ? target : target + (this.value - target) * Math.exp(-seconds / 0.12);
    if (this.value < 0.004) this.value = 0;
    return this.value;
  }
}

/** Levels of the split parts. What leaks into a silent part is far quieter than the music and stays near 0. */
export class PartLevels {
  private loudest = 0;
  private voice = 0;
  private readonly levels = Object.fromEntries(LIVE_PARTS.map((part) => [part, new AutoLevel()])) as Record<LivePart, AutoLevel>;

  push(rms: Record<LivePart, number>, seconds: number): { parts: Record<LivePart, number>; voice: number } {
    const total = Math.hypot(...LIVE_PARTS.map((part) => rms[part]));
    this.loudest = Math.max(total, this.loudest * 0.5 ** (seconds / 8));
    const floor = Math.max(0.01, this.loudest * 0.25);
    const parts = Object.fromEntries(LIVE_PARTS.map((part) => [part, this.levels[part].push(rms[part], seconds, floor)])) as Record<LivePart, number>;
    // Someone sings: the vocals stand out of the mix. Falls slowly, so it holds between words.
    const heard = rms.vocals < 0.003 ? 0 : Math.min(1, Math.max(0, (rms.vocals / total - 0.1) / 0.2));
    this.voice = heard > this.voice ? heard : heard + (this.voice - heard) * Math.exp(-seconds / 0.4);
    return { parts, voice: this.voice };
  }
}

/** A note counts after two readings that agree and ends after three without a pitch. */
export class VoiceTracker {
  private candidate: number | null = null;
  private missing = 0;
  private note: number | null = null;

  push(pitch: number | null): number | null {
    if (pitch === null) {
      this.missing += 1;
      this.candidate = null;
      if (this.missing >= 3) this.note = null;
      return this.note;
    }
    this.missing = 0;
    // Vibrato and slides stay on the note until they are closer to the next one.
    if (this.note !== null && Math.abs(pitch - this.note) < 0.65) {
      this.candidate = null;
      return this.note;
    }
    const rounded = Math.round(pitch);
    if (this.candidate === rounded) this.note = rounded;
    this.candidate = rounded;
    return this.note;
  }
}
