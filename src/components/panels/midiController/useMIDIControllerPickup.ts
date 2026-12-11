// Soft takeover in the controller picture (docs/Features/MIDI-Controller-Panel.md, "Pickup:
// where to move a knob"): per control the pickup views of its bindings (midiPickupView.ts) and
// the tooltip line that says where to move it. Each control subscribes on its own.

import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type { MIDIParameterBinding } from '../../../types/midi';
import type { MIDIControllerControlKind } from '../../../services/midi/controller/midiControllerProfiles';
import { createMIDIPickupWatch, type MIDIPickupView } from '../../../services/midi/midiPickupView';
import { isMIDIPickupPending, subscribeMIDIPickup } from '../../../services/midi/midiSlotScope';
import { t } from '../../../i18n';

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
    const prefix = pending.length > 1 ? `${bindings.find((binding) => binding.id === view.bindingId)?.label ?? t('Parameter')}: ` : '';
    if (view.target === null) return `${prefix}${t('Pickup: move the control until it catches the value.')}`;
    const range = view.outOfRange ? ` ${t('The value lies outside Min to Max: it is caught at the end of the travel.')}` : '';
    const target = percent(view.target);
    if (position === null) return `${prefix}${t('Pickup: target {target}. Move to catch.', { target })}${range}`;
    const now = position / 127;
    const offset = view.target - now;
    if (Math.abs(offset) < 0.02) return `${prefix}${t('Pickup: nudge it to take over (at {target}).', { target })}${range}`;
    const params = { target, now: percent(now) };
    const hint = kind === 'fader'
      ? (offset > 0
        ? t('Pickup: Move up to {target} to take over (now {now}).', params)
        : t('Pickup: Move down to {target} to take over (now {now}).', params))
      : (offset > 0
        ? t('Pickup: Turn right to {target} to take over (now {now}).', params)
        : t('Pickup: Turn left to {target} to take over (now {now}).', params));
    return `${prefix}${hint}${range}`;
  }).join('\n');
}
