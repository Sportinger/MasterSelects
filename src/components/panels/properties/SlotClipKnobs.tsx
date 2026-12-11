// "Knobs" section of the Slot Clip tab: the MIDI knob setup of one slot
// (docs/Features/Slot-Grid.md, "Knobs Per Slot"). Lists the bindings scoped to the
// slot and the unscoped ones on its clips; each row switches its scope and pickup.

import { useMemo } from 'react';
import { useMIDIStore } from '../../../stores/midiStore';
import { useMediaStore } from '../../../stores/mediaStore';
import type { Composition } from '../../../stores/mediaStore/types';
import { formatMIDIParameterMessageBinding, type MIDIParameterBinding } from '../../../types/midi';
import { updateParameterMIDIBinding } from '../../../services/midi/midiBindingMutations';
import { selectSlotKnobs } from '../../../services/midi/midiSlotScope';
import {
  ResolveInspectorIconButton,
  ResolveInspectorRow,
  ResolveInspectorSection,
} from './resolveInspector/ResolveInspectorPrimitives';
import { t } from '../../../i18n';

function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/u, '');
}

function formatRange(binding: MIDIParameterBinding): string {
  if (typeof binding.min !== 'number' || typeof binding.max !== 'number') return '';
  const [from, to] = binding.invert ? [binding.max, binding.min] : [binding.min, binding.max];
  return t('{from} to {to}', { from: formatNumber(from), to: formatNumber(to) });
}

export function SlotClipKnobs({ composition }: { composition: Composition }) {
  const parameterBindings = useMIDIStore((state) => state.parameterBindings);
  const isFocused = useMediaStore((state) => state.focusedSlotCompositionId === composition.id);
  const clipIds = useMemo(
    () => new Set((composition.timelineData?.clips ?? []).map((clip) => clip.id)),
    [composition.timelineData],
  );
  const knobs = useMemo(
    () => selectSlotKnobs(parameterBindings, composition.id, clipIds),
    [clipIds, composition.id, parameterBindings],
  );

  return (
    <ResolveInspectorSection title={t('Knobs')}>
      <div className="slot-clip-hint">
        {isFocused
          ? t('Focused slot: its knobs are active.')
          : t('Its knobs fire while this slot is the focused slot (the last one triggered).')}
      </div>
      {knobs.length === 0 && (
        <div className="slot-clip-hint">
          {t('Trigger this slot, then right-click a parameter name and choose Learn MIDI.')}
        </div>
      )}
      {knobs.map((binding) => {
        const scoped = binding.slotScope === composition.id;
        const isCC = binding.message.type === 'control-change';
        const range = formatRange(binding);
        return (
          <ResolveInspectorRow
            key={binding.id}
            label={formatMIDIParameterMessageBinding(binding.message)}
            title={range ? t('{name} ({range})', { name: binding.label, range }) : binding.label}
            actions={(
              <>
                <ResolveInspectorIconButton
                  active={scoped}
                  ariaLabel={scoped ? t('Only while this slot is focused') : t('In every slot')}
                  title={scoped
                    ? t('Fires only while this slot is focused. Click: in every slot')
                    : t('Fires in every slot. Click: only while this slot is focused')}
                  onClick={() => updateParameterMIDIBinding(binding.id, { slotScope: scoped ? undefined : composition.id })}
                >
                  S
                </ResolveInspectorIconButton>
                <ResolveInspectorIconButton
                  active={Boolean(binding.pickup) && isCC}
                  disabled={!isCC}
                  ariaLabel={t('Pickup (soft takeover)')}
                  title={isCC
                    ? t('Pickup: after a slot change the knob takes over once it reaches the current value')
                    : t('Pickup applies to CC knobs')}
                  onClick={() => updateParameterMIDIBinding(binding.id, { pickup: binding.pickup ? undefined : true })}
                >
                  P
                </ResolveInspectorIconButton>
              </>
            )}
          >
            <span className="slot-clip-knob-target">
              {binding.label}
              {range && <span className="slot-clip-knob-range">{range}</span>}
            </span>
          </ResolveInspectorRow>
        );
      })}
    </ResolveInspectorSection>
  );
}
