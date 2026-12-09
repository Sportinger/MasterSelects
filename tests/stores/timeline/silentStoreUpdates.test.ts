// Store calls that used to change nothing without a word (agent test run on masterselects.com, 9.12.2026).
import { beforeEach, describe, expect, it } from 'vitest';
import { createTestTimelineStore } from '../../helpers/storeFactory';
import { createMockClip, createMockKeyframe, createMockTrack } from '../../helpers/mockData';
import { applyDeleteClipsOperation } from '../../../src/stores/timeline/editOperations/deleteOperations';
import { applyMidiInstrumentPatch } from '../../../src/stores/timeline/tracks/midiInstrumentPatch';
import { createDefaultMidiInstrument, type MidiInstrument } from '../../../src/types/midiClip';
import type { Keyframe, TimelineClip } from '../../../src/types';

let store: ReturnType<typeof createTestTimelineStore>;

function keyframesFor(...clipIds: string[]): Map<string, Keyframe[]> {
  return new Map(clipIds.map((clipId) => [clipId, [createMockKeyframe({ clipId, time: 0 }), createMockKeyframe({ clipId, time: 1 })]]));
}

beforeEach(() => {
  store = createTestTimelineStore();
});

describe('removing clips takes their keyframes along', () => {
  it('removeClip drops the removed clip entry and keeps the others', () => {
    store = createTestTimelineStore({
      clips: [createMockClip({ id: 'a', trackId: 'video-1' }), createMockClip({ id: 'b', trackId: 'video-1', startTime: 6 })],
      clipKeyframes: keyframesFor('a', 'b'),
    });
    store.getState().removeClip('a');
    expect(store.getState().clipKeyframes.has('a')).toBe(false);
    expect(store.getState().clipKeyframes.get('b')).toHaveLength(2);
  });

  it('the delete operation used by tools and the keyboard drops them too', () => {
    const clips = [createMockClip({ id: 'a', trackId: 'video-1' }), createMockClip({ id: 'b', trackId: 'video-1', startTime: 6 })];
    const result = applyDeleteClipsOperation(
      { id: 'op', type: 'delete-clips', clipIds: ['a'], includeLinked: false },
      clips, [createMockTrack({ id: 'video-1' })], new Set(),
      { clipKeyframes: keyframesFor('a', 'b'), timelineTime: 0 },
    );
    expect([...(result.clipKeyframes?.keys() ?? [])]).toEqual(['b']);
  });

  it('the delete operation leaves the keyframes untouched when the removed clip had none', () => {
    const result = applyDeleteClipsOperation(
      { id: 'op', type: 'delete-clips', clipIds: ['a'], includeLinked: false },
      [createMockClip({ id: 'a', trackId: 'video-1' })], [createMockTrack({ id: 'video-1' })], new Set(),
      { clipKeyframes: keyframesFor('b'), timelineTime: 0 },
    );
    expect(result.clipKeyframes).toBeUndefined();
  });

  it('removeTrack drops the keyframes of every clip on the track', () => {
    store = createTestTimelineStore({
      clips: [createMockClip({ id: 'a', trackId: 'video-1' }), createMockClip({ id: 'c', trackId: 'audio-1', source: { type: 'audio' } })],
      clipKeyframes: keyframesFor('a', 'c'),
    });
    store.getState().removeTrack('video-1');
    expect([...store.getState().clipKeyframes.keys()]).toEqual(['c']);
  });
});

