import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/services/midi/midiCommands', () => ({
  triggerMIDIParameterBinding: vi.fn(async () => {}),
  triggerMIDITransportAction: vi.fn(async () => {}),
  triggerMarkerMIDIBinding: vi.fn(async () => {}),
  triggerSlotMIDIAction: vi.fn(async () => {}),
}));

import { LiveNotesMidiDevice, LIVE_NOTES_CC, levelToCC } from '../../src/services/livePitch/liveNotesMidiDevice';
import { dispatchMIDIInputMessage } from '../../src/services/midi/midiInputDispatcher';
import { triggerMIDIParameterBinding } from '../../src/services/midi/midiCommands';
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

describe('MIDI input dispatcher', () => {
  beforeEach(() => {
    vi.mocked(triggerMIDIParameterBinding).mockClear();
    useMIDIStore.setState({ parameterBindings: {}, learnTarget: null, lastMessage: null });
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

  it('MIDI learn captures a CC from a virtual device', () => {
    useMIDIStore.getState().startLearning({ kind: 'parameter', clipId: 'clip-2', property: 'opacity', label: 'Opacity' });
    dispatchMIDIInputMessage([0xbf, LIVE_NOTES_CC.level, 127]);
    const binding = Object.values(useMIDIStore.getState().parameterBindings)[0];
    expect(binding.message).toEqual({ type: 'control-change', channel: 16, control: LIVE_NOTES_CC.level });
    expect(useMIDIStore.getState().learnTarget).toBeNull();
  });
});
