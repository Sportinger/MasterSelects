// Decides which taught part is playing. One part at a time: it has to match
// enough music and clearly more than every other part. Late but right: while two
// parts are alike, nothing is recognised until the music tells them apart.

import { PartTicker, partTicks, PART_OVERSAMPLING, PART_TICKS_PER_SECOND } from './partFeatures';
import { PartMatcher } from './partMatcher';
import { decodePartNotes, type PartFrame, type PartNote } from './partNotes';

/** Matched seconds that start a part, and below which it ends. */
const START_SCORE = 1;
const END_SCORE = 0.3;
/** It also ends when its score falls to this share of its peak: the music went elsewhere. */
const END_SHARE = 0.4;
/** The best part must be this much better than the second. */
const CLEARLY = 1.25;
/** Ticks a low score or a pause may last before the part ends; after its last second pauses end it sooner. */
const LOST_TICKS = 8;
const PAUSE_TICKS = 3 * PART_TICKS_PER_SECOND;
const FINAL_PAUSE_TICKS = 8;
const FINAL_SECONDS = 1;

export interface RecognizerPart {
  id: string;
  /** Encoded notes (partNotes.ts). */
  notes: string;
}

export interface PartState {
  id: string;
  playing: boolean;
  /** 0..1 through the part; 0 while it does not play. */
  position: number;
  /** 0..1: how much of the needed match is there. */
  match: number;
}

interface Entry extends RecognizerPart {
  matcher: PartMatcher;
  seconds: number;
}

export class PartRecognizer {
  private entries: Entry[] = [];
  private readonly ticker = new PartTicker();
  private current: string | null = null;
  private lost = 0;
  private peak = 0;
  private pause = 0;

  /** Parts that stay keep their state. */
  setParts(parts: readonly RecognizerPart[]): void {
    this.entries = parts.map(({ id, notes }) => {
      const known = this.entries.find((entry) => entry.id === id && entry.notes === notes);
      if (known) return known;
      const ticks = partTicks(decodePartNotes(notes) ?? []);
      return { id, notes, matcher: new PartMatcher(ticks), seconds: ticks.length / PART_OVERSAMPLING / PART_TICKS_PER_SECOND };
    });
    if (!this.entries.some((entry) => entry.id === this.current)) this.current = null;
  }

  reset(): void {
    this.current = null;
    this.lost = 0;
    this.pause = 0;
    for (const { matcher } of this.entries) matcher.reset();
  }

  /** One frame of the note network; the states of all parts ten times per second, otherwise null. */
  push(frame: Pick<PartFrame, 'events'>): PartState[] | null {
    const tick = this.ticker.push(frame.events);
    if (tick === undefined) return null;
    if (tick) {
      this.pause = 0;
      for (const { matcher } of this.entries) matcher.push(tick);
      this.decide();
    } else {
      this.pause += 1;
      const now = this.entries.find((entry) => entry.id === this.current);
      const over = now !== undefined && (1 - now.matcher.position) * now.seconds <= FINAL_SECONDS;
      // After a real pause the music starts afresh: scraps on both sides must not add up.
      if (this.pause >= PAUSE_TICKS || (over && this.pause >= FINAL_PAUSE_TICKS)) this.reset();
    }
    return this.states();
  }

  states(): PartState[] {
    return this.entries.map(({ id, matcher }) => {
      const playing = id === this.current;
      return { id, playing, position: playing ? matcher.position : 0, match: playing ? 1 : Math.min(1, matcher.score / START_SCORE) };
    });
  }

  private decide(): void {
    const [best, second] = this.entries.toSorted((a, b) => b.matcher.score - a.matcher.score);
    if (!best) return;
    const now = this.entries.find((entry) => entry.id === this.current);
    this.peak = Math.max(this.peak, now?.matcher.score ?? 0);
    this.lost = now && now.matcher.score < Math.max(END_SCORE, END_SHARE * this.peak) ? this.lost + 1 : 0;
    if (now && this.lost >= LOST_TICKS) {
      // Also forget the paths, or what is left of them would start the part again.
      now.matcher.reset();
      this.current = null;
      this.lost = 0;
    }
    if (best.id !== this.current && best.matcher.score >= START_SCORE
      && best.matcher.score >= CLEARLY * (second?.matcher.score ?? 0)) {
      this.current = best.id;
      this.lost = 0;
      this.peak = best.matcher.score;
    }
  }
}

/** Id of the part that `notes` would be taken for, or null. */
export function findSimilarPart(notes: readonly PartNote[], parts: readonly RecognizerPart[]): string | null {
  const ticks = partTicks(notes).filter((_, i) => i % PART_OVERSAMPLING === 0);
  for (const part of parts) {
    const matcher = new PartMatcher(partTicks(decodePartNotes(part.notes) ?? []));
    let alike = 0;
    for (const tick of ticks) {
      matcher.push(tick);
      if (matcher.score >= START_SCORE) alike += 1;
    }
    if (alike > ticks.length / 3) return part.id;
  }
  return null;
}
