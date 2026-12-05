import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/services/midi/midiCommands', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/services/midi/midiCommands')>()),
  triggerMIDIParameterBinding: vi.fn(async () => undefined),
}));

import { useMIDIStore } from '../../src/stores/midiStore';
import { triggerMIDIParameterBinding } from '../../src/services/midi/midiCommands';
import { dispatchMIDIInputMessage } from '../../src/services/midi/midiInputDispatcher';
import { LiveNotesMidiDevice } from '../../src/services/livePitch/liveNotesMidiDevice';
import { decodeProjectDomains, encodeProjectDomains } from '../../src/services/project/repository/domains/projectDomains';
import { entityKey } from '../../src/services/project/repository/domains/jsonBoundary';
import { prepareOtherDomainMutation } from '../../src/services/project/repository/transaction/domainAdapters/otherDomainsAdapter';
import { sanitizeMIDIParameterBindings, type MIDIParameterBinding, type MIDIParameterBindings } from '../../src/types/midi';
import type { ProjectFile } from '../../src/services/project/types/project.types';
import type { LivePitchFrameResult } from '../../src/services/livePitch/livePitchTypes';

const BINDING: MIDIParameterBinding = {
  id: 'parameter:clip-1:effect.fx-1.lumaBandwidth',
  clipId: 'clip-1',
  property: 'effect.fx-1.lumaBandwidth',
  label: 'Luma Bandwidth',
  min: 0,
  max: 1,
  currentValue: 0.1,
  damping: true,
  message: { type: 'control-change', channel: 16, control: 102 },
};
// What a reload made of the last removed binding (2026-12-05).
const FRAGMENT = { currentValue: 0.1 } as unknown as MIDIParameterBinding;

function project(parameterBindings: MIDIParameterBindings): ProjectFile {
  return {
    version: 1, name: 'MIDI', createdAt: '2026-12-05', updatedAt: '2026-12-05',
    settings: { width: 1920, height: 1080, frameRate: 30, sampleRate: 48000 },
    media: [], folders: [], compositions: [], activeCompositionId: null, openCompositionIds: [], expandedFolderIds: [],
    uiState: { midi: { isEnabled: true, transportBindings: { playPause: null, stop: null }, slotBindings: {}, parameterBindings } },
  } as unknown as ProjectFile;
}

describe('MIDI binding integrity', () => {
  beforeEach(() => {
    vi.mocked(triggerMIDIParameterBinding).mockClear();
    useMIDIStore.setState({ parameterBindings: {}, learnTarget: null, lastMessage: null, activeMappingIds: {} });
  });

  afterEach(() => {
    useMIDIStore.setState({ parameterBindings: {}, learnTarget: null, lastMessage: null, activeMappingIds: {} });
    vi.restoreAllMocks();
  });

  it('skips a binding without a message and still drives the valid one', () => {
    useMIDIStore.setState({ parameterBindings: { [BINDING.id]: BINDING, broken: FRAGMENT } });
    expect(() => dispatchMIDIInputMessage([0xbf, 102, 90])).not.toThrow();
    expect(triggerMIDIParameterBinding).toHaveBeenCalledWith(expect.objectContaining({ id: BINDING.id }), 90);
  });

  it('never throws a handler failure into the Live Notes frame loop', () => {
    useMIDIStore.setState({ parameterBindings: { [BINDING.id]: BINDING } });
    vi.mocked(triggerMIDIParameterBinding).mockImplementation(() => { throw new Error('applicator failed'); });
    const device = new LiveNotesMidiDevice({
      channel: 16,
      outputs: { notes: true, level: true, onset: false, count: false, range: false, pitchClass: false, chroma: true },
      send: (data) => dispatchMIDIInputMessage(data),
    });
    const frame = {
      frame: 1, events: [], notes: [], levelDb: -12, peakDb: -6, computeMs: 1,
      summary: { count: 0, lowest: null, highest: null, dominantPitchClass: null, chroma: Array.from({ length: 12 }, (_, i) => (i === 0 ? 0.8 : 0)) },
    } as unknown as LivePitchFrameResult;
    expect(() => device.handleFrame(frame)).not.toThrow();
    expect(triggerMIDIParameterBinding).toHaveBeenCalled();
  });

  it('keeps a continuous CC to one highlight write instead of two per message', () => {
    useMIDIStore.setState({ parameterBindings: { [BINDING.id]: BINDING } });
    const listener = vi.fn();
    const unsubscribe = useMIDIStore.subscribe(listener);
    for (let value = 0; value < 50; value += 1) dispatchMIDIInputMessage([0xbf, 102, value]);
    unsubscribe();
    // One highlight write and one readout write, not 100 of each.
    expect(listener.mock.calls.length).toBeLessThanOrEqual(2);
    expect(useMIDIStore.getState().activeMappingIds[BINDING.id]).toBeDefined();
    expect(triggerMIDIParameterBinding).toHaveBeenCalledTimes(50);
  });

  it('drops incomplete bindings from saved sources', () => {
    expect(sanitizeMIDIParameterBindings({ [BINDING.id]: BINDING, broken: FRAGMENT, other: { ...BINDING, message: { type: 'control-change', channel: 0, control: 3 } } }))
      .toEqual({ [BINDING.id]: BINDING });
    expect(sanitizeMIDIParameterBindings(null)).toEqual({});
    const merge = useMIDIStore.persist.getOptions().merge!;
    const merged = merge({ parameterBindings: { broken: FRAGMENT, [BINDING.id]: BINDING } }, useMIDIStore.getState()) as ReturnType<typeof useMIDIStore.getState>;
    expect(Object.keys(merged.parameterBindings)).toEqual([BINDING.id]);
  });

  it('clears the stored workspace part when the last binding with a current value is removed', () => {
    const key = entityKey('midi', 'project', 'bindings');
    const saved = encodeProjectDomains(project({ [BINDING.id]: BINDING }));
    const savedWorkspace = saved.workspace as { nested: Record<string, unknown> };
    // currentValue is a workspace field: it is kept beside the binding, not in it.
    expect(savedWorkspace.nested[key]).toBeDefined();

    const removed = encodeProjectDomains(project({}));
    const removedWorkspace = removed.workspace as { nested: Record<string, unknown> };
    expect(removedWorkspace.nested[key]).toBeUndefined();
    // The old view stays when nothing replaces it, and decoding brings the binding back as a fragment.
    const stale = decodeProjectDomains(removed.entities, { ...removedWorkspace, nested: { ...removedWorkspace.nested, [key]: savedWorkspace.nested[key] } }, removed.journals);
    expect(stale.uiState?.midi?.parameterBindings).toEqual({ [BINDING.id]: { currentValue: 0.1 } });

    // The removal now writes an empty view for the key, and the decoded bindings stay empty.
    const plan = prepareOtherDomainMutation('midi', { parameterBindings: { [BINDING.id]: BINDING }, transportBindings: { playPause: null, stop: null }, slotBindings: {} },
      { parameterBindings: {} }, saved.entities);
    const view = plan.views.find((entry) => entry.key === `codec/nested/${key}`);
    expect(view?.value).toEqual({});
    const cleared = decodeProjectDomains(removed.entities, { ...removedWorkspace, nested: { ...removedWorkspace.nested, [key]: view!.value } }, removed.journals);
    expect(cleared.uiState?.midi?.parameterBindings).toEqual({});
  });
});
