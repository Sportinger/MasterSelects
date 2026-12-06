// What the part matcher compares: ten times per second the notes that sound,
// fresh ones stronger than held ones, so a moving line counts more than the
// chord under it. Ticks without a note are left out, so pauses do not matter.

import type { PartNote } from './partNotes';
import type { LiveNoteEvent } from '../liveNoteTracker';

export const PART_TICK_FRAMES = 5;
export const PART_TICKS_PER_SECOND = 10;
/** Ticks of a taught part per live tick (partTicks). */
export const PART_OVERSAMPLING = 2;

const NOTES = 88;
const LOWEST = 21;
/** A held note keeps this share of its weight; the rest fades with FRESH_FRAMES. */
const HELD = 0.35;
const FRESH_FRAMES = 20;
/** Share of a note's weight that also counts for its octaves, so another register still matches a little. */
const OCTAVE = 0.3;

export interface PartTick {
  /** Weight of the 88 keys, length 1. */
  keys: Float32Array;
  /** Weight of the 12 pitch classes, length 1. */
  chroma: Float32Array;
  /** Attacks in this tick. */
  attacks: number;
}

function normalize(values: Float32Array): Float32Array {
  let sum = 0;
  for (const value of values) sum += value * value;
  const scale = sum > 0 ? 1 / Math.sqrt(sum) : 0;
  return values.map((value) => value * scale);
}

/** Frames of 20 ms in, a tick after every fifth one; null when nothing sounded in it. */
export class PartTicker {
  /** Age of the held keys in frames, -1 = not held. */
  private readonly age = new Int32Array(NOTES).fill(-1);
  private weights = new Float32Array(NOTES);
  private attacks = 0;
  private frames: number;

  /** `late` shifts the ticks by that many frames. */
  constructor(late = 0) {
    this.frames = -late;
  }

  /** `undefined` while the tick is not complete. */
  push(events: readonly LiveNoteEvent[]): PartTick | null | undefined {
    for (const { type, note } of events) {
      const key = note - LOWEST;
      if (key < 0 || key >= NOTES) continue;
      this.age[key] = type === 'on' ? 0 : -1;
      if (type === 'on') this.attacks += 1;
    }
    for (let key = 0; key < NOTES; key += 1) {
      if (this.age[key] < 0) continue;
      this.weights[key] += HELD + (1 - HELD) * Math.exp(-this.age[key] / FRESH_FRAMES);
      this.age[key] += 1;
    }
    this.frames += 1;
    if (this.frames < PART_TICK_FRAMES) return undefined;
    const { weights, attacks } = this;
    this.weights = new Float32Array(NOTES);
    this.attacks = 0;
    this.frames = 0;
    if (!weights.some((weight) => weight > 0)) return null;
    const keys = weights.slice();
    const chroma = new Float32Array(12);
    weights.forEach((weight, key) => {
      if (weight === 0) return;
      chroma[(key + LOWEST) % 12] += weight;
      if (key >= 12) keys[key - 12] += OCTAVE * weight;
      if (key + 12 < NOTES) keys[key + 12] += OCTAVE * weight;
    });
    return { keys: normalize(keys), chroma: normalize(chroma), attacks };
  }
}

/**
 * A taught part, read the same way as the live sound but with twice the ticks (every second one
 * half a tick later): however the live notes fall on the 100 ms grid, some tick looks alike.
 */
export function partTicks(notes: readonly PartNote[]): PartTick[] {
  const events = new Map<number, LiveNoteEvent[]>();
  const at = (frame: number, event: LiveNoteEvent) => {
    const list = events.get(frame);
    // A note that ends where the same key starts again must end first.
    if (!list) events.set(frame, [event]);
    else if (event.type === 'off') list.unshift(event);
    else list.push(event);
  };
  let end = 0;
  for (const { start, length, note, velocity } of notes) {
    at(start, { type: 'on', note, velocity });
    at(start + length, { type: 'off', note, velocity: 0 });
    end = Math.max(end, start + length);
  }
  const tickers = [new PartTicker(), new PartTicker(Math.floor(PART_TICK_FRAMES / 2))];
  const ticks: PartTick[] = [];
  for (let frame = 0; frame < end + PART_TICK_FRAMES; frame += 1) {
    for (const ticker of tickers) {
      const tick = ticker.push(events.get(frame) ?? []);
      if (tick) ticks.push(tick);
    }
  }
  return ticks;
}
