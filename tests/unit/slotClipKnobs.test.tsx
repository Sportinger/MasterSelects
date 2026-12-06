import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createJSONStorage } from 'zustand/middleware';
import { SlotClipKnobs } from '../../src/components/panels/properties/SlotClipKnobs';
import { selectSlotKnobs } from '../../src/services/midi/midiSlotScope';
import { useMIDIStore } from '../../src/stores/midiStore';
import { useMediaStore } from '../../src/stores/mediaStore';
import type { Composition } from '../../src/stores/mediaStore/types';
import type { MIDIParameterBinding } from '../../src/types/midi';

function knob(clipId: string, property: string, control: number, extra: Partial<MIDIParameterBinding> = {}): MIDIParameterBinding {
  return {
    id: `parameter:${clipId}:${property}`,
    clipId,
    property,
    label: `${property} - ${clipId}`,
    min: 0,
    max: 1,
    message: { type: 'control-change', channel: 1, control },
    ...extra,
  };
}

const composition = {
  id: 'comp-a',
  name: 'Noise A',
  timelineData: { clips: [{ id: 'solid-a' }, { id: 'solid-a2' }] },
} as unknown as Composition;

describe('Slot Clip knobs', () => {
  beforeEach(() => {
    useMIDIStore.persist.setOptions({
      storage: createJSONStorage(() => ({ getItem: () => null, setItem: () => {}, removeItem: () => {} })),
    });
    const bindings = [
      knob('solid-a', 'opacity', 21, { slotScope: 'comp-a', pickup: true }),
      knob('solid-a2', 'effect.fx.rfNoise', 22),
      knob('solid-b', 'opacity', 21, { slotScope: 'comp-b' }),
      knob('solid-x', 'opacity', 30),
    ];
    useMIDIStore.setState({ parameterBindings: Object.fromEntries(bindings.map((binding) => [binding.id, binding])) });
    const state = { focusedSlotCompositionId: 'comp-a' };
    vi.mocked(useMediaStore).mockImplementation(((selector: (value: typeof state) => unknown) => selector(state)) as never);
  });

  it('lists the knobs of the slot: scoped to it, or unscoped on its clips', () => {
    const knobs = selectSlotKnobs(useMIDIStore.getState().parameterBindings, 'comp-a', new Set(['solid-a', 'solid-a2']));
    expect(knobs.map((binding) => binding.id)).toEqual(['parameter:solid-a:opacity', 'parameter:solid-a2:effect.fx.rfNoise']);
  });

  it('shows controller, parameter and range, and switches scope and pickup', () => {
    render(<SlotClipKnobs composition={composition} />);
    expect(screen.getByText('Focused slot: its knobs are active.')).toBeTruthy();
    expect(screen.getByText('Ch 1 / CC 21')).toBeTruthy();
    expect(screen.getByText('opacity - solid-a')).toBeTruthy();
    expect(screen.getAllByText('0 to 1')).toHaveLength(2);

    const [scopedButton, unscopedButton] = screen.getAllByRole('button', { name: /slot is focused|every slot/u });
    expect(scopedButton.getAttribute('aria-pressed')).toBe('true');
    expect(unscopedButton.getAttribute('aria-pressed')).toBe('false');

    // Scoping re-keys the binding: a slot knob's id carries its slot.
    fireEvent.click(unscopedButton);
    expect(useMIDIStore.getState().parameterBindings['parameter:solid-a2:effect.fx.rfNoise']).toBeUndefined();
    expect(useMIDIStore.getState().parameterBindings['parameter:comp-a/solid-a2:effect.fx.rfNoise']).toMatchObject({
      id: 'parameter:comp-a/solid-a2:effect.fx.rfNoise',
      slotScope: 'comp-a',
    });

    const [pickupButton] = screen.getAllByRole('button', { name: 'Pickup (soft takeover)' });
    fireEvent.click(pickupButton);
    expect(useMIDIStore.getState().parameterBindings['parameter:solid-a:opacity']?.pickup).toBeUndefined();
  });
});
