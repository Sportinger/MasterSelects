import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/services/midi/midiCommands', () => ({
  triggerMIDIParameterBinding: vi.fn(async () => {}),
  triggerMIDITransportAction: vi.fn(async () => {}),
  triggerMarkerMIDIBinding: vi.fn(async () => {}),
  triggerSlotMIDIAction: vi.fn(async () => {}),
}));

import { LiveNotesMidiDevice, LIVE_NOTES_CC, levelToCC, tempoToCC } from '../../src/services/livePitch/liveNotesMidiDevice';
import { dispatchMIDIInputMessage } from '../../src/services/midi/midiInputDispatcher';
import { triggerMIDIParameterBinding } from '../../src/services/midi/midiCommands';
import type { LiveRhythmFrame } from '../../src/services/livePitch/rhythm/liveRhythmAnalyzer';
import { useLivePitchStore } from '../../src/stores/livePitchStore';
import { useMIDIStore } from '../../src/stores/midiStore';
import { DEFAULT_LIVE_PITCH_OUTPUTS, type LivePitchFrameResult } from '../../src/services/livePitch/livePitchTypes';

function result(patch: Partial<LivePitchFrameResult> = {}): LivePitchFrameResult {
  return {
    frame: 10,
    publishedRow: 8,
    deadlineMs: 50,
    delayFrames: 2,
    events: [],
    notes: [],
    summary: { count: 0, lowest: null, highest: null, chroma: new Array(12).fill(0), dominantPitchClass: null },
    silent: false,
    levelDb: -30,
    peakDb: -20,
    computeMs: 1,
    backlog: 0,
    ...patch,
  };
}

describe('LiveNotesMidiDevice', () => {
  let sent: number[][];
  let learning: boolean;
  let device: LiveNotesMidiDevice;

  beforeEach(() => {
    sent = [];
    learning = false;
    device = new LiveNotesMidiDevice({
      channel: 16,
      outputs: { ...DEFAULT_LIVE_PITCH_OUTPUTS, chroma: true },
      send: (data) => sent.push(data),
      isLearning: () => learning,
    });
  });

  it('sends Note-On/Off on its channel and CCs only when they change', () => {
    device.handleFrame(result({
      events: [{ type: 'on', note: 60, velocity: 90 }],
      summary: { count: 1, lowest: 60, highest: 60, chroma: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], dominantPitchClass: 0 },
    }));
    expect(sent).toContainEqual([0x9f, 60, 90]);
    expect(sent).toContainEqual([0xbf, LIVE_NOTES_CC.level, levelToCC(-30)]);
    expect(sent).toContainEqual([0xbf, LIVE_NOTES_CC.count, 11]);
    expect(sent).toContainEqual([0xbf, LIVE_NOTES_CC.lowest, 60]);
    expect(sent).toContainEqual([0xbf, LIVE_NOTES_CC.chromaBase, 127]);
    const count = sent.length;
    device.handleFrame(result({
      summary: { count: 1, lowest: 60, highest: 60, chroma: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], dominantPitchClass: 0 },
    }));
    expect(sent.length).toBe(count);
    device.handleFrame(result({ events: [{ type: 'off', note: 60, velocity: 0 }] }));
    expect(sent).toContainEqual([0x8f, 60, 0]);
    expect(device.heldNotes()).toEqual([]);
  });

  it('pulses the attack trigger and pauses continuous CCs during MIDI learn', () => {
    device.handleOnset({ strengthDb: 20, levelDb: -20 });
    expect(sent).toContainEqual([0xbf, LIVE_NOTES_CC.onset, 127]);
    device.handleFrame(result());
    device.handleFrame(result());
    expect(sent).toContainEqual([0xbf, LIVE_NOTES_CC.onset, 0]);

    sent = [];
    learning = true;
    device.handleFrame(result({ levelDb: -10, events: [{ type: 'on', note: 64, velocity: 70 }] }));
    expect(sent).toEqual([[0x9f, 64, 70]]);
    device.sendLearn('count');
    expect(sent).toContainEqual([0xbf, LIVE_NOTES_CC.count, 127]);
    device.sendLearn('chroma3');
    expect(sent).toContainEqual([0xbf, LIVE_NOTES_CC.chromaBase + 3, 127]);
  });

  it('releases held notes on the old channel when the channel changes', () => {
    device.handleFrame(result({ events: [{ type: 'on', note: 48, velocity: 50 }] }));
    device.setChannel(3);
    expect(sent).toContainEqual([0x8f, 48, 0]);
    device.handleFrame(result({ events: [{ type: 'on', note: 50, velocity: 50 }] }));
    expect(sent).toContainEqual([0x92, 50, 50]);
    device.releaseAll();
    expect(sent).toContainEqual([0x82, 50, 0]);
  });
});

