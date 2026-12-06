import { describe, expect, it } from 'vitest';
import {
  describeMIDIMappingTarget,
  shortenMIDILabel,
  stripMediaExtension,
  summarizeMIDIControlTargets,
  type MIDILabelClipInfo,
} from '../../src/services/midi/controller/midiControllerLabels';
import { collectMIDIMappingSummary } from '../../src/services/midi/midiMappingSummary';
import type { MIDIParameterBinding } from '../../src/types/midi';

const clips: Record<string, MIDILabelClipInfo> = {
  'clip-a': { name: 'Stage Wide.MOV', effects: [{ id: 'fx1', name: 'Blur' }, { id: 'fx2', name: 'Glow' }] },
  'clip-b': { name: 'Renamed Clip' },
};
const resolveClip = (clipId: string) => clips[clipId];

function parameterEntry(binding: Partial<MIDIParameterBinding> & Pick<MIDIParameterBinding, 'clipId' | 'property' | 'label'>) {
  const full: MIDIParameterBinding = {
    id: `parameter:${binding.clipId}:${binding.property}`,
    message: { type: 'control-change', channel: 1, control: 16 },
    ...binding,
  };
  return collectMIDIMappingSummary({ playPause: null, stop: null }, [], {}, [], { [full.id]: full })[0];
}

describe('MIDI controller labels', () => {
  it('shortens by abbreviating known words first, then with an ellipsis', () => {
    expect(shortenMIDILabel('Opacity', 10)).toBe('Opacity');
    expect(shortenMIDILabel('Position X', 8)).toBe('Pos X');
    expect(shortenMIDILabel('Blur Amount', 9)).toBe('Blur Amt');
    expect(shortenMIDILabel('Extraordinarily long name', 8)).toBe('Extraor…');
    expect(shortenMIDILabel('  spaced   out  ', 20)).toBe('spaced out');
  });

  it('drops media extensions from clip names', () => {
    expect(stripMediaExtension('IMG_0042.MOV')).toBe('IMG_0042');
    expect(stripMediaExtension('take.final.wav')).toBe('take.final');
    expect(stripMediaExtension('Title v2')).toBe('Title v2');
    expect(stripMediaExtension('.mp4')).toBe('.mp4');
  });

  it('labels transform parameters with the live clip name and effect parameters with the effect', () => {
    const transform = describeMIDIMappingTarget(parameterEntry({ clipId: 'clip-a', property: 'opacity', label: 'Stage Wide.MOV / Opacity' }), resolveClip);
    expect(transform).toEqual({ title: 'Opacity', detail: 'Stage Wide', full: 'Stage Wide / Opacity' });

    const effect = describeMIDIMappingTarget(parameterEntry({ clipId: 'clip-a', property: 'effect.fx1.amount', label: 'Amount' }), resolveClip);
    expect(effect.title).toBe('Blur Amount');
    expect(effect.detail).toBe('Stage Wide');
    expect(effect.full).toBe('Stage Wide / Blur Amount');

    // The clip was renamed after learning: the label path still names the old clip.
    const renamed = describeMIDIMappingTarget(parameterEntry({ clipId: 'clip-b', property: 'position.x', label: 'Old Name / Position X' }), resolveClip);
    expect(renamed.title).toBe('Position X');
    expect(renamed.detail).toBe('Renamed Clip');

    // Clip not in the open composition: fall back to the label path.
    const missing = describeMIDIMappingTarget(parameterEntry({ clipId: 'gone', property: 'scale.all', label: 'Far Clip / Scale' }), resolveClip);
    expect(missing).toMatchObject({ title: 'Scale', detail: 'Far Clip' });

    const linked = describeMIDIMappingTarget(parameterEntry({ clipId: 'clip-b', property: 'scale.x', properties: ['scale.x', 'scale.y'], label: 'Renamed Clip / Scale' }), resolveClip);
    expect(linked.title).toBe('Scale ×2');
  });

  it('labels transport, marker and slot mappings', () => {
    const entries = collectMIDIMappingSummary(
      { playPause: { channel: 1, note: 1 }, stop: null },
      [{ id: 'm1', time: 65, label: 'Chorus', color: 'red', midiBindings: [{ channel: 1, note: 4, action: 'playFromMarker' }] }] as never,
      { 3: { channel: 1, note: 7 } },
      [{ slotIndex: 3, label: 'A4', compositionName: 'Intro Loop' }],
    );
    const labels = entries.map((entry) => describeMIDIMappingTarget(entry, resolveClip));
    expect(labels).toContainEqual({ title: 'Play/Pause', detail: 'Transport', full: 'Transport / Play / Pause' });
    expect(labels).toContainEqual(expect.objectContaining({ title: 'Play from', detail: 'Chorus' }));
    expect(labels).toContainEqual(expect.objectContaining({ title: 'Slot A4', detail: 'Intro Loop' }));
  });

  it('summarises several targets on one control as the first plus a count', () => {
    expect(summarizeMIDIControlTargets([])).toBeNull();
    const one = { title: 'Opacity', detail: 'A', full: 'A / Opacity' };
    expect(summarizeMIDIControlTargets([one])).toBe(one);
    expect(summarizeMIDIControlTargets([one, { title: 'Blur', detail: 'B', full: 'B / Blur' }, one])).toEqual({
      title: 'Opacity +2',
      detail: 'A',
      full: 'A / Opacity\nB / Blur\nA / Opacity',
    });
  });
});
