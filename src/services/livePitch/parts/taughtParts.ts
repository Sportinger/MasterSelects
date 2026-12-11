// Parts taught to a Live Notes analysis: what is saved, and the rules for teaching one.

import { decodePartNotes, encodePartNotes, PART_FRAME_RATE, type PartNote } from './partNotes';
import { partTicks, PART_OVERSAMPLING, PART_TICKS_PER_SECOND } from './partFeatures';
import { t } from '../../../i18n';

export const MAX_TAUGHT_PARTS = 8;
/** Less than this cannot be told apart from other music. */
export const MIN_PART_SECONDS = 4;
export const MIN_PART_NOTES = 6;

export interface TaughtPart {
  id: string;
  name: string;
  /** 0..7: picks the part's two CCs and stays with it when other parts are deleted. */
  slot: number;
  /** Played length, for display. */
  seconds: number;
  /** Encoded notes (partNotes.ts). */
  notes: string;
}

export interface TaughtPartDraft {
  seconds: number;
  notes: string;
}

/** Runtime view of one part (status of the analysis). */
export interface TaughtPartStatus {
  id: string;
  playing: boolean;
  position: number;
  match: number;
}

/** First free slot, or -1 when all are taken. */
export function freePartSlot(parts: readonly TaughtPart[]): number {
  for (let slot = 0; slot < MAX_TAUGHT_PARTS; slot += 1) if (!parts.some((part) => part.slot === slot)) return slot;
  return -1;
}

/** "Part A" for the first slot; counts on when the name is taken. */
export function newPartName(parts: readonly TaughtPart[], slot: number): string {
  const base = `Part ${String.fromCharCode(65 + slot)}`;
  let name = base;
  for (let n = 2; parts.some((part) => part.name === name); n += 1) name = `${base} ${n}`;
  return name;
}

export function isReadablePart(part: Pick<TaughtPart, 'notes'>): boolean {
  return decodePartNotes(part.notes) !== null;
}

/** What to save of the recorded notes, or why they are not enough. */
export function draftPart(notes: readonly PartNote[]): TaughtPartDraft | { problem: string } {
  const sounding = partTicks(notes).length / PART_OVERSAMPLING / PART_TICKS_PER_SECOND;
  if (notes.length < MIN_PART_NOTES || sounding < MIN_PART_SECONDS) {
    return { problem: t('Not saved: too short. Play at least {seconds} seconds and {notes} notes.', { seconds: MIN_PART_SECONDS, notes: MIN_PART_NOTES }) };
  }
  const frames = Math.max(...notes.map((note) => note.start + note.length));
  return { seconds: Math.round(frames / PART_FRAME_RATE), notes: encodePartNotes(notes) };
}