describe('LiveNotesMidiDevice rhythm outputs', () => {
  const still: LiveRhythmFrame = {
    kick: 0, snare: 0, hat: 0, bass: 0, mids: 0, highs: 0, beat: 0, pattern: 0, beatPhase: 0, barPhase: 0, bpm: 0, confidence: 0, grid: null, step: -1, urgent: false,
  };

  it('keeps every CC number to itself and clear of the existing ones', () => {
    const { chromaBase, taughtPlayingBase, taughtPositionBase, ...single } = LIVE_NOTES_CC;
    const range = (base: number, length: number) => Array.from({ length }, (_, i) => base + i);
    const numbers = [...Object.values(single), ...range(chromaBase, 12), ...range(taughtPlayingBase, 8), ...range(taughtPositionBase, 8)];
    expect(new Set(numbers).size).toBe(numbers.length);
    expect(Math.max(...numbers)).toBeLessThan(120);
  });

  it('sends changed values only and returns to 0 when an output is switched off or the source stops', () => {
    let sent: number[][] = [];
    const device = new LiveNotesMidiDevice({ channel: 16, outputs: { ...DEFAULT_LIVE_PITCH_OUTPUTS }, send: (data) => sent.push(data) });
    device.handleRhythm({ ...still, kick: 1, beatPhase: 0.5, bpm: 130 });
    expect(sent).toContainEqual([0xbf, LIVE_NOTES_CC.kick, 127]);
    expect(sent).toContainEqual([0xbf, LIVE_NOTES_CC.beatPhase, 64]);
    expect(sent).toContainEqual([0xbf, LIVE_NOTES_CC.tempo, 64]);
    sent = [];
    device.handleRhythm({ ...still, kick: 1, beatPhase: 0.5, bpm: 130 });
    expect(sent).toEqual([]);
    device.setOutputs({ ...DEFAULT_LIVE_PITCH_OUTPUTS, drums: false });
    expect(sent).toEqual([[0xbf, LIVE_NOTES_CC.kick, 0]]);
    device.releaseAll();
    expect(sent).toContainEqual([0xbf, LIVE_NOTES_CC.beatPhase, 0]);
    expect(sent).toContainEqual([0xbf, LIVE_NOTES_CC.tempo, 0]);
  });

  it('maps 60..200 BPM to 1..127 and no beat to 0', () => {
    expect([0, 60, 130, 200, 240].map(tempoToCC)).toEqual([0, 1, 64, 127, 127]);
  });

  it('saved analyses without the new switches load with their defaults', async () => {
    const { notes, level, onset, count, range, pitchClass } = DEFAULT_LIVE_PITCH_OUTPUTS;
    const old = { id: 'a', label: 'Live Notes 1', source: 'input', deviceId: '', trackId: '', channel: -1, deadlineMs: 50, midiChannel: 16, sensitivity: 0 };
    localStorage.setItem('masterselects-live-notes', JSON.stringify({
      state: { analyses: [{ ...old, outputs: { notes, level: !level, onset, count, range, pitchClass, chroma: true } }] }, version: 0,
    }));
    await useLivePitchStore.persist.rehydrate();
    expect(useLivePitchStore.getState().analyses).toHaveLength(1);
    expect(useLivePitchStore.getState().analyses[0].outputs).toEqual({ ...DEFAULT_LIVE_PITCH_OUTPUTS, level: false, chroma: true });
    useLivePitchStore.setState({ analyses: [] });
  });
});

