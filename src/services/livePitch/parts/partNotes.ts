// The notes of a taught part: recorded from the frame results of the note
// network and saved as a short string (about 5 bytes per note). Notes are kept,
// not features, so a better matcher can read parts taught earlier.

import type { LivePitchFrameResult } from '../livePitchTypes';

/** Frames of the note network per second. */
export const PART_FRAME_RATE = 50;
/** Longest part, in frames (3 minutes). */
export const MAX_PART_FRAMES = 180 * PART_FRAME_RATE;

export interface PartNote {
  /** Frame of the attack, counted from the start of the part. */
  start: number;
  /** Frames the note is held. */
  length: number;
  /** MIDI number. */
  note: number;
  velocity: number;
}

/** What a part needs from a frame result. */
export type PartFrame = Pick<LivePitchFrameResult, 'events' | 'notes'>;

const FORMAT = '1:';

/** "1:" and base64: start (since the previous note) and length as variable-length numbers, note, velocity. */
export function encodePartNotes(notes: readonly PartNote[]): string {
  const bytes: number[] = [];
  const number = (value: number) => {
    let rest = Math.max(0, Math.round(value));
    while (rest > 127) {
      bytes.push((rest & 127) | 128);
      rest >>>= 7;
    }
    bytes.push(rest);
  };
  let last = 0;
  for (const { start, length, note, velocity } of notes.toSorted((a, b) => a.start - b.start || a.note - b.note)) {
    number(start - last);
    number(length);
    bytes.push(note & 127, velocity & 127);
    last = start;
  }
  return FORMAT + btoa(bytes.map((byte) => String.fromCharCode(byte)).join(''));
}

/** Null when the text is not a part this version can read. */
export function decodePartNotes(text: string): PartNote[] | null {
  if (!text.startsWith(FORMAT)) return null;
  let binary: string;
  try {
    binary = atob(text.slice(FORMAT.length));
  } catch {
    return null;
  }
  let at = 0;
  const number = () => {
    let value = 0;
    for (let shift = 0; shift < 28; shift += 7) {
      const byte = binary.charCodeAt(at);
      at += 1;
      value |= (byte & 127) << shift;
      if (!(byte & 128)) break;
    }
    return value;
  };
  const notes: PartNote[] = [];
  let start = 0;
  while (at < binary.length) {
    start += number();
    const length = number();
    if (at + 2 > binary.length) return null;
    notes.push({ start, length, note: binary.charCodeAt(at), velocity: binary.charCodeAt(at + 1) });
    at += 2;
  }
  return notes;
}

/** Collects the notes while a part is being taught. */
export class PartRecorder {
  private readonly notes: PartNote[] = [];
  private readonly held = new Map<number, PartNote>();
  private frame = -1;

  get frames(): number {
    return this.frame + 1;
  }

  get noteCount(): number {
    return this.notes.length;
  }

  get full(): boolean {
    return this.frames >= MAX_PART_FRAMES;
  }

  push({ events, notes }: PartFrame): void {
    this.frame += 1;
    for (const event of events) {
      this.release(event.note);
      if (event.type === 'on') this.hold(event.note, event.velocity);
    }
    // Notes that already sounded when the recording began.
    if (this.frame === 0) for (const { note, velocity } of notes) if (!this.held.has(note)) this.hold(note, velocity);
  }

  /** The recorded notes, without the silence before the first one. */
  finish(): PartNote[] {
    for (const note of [...this.held.keys()]) this.release(note);
    const first = this.notes.reduce((min, note) => Math.min(min, note.start), Infinity);
    return this.notes.map((note) => ({ ...note, start: note.start - first }));
  }

  private hold(note: number, velocity: number): void {
    const entry = { start: this.frame, length: 1, note, velocity };
    this.notes.push(entry);
    this.held.set(note, entry);
  }

  private release(note: number): void {
    const entry = this.held.get(note);
    if (!entry) return;
    entry.length = Math.max(1, this.frame - entry.start);
    this.held.delete(note);
  }
}
