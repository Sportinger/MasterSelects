// From raw pitch readings to a steady note, and from raw levels to 0..1.

/** Level with automatic gain: 1 = as loud as this part was recently. */
export class AutoLevel {
  private peak = 0;
  private value = 0;

  push(rms: number, seconds: number): number {
    this.peak = Math.max(rms, this.peak * 0.5 ** (seconds / 8), 0.01);
    const target = Math.min(1, rms / this.peak);
    this.value = target > this.value ? target : target + (this.value - target) * Math.exp(-seconds / 0.12);
    if (this.value < 0.004) this.value = 0;
    return this.value;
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