describe('MIDI input dispatcher', () => {
  beforeEach(() => {
    vi.mocked(triggerMIDIParameterBinding).mockClear();
    useMIDIStore.setState({ parameterBindings: {}, learnTarget: null, lastMessage: null, activeMappingIds: {} });
  });

  it('virtual device messages drive note bindings; gate bindings fall back to min on Note-Off', () => {
    useMIDIStore.getState().setParameterBinding({
      id: 'clip-1:opacity',
      clipId: 'clip-1',
      property: 'opacity',
      label: 'Opacity',
      min: 0,
      max: 1,
      message: { type: 'note', channel: 16, note: 60 },
      gate: true,
    });
    dispatchMIDIInputMessage([0x9f, 60, 100]);
    expect(triggerMIDIParameterBinding).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'clip-1:opacity' }), 100);
    dispatchMIDIInputMessage([0x8f, 60, 0]);
    expect(triggerMIDIParameterBinding).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'clip-1:opacity' }), 0);
    expect(useMIDIStore.getState().lastMessage).toMatchObject({ type: 'note-off', channel: 16, note: 60 });
  });

  it('Note-Off leaves bindings without gate alone', () => {
    useMIDIStore.getState().setParameterBinding({
      id: 'clip-1:scale',
      clipId: 'clip-1',
      property: 'scale.x',
      label: 'Scale',
      message: { type: 'note', channel: 1, note: 40 },
    });
    dispatchMIDIInputMessage([0x80, 40, 0]);
    expect(triggerMIDIParameterBinding).not.toHaveBeenCalled();
  });

  it('fires every parameter binding of one CC, each with its own binding', () => {
    const base = { label: 'Level', min: 0, max: 1, message: { type: 'control-change' as const, channel: 16, control: LIVE_NOTES_CC.level } };
    useMIDIStore.getState().setParameterBinding({ ...base, id: 'parameter:tv-1:effect.fx-1.rfNoise', clipId: 'tv-1', property: 'effect.fx-1.rfNoise' });
    useMIDIStore.getState().setParameterBinding({ ...base, id: 'parameter:tv-2:effect.fx-2.rfNoise', clipId: 'tv-2', property: 'effect.fx-2.rfNoise', invert: true, max: 0.4 });
    useMIDIStore.getState().setParameterBinding({ ...base, id: 'parameter:tv-3:effect.fx-3.signalStrength', clipId: 'tv-3', property: 'effect.fx-3.signalStrength', damping: true });
    useMIDIStore.getState().setParameterBinding({ ...base, id: 'parameter:tv-4:opacity', clipId: 'tv-4', property: 'opacity', message: { type: 'control-change', channel: 16, control: 99 } });

    dispatchMIDIInputMessage([0xbf, LIVE_NOTES_CC.level, 90]);

    const calls = vi.mocked(triggerMIDIParameterBinding).mock.calls;
    expect(calls.map(([binding, value]) => [binding.id, value]).sort()).toEqual([
      ['parameter:tv-1:effect.fx-1.rfNoise', 90],
      ['parameter:tv-2:effect.fx-2.rfNoise', 90],
      ['parameter:tv-3:effect.fx-3.signalStrength', 90],
    ]);
    expect(calls.find(([binding]) => binding.clipId === 'tv-2')?.[0]).toMatchObject({ invert: true, max: 0.4 });
    expect(calls.find(([binding]) => binding.clipId === 'tv-3')?.[0]).toMatchObject({ damping: true });
    expect(Object.keys(useMIDIStore.getState().activeMappingIds)).toEqual(expect.arrayContaining([
      'parameter:tv-1:effect.fx-1.rfNoise', 'parameter:tv-2:effect.fx-2.rfNoise', 'parameter:tv-3:effect.fx-3.signalStrength',
    ]));

    // An edited binding (new range) is what the next message carries.
    useMIDIStore.getState().setParameterBinding({ ...base, id: 'parameter:tv-1:effect.fx-1.rfNoise', clipId: 'tv-1', property: 'effect.fx-1.rfNoise', max: 0.25 });
    vi.mocked(triggerMIDIParameterBinding).mockClear();
    dispatchMIDIInputMessage([0xbf, LIVE_NOTES_CC.level, 10]);
    expect(vi.mocked(triggerMIDIParameterBinding).mock.calls.find(([binding]) => binding.clipId === 'tv-1')?.[0]).toMatchObject({ max: 0.25 });
    expect(triggerMIDIParameterBinding).toHaveBeenCalledTimes(3);
  });

  it('Note-On fires every binding of the note and Note-Off only the gate bindings', () => {
    const note = { type: 'note' as const, channel: 16, note: 64 };
    useMIDIStore.getState().setParameterBinding({ id: 'parameter:a:opacity', clipId: 'a', property: 'opacity', label: 'A', min: 0, max: 1, message: note, gate: true });
    useMIDIStore.getState().setParameterBinding({ id: 'parameter:b:opacity', clipId: 'b', property: 'opacity', label: 'B', min: 0, max: 1, message: note, gate: true });
    useMIDIStore.getState().setParameterBinding({ id: 'parameter:c:opacity', clipId: 'c', property: 'opacity', label: 'C', min: 0, max: 1, message: note });

    dispatchMIDIInputMessage([0x9f, 64, 100]);
    expect(vi.mocked(triggerMIDIParameterBinding).mock.calls.map(([binding, value]) => [binding.id, value]).sort()).toEqual([
      ['parameter:a:opacity', 100], ['parameter:b:opacity', 100], ['parameter:c:opacity', 100],
    ]);

    vi.mocked(triggerMIDIParameterBinding).mockClear();
    dispatchMIDIInputMessage([0x8f, 64, 0]);
    expect(vi.mocked(triggerMIDIParameterBinding).mock.calls.map(([binding, value]) => [binding.id, value]).sort()).toEqual([
      ['parameter:a:opacity', 0], ['parameter:b:opacity', 0],
    ]);
  });

  it('MIDI learn captures a CC from a virtual device', () => {
    useMIDIStore.getState().startLearning({ kind: 'parameter', clipId: 'clip-2', property: 'opacity', label: 'Opacity' });
    dispatchMIDIInputMessage([0xbf, LIVE_NOTES_CC.level, 127]);
    const binding = Object.values(useMIDIStore.getState().parameterBindings)[0];
    expect(binding.message).toEqual({ type: 'control-change', channel: 16, control: LIVE_NOTES_CC.level });
    expect(useMIDIStore.getState().learnTarget).toBeNull();
  });
});
