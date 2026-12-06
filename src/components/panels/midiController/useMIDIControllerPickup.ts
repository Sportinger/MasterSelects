// Soft takeover in the controller picture (docs/Features/MIDI-Controller-Panel.md, "Pickup:
// where to move a knob"): per control the pickup views of its bindings (midiPickupView.ts) and
// the tooltip line that says where to move it. Each control subscribes on its own.

import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type { MIDIParameterBinding } from '../../../types/midi';
import type { MIDIControllerControlKind } from '../../../services/midi/controller/midiControllerProfiles';
import { createMIDIPickupWatch, type MIDIPickupView } from '../../../services/midi/midiPickupView';
import { isMIDIPickupPending, subscribeMIDIPickup } from '../../../services/midi/midiSlotScope';

const NO_BINDINGS: readonly MIDIParameterBinding[] = [];

/** Pickup views of one control's bindings; re-renders only when one of them changes. */
export function useMIDIPickupViews(bindings: readonly MIDIParameterBinding[] = NO_BINDINGS): readonly MIDIPickupView[] {
  const watch = useMemo(() => createMIDIPickupWatch(bindings), [bindings]);
  return useSyncExternalStore(watch.subscribe, watch.getSnapshot, watch.getSnapshot);
}

/** Whether one of the bindings still waits for its knob (the label is dimmed meanwhile). */
export function useMIDIPickupPending(bindings: readonly MIDIParameterBinding[] = NO_BINDINGS): boolean {
  const subscribe = useCallback(
    (listener: () => void) => (bindings.length > 0 ? subscribeMIDIPickup(listener) : () => {}),
    [bindings],
  );
  const getSnapshot = () => bindings.some(isMIDIPickupPending);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

const percent = (value: number) => `${Math.round(value * 100)} %`;

/**
 * Tooltip lines for the pending pickups of a control: which way to move it and to where, or only
 * the target while its position is unknown. Empty when everything is picked up.
 */
export function describeMIDIPickupHint(
  kind: MIDIControllerControlKind,
  views: readonly MIDIPickupView[],
  bindings: readonly Pick<MIDIParameterBinding, 'id' | 'label'>[],
  /** Physical position 0..127, null while unknown. */
  position: number | null,
): string {
  const pending = views.filter((view) => !view.pickedUp);
  return pending.map((view) => {
    const prefix = pending.length > 1 ? `${bindings.find((binding) => binding.id === view.bindingId)?.label ?? 'Parameter'}: ` : '';
    if (view.target === null) return `${prefix}Pickup: move the control until it catches the value.`;
    const range = view.outOfRange ? ' The value lies outside Min to Max: it is caught at the end of the travel.' : '';
    if (position === null) return `${prefix}Pickup: target ${percent(view.target)}. Move to catch.${range}`;
    const now = position / 127;
    const offset = view.target - now;
    if (Math.abs(offset) < 0.02) return `${prefix}Pickup: nudge it to take over (at ${percent(view.target)}).${range}`;
    const way = kind === 'fader' ? (offset > 0 ? 'Move up' : 'Move down') : (offset > 0 ? 'Turn right' : 'Turn left');
    return `${prefix}Pickup: ${way} to ${percent(view.target)} to take over (now ${percent(now)}).${range}`;
  }).join('\n');
}
