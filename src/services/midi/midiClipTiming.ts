// MIDI clip timing model (issue #232).
//
// A MIDI clip is a fixed canvas of notes plus a movable WINDOW onto that canvas:
//
//   - `note.start` is CONTENT time — seconds from the clip's content origin
//     (origin = 0). It never changes when the clip is resized; it only changes
//     when the user actually edits the note.
//   - `[clip.inPoint, clip.outPoint]` is the visible/playable window into the
//     content (`outPoint = inPoint + duration`). Resizing a clip moves this
//     window, not the notes. Extending a clip from the LEFT pushes `inPoint`
//     below 0 (empty space before the content origin), so both `inPoint` and a
//     note placed there have NEGATIVE content time — that is valid, not clamped.
//   - On the timeline the window's left edge sits at `clip.startTime`, so a note
//     at content time `t` plays at absolute time `startTime + (t - inPoint)`.
//
// Because every existing MIDI clip has `inPoint === 0`, these formulas reduce to
// the old `startTime + note.start` behavior — so this is backward compatible.
// Centralizing the mapping keeps the scheduler, piano roll, clip preview and
// ghost notes from drifting apart.

import type { MidiNote } from '../../types/midiClip';

const EPSILON = 0.0001;

/** The clip fields the timing model needs (subset of TimelineClip). */
export interface MidiClipWindow {
  startTime: number;
  duration: number;
  inPoint: number;
  outPoint: number;
}

/** Absolute timeline time (seconds) at which a note starts. */
export function noteAbsoluteStart(clip: MidiClipWindow, note: Pick<MidiNote, 'start'>): number {
  return clip.startTime + (note.start - clip.inPoint);
}

/** Convert a clip-local offset (seconds from the window's left edge) to content time. */
export function clipLocalToContentTime(clip: Pick<MidiClipWindow, 'inPoint'>, localSeconds: number): number {
  return clip.inPoint + localSeconds;
}

/** Convert a note's content time to a clip-local offset (seconds from the window's left edge). */
export function contentTimeToClipLocal(clip: Pick<MidiClipWindow, 'inPoint'>, contentTime: number): number {
  return contentTime - clip.inPoint;
}

/**
 * Whether a note's START falls inside the clip's visible window `[inPoint, outPoint)`.
 * Notes outside the window are hidden/silent but their data is preserved, so a
 * later enlarge reveals them again.
 */
export function isNoteStartInWindow(clip: Pick<MidiClipWindow, 'inPoint' | 'outPoint'>, note: Pick<MidiNote, 'start'>): boolean {
  return note.start >= clip.inPoint - EPSILON && note.start < clip.outPoint - EPSILON;
}

/** The two independent note sets produced by cutting a MIDI clip. */
export interface MidiNoteCutResult {
  /** Notes for the left clip, rebased so the clip's content origin is 0. */
  left: MidiNote[];
  /** Notes for the right clip, rebased so the clip's content origin is 0. */
  right: MidiNote[];
}

/**
 * Partition a MIDI clip's notes for a CUT at content time `cut`, producing two
 * INDEPENDENT, self-contained note sets — not two windows onto a shared array.
 *
 * A cut splits the clip into two standalone clips, matching every DAW. So here:
 *
 *   - A note is assigned WHOLE by where its START falls relative to the cut
 *     (same rule the scheduler uses via {@link isNoteStartInWindow}), then
 *     REBASED to its new clip's origin: left notes shift by `inPoint`, right
 *     notes by `cut`. Notes are never sliced — a note starting just before the
 *     cut stays in the left clip and rings out past the cut, as before the split.
 *   - Notes outside the visible window `[inPoint, outPoint)` are KEPT, still
 *     hidden: those trimmed away on the left stay before the left clip's window
 *     (negative content time), those trimmed away on the right stay after the
 *     right clip's window. Enlarging either part later brings them back, exactly
 *     as enlarging the uncut clip would have (A17).
 *
 * `makeNote` builds a note for a target clip from a source note plus the rebased
 * `start`/`duration`; the caller supplies it so this stays free of ID generation.
 */
export function partitionMidiNotesAtCut(
  notes: readonly MidiNote[],
  window: Pick<MidiClipWindow, 'inPoint' | 'outPoint'>,
  cut: number,
  makeNote: (source: MidiNote, rebased: { start: number; duration: number }) => MidiNote,
): MidiNoteCutResult {
  const { inPoint } = window;
  const left: MidiNote[] = [];
  const right: MidiNote[] = [];

  for (const note of notes) {
    if (note.start < cut - EPSILON) {
      // Starts left of the cut (visible, or trimmed away before inPoint): keep the
      // WHOLE note, rebased to the left clip's origin.
      left.push(makeNote(note, { start: note.start - inPoint, duration: note.duration }));
    } else {
      // Starts at or after the cut (visible, or trimmed away after outPoint).
      right.push(makeNote(note, { start: note.start - cut, duration: note.duration }));
    }
  }

  return { left, right };
}

/** One source MIDI clip's contribution to a merge (subset of TimelineClip). */
export interface MidiMergeSegment {
  startTime: number;
  inPoint: number;
  outPoint: number;
  notes: readonly MidiNote[];
}

/**
 * Combine several MIDI clips ("glue") into one note set on a merged clip whose
 * content origin sits at `mergedStartTime` (the merged clip has `inPoint = 0`).
 *
 * This is the inverse of {@link partitionMidiNotesAtCut}: every note keeps its
 * ABSOLUTE timeline position. A note's absolute start is `startTime + (start -
 * inPoint)` (the windowed model), so in the merged clip it becomes
 * `absoluteStart - mergedStartTime`. Notes inside their source clip's window are
 * taken (same rule as {@link isNoteStartInWindow}); a hidden note is kept only
 * when it lies outside `[mergedStartTime, mergedEndTime)` and so stays hidden —
 * hidden notes are never resurrected, and cut↔glue stays symmetric.
 * Overlapping clips simply contribute their notes side by side (polyphony).
 *
 * `makeNote` mirrors the partition callback so callers share one note builder.
 */
export function mergeMidiNotes(
  segments: readonly MidiMergeSegment[],
  mergedStartTime: number,
  makeNote: (source: MidiNote, rebased: { start: number; duration: number }) => MidiNote,
  mergedEndTime?: number,
): MidiNote[] {
  const merged: MidiNote[] = [];
  // Hidden notes already kept, by pitch, velocity, start and length: stacked copies of one trimmed clip carry the
  // same hidden notes, and gluing them must not pile up silent duplicates that a later enlarge would play.
  const hiddenKept = new Set<string>();
  for (const segment of segments) {
    for (const note of segment.notes) {
      const absoluteStart = segment.startTime + (note.start - segment.inPoint);
      const visible = isNoteStartInWindow(segment, note);
      // A hidden note survives only where it stays hidden in the merged clip: before its start or
      // after its end, so a later enlarge still brings it back (A17). Inside it would turn audible.
      const staysHidden = mergedEndTime !== undefined
        && (absoluteStart < mergedStartTime - EPSILON || absoluteStart >= mergedEndTime - EPSILON);
      if (!visible && !staysHidden) continue;
      const start = absoluteStart - mergedStartTime;
      if (!visible) {
        const key = `${note.pitch}:${note.velocity}:${Math.round(start / EPSILON)}:${Math.round(note.duration / EPSILON)}`;
        if (hiddenKept.has(key)) continue;
        hiddenKept.add(key);
      }
      merged.push(makeNote(note, { start, duration: note.duration }));
    }
  }
  return merged;
}
