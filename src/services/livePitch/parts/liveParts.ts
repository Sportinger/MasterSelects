// Taught parts of one running analysis: recognises them in the note frames and
// records a new one while it is being taught.

import { PartRecognizer, findSimilarPart, type PartState } from './partRecognizer';
import { PartRecorder, PART_FRAME_RATE, type PartFrame } from './partNotes';
import { draftPart, type TaughtPart, type TaughtPartDraft } from './taughtParts';

export type TeachingResult =
  /** `similar` names a part the new one can be confused with. */
  | { draft: TaughtPartDraft; similar: string | null }
  | { problem: string };

export class LiveParts {
  private readonly recognizer = new PartRecognizer();
  private recorder: PartRecorder | null = null;
  private parts: readonly TaughtPart[] = [];

  get teaching(): { seconds: number; notes: number } | null {
    return this.recorder && { seconds: Math.floor(this.recorder.frames / PART_FRAME_RATE), notes: this.recorder.noteCount };
  }

  /** The longest possible part is recorded: finish now. */
  get full(): boolean {
    return this.recorder?.full ?? false;
  }

  setParts(parts: readonly TaughtPart[]): void {
    if (parts === this.parts) return;
    this.parts = parts;
    this.recognizer.setParts(parts);
  }

  push(frame: PartFrame): PartState[] | null {
    this.recorder?.push(frame);
    return this.recognizer.push(frame);
  }

  states(): PartState[] {
    return this.recognizer.states();
  }

  startTeaching(): void {
    this.recorder = new PartRecorder();
  }

  cancelTeaching(): void {
    this.recorder = null;
  }

  /** Null when nothing was being taught. */
  finishTeaching(): TeachingResult | null {
    if (!this.recorder) return null;
    const notes = this.recorder.finish();
    this.recorder = null;
    const draft = draftPart(notes);
    if ('problem' in draft) return draft;
    const similar = findSimilarPart(notes, this.parts);
    return { draft, similar: this.parts.find((part) => part.id === similar)?.name ?? null };
  }
}
