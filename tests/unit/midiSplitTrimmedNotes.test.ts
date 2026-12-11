import { describe, expect, it } from 'vitest';

import { useTimelineStore } from '../../src/stores/timeline';
import { isNoteStartInWindow, noteAbsoluteStart } from '../../src/services/midi/midiClipTiming';
import type { TimelineClip } from '../../src/types/timeline';
import type { MidiNote } from '../../src/types/midiClip';
import { createMockClip, createMockTrack } from '../helpers/mockData';

/**
 * A17: a MIDI clip with notes at 0/1/2/3 s, trimmed to 2 s and split at 1 s, came out with one note
 * per part; the notes at 2 and 3 s were deleted, so enlarging the right part brought nothing back.
 */
const note = (start: number, pitch: number): MidiNote => ({ id: `n${pitch}`, pitch, start, duration: 0.5, velocity: 0.8 });

describe('splitting a trimmed MIDI clip (A17)', () => {
  it('keeps the trimmed notes in the right part, hidden until it is enlarged', () => {
    const clip = createMockClip({
      id: 'midi-clip', trackId: 'midi-1', startTime: 10, duration: 2, inPoint: 0, outPoint: 2,
      source: { type: 'midi', naturalDuration: 4 },
      midiData: { notes: [note(0, 60), note(1, 62), note(2, 64), note(3, 65)] },
    } as Partial<TimelineClip>);
    useTimelineStore.setState({
      tracks: [createMockTrack({ id: 'midi-1', type: 'midi' as never })],
      clips: [clip],
      clipKeyframes: new Map(),
    });

    useTimelineStore.getState().splitClip('midi-clip', 11);

    const [first, second] = useTimelineStore.getState().clips.toSorted((a, b) => a.startTime - b.startTime);
    const visible = (part: TimelineClip) => (part.midiData?.notes ?? [])
      .filter(n => isNoteStartInWindow(part, n)).map(n => n.pitch);
    expect(visible(first)).toEqual([60]);
    expect(visible(second)).toEqual([62]);
    // Every kept note still plays at its original absolute time once revealed.
    expect((second.midiData?.notes ?? []).map(n => [n.pitch, noteAbsoluteStart(second, n)]))
      .toEqual([[62, 11], [64, 12], [65, 13]]);
    // Enlarging the right part by 2 s brings the notes at 2 and 3 s back.
    expect(visible({ ...second, duration: 3, outPoint: 3 })).toEqual([62, 64, 65]);
  });
});