describe('updateClip with fields that live in clip.source', () => {
  const material = { overrideBaseColor: true, baseColor: '#ff0000' };

  it('moves modelMaterialSettings into the source, where the renderer reads it', () => {
    store = createTestTimelineStore({
      clips: [createMockClip({ id: 'm', trackId: 'video-1', source: { type: 'model', modelUrl: 'blob:x' } })],
    });
    store.getState().updateClip('m', { modelMaterialSettings: material } as Partial<TimelineClip>);
    const clip = store.getState().clips[0];
    expect(clip.source?.modelMaterialSettings).toEqual(material);
    expect(clip.source?.modelUrl).toBe('blob:x');
    expect(clip).not.toHaveProperty('modelMaterialSettings');
  });

  it('merges into a source given in the same update', () => {
    store = createTestTimelineStore({ clips: [createMockClip({ id: 'm', trackId: 'video-1', source: { type: 'model' } })] });
    store.getState().updateClip('m', {
      source: { type: 'model', modelUrl: 'blob:new' },
      lightSettings: { kind: 'point' },
    } as unknown as Partial<TimelineClip>);
    expect(store.getState().clips[0].source).toMatchObject({ modelUrl: 'blob:new', lightSettings: { kind: 'point' } });
  });

  it('leaves other clip fields alone', () => {
    store = createTestTimelineStore({ clips: [createMockClip({ id: 'v', trackId: 'video-1' })] });
    const before = store.getState().clips[0].source;
    store.getState().updateClip('v', { name: 'Renamed' });
    expect(store.getState().clips[0].name).toBe('Renamed');
    expect(store.getState().clips[0].source).toBe(before);
  });
});

describe('MIDI instrument patches', () => {
  const gm = (): MidiInstrument => createDefaultMidiInstrument('gm');
  const synth = (): MidiInstrument => createDefaultMidiInstrument('simple-synth');

  it('synth fields on a GM instrument make it a Simple Synth', () => {
    const result = applyMidiInstrumentPatch(gm(), { waveform: 'square', gain: 0.5 } as Partial<MidiInstrument>);
    expect(result.switchedTo).toBe('simple-synth');
    expect(result.instrument).toMatchObject({ kind: 'simple-synth', waveform: 'square', gain: 0.5 });
    expect(result.instrument).not.toHaveProperty('program');
    expect(result.ignoredFields).toEqual([]);
  });

  it('GM fields on a Simple Synth make it GM, without synth leftovers', () => {
    const result = applyMidiInstrumentPatch(synth(), { program: 40 } as Partial<MidiInstrument>);
    expect(result.instrument).toEqual({ kind: 'gm', program: 40, isDrum: false, gain: 0.8 });
  });

  it('an explicit kind wins and fields of the other kind are reported, not stored', () => {
    const result = applyMidiInstrumentPatch(synth(), { kind: 'gm', waveform: 'square' } as Partial<MidiInstrument>);
    expect(result.instrument.kind).toBe('gm');
    expect(result.instrument).not.toHaveProperty('waveform');
    expect(result.ignoredFields).toEqual(['waveform']);
    expect(result.switchedTo).toBeUndefined();
  });

  it('mixed fields keep the current kind and report the foreign ones', () => {
    const result = applyMidiInstrumentPatch(gm(), { program: 3, waveform: 'square' } as Partial<MidiInstrument>);
    expect(result.instrument).toMatchObject({ kind: 'gm', program: 3 });
    expect(result.ignoredFields).toEqual(['waveform']);
  });

  it('merges the envelope of a Simple Synth', () => {
    const result = applyMidiInstrumentPatch(synth(), { adsr: { attack: 0.5 } } as Partial<MidiInstrument>);
    expect(result.instrument.kind === 'simple-synth' && result.instrument.adsr).toEqual({ attack: 0.5, decay: 0.1, sustain: 0.7, release: 0.2 });
  });

  it('setTrackMidiInstrument stores the result on a new MIDI track', () => {
    const trackId = store.getState().addTrack('midi');
    store.getState().setTrackMidiInstrument(trackId, { waveform: 'square', gain: 0.5 } as Partial<MidiInstrument>);
    const instrument = store.getState().tracks.find((track) => track.id === trackId)?.midiInstrument;
    expect(instrument).toMatchObject({ kind: 'simple-synth', waveform: 'square', gain: 0.5 });
    expect(instrument).not.toHaveProperty('program');
  });
});
