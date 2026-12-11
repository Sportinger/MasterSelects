// Opacity fader of one Slot Grid layer (A-D) or of all live layers (master).
// Right-click: Learn MIDI / Clear MIDI Binding (midiSlotLayerTargets).

import { useMemo } from 'react';
import { useMediaStore } from '../../../stores/mediaStore';
import { useMIDIStore } from '../../../stores/midiStore';
import { createMIDIParameterBindingId } from '../../../types/midi';
import {
  createSlotLayerOpacityTarget,
  type SlotLayerMIDITarget,
} from '../../../services/midi/midiSlotLayerTargets';
import { MIDIParameterLabel } from '../../panels/properties/MIDIParameterLabel';
import { t } from '../../../i18n';

interface SlotGridLayerFaderProps {
  layer: SlotLayerMIDITarget;
}

export function SlotGridLayerFader({ layer }: SlotGridLayerFaderProps) {
  const isMaster = layer === 'master';
  const opacity = useMediaStore((state) =>
    isMaster ? state.masterLayerOpacity ?? 1 : state.layerOpacities[layer] ?? 1);
  const setLayerOpacity = useMediaStore((state) => state.setLayerOpacity);
  const setMasterLayerOpacity = useMediaStore((state) => state.setMasterLayerOpacity);
  // The learn target carries the current value; it is rebuilt when the value changes.
  const target = useMemo(() => createSlotLayerOpacityTarget(layer), [layer, opacity]); // eslint-disable-line react-hooks/exhaustive-deps
  const bindingId = createMIDIParameterBindingId(target);
  const isBound = useMIDIStore((state) => Boolean(state.parameterBindings[bindingId]));
  const isLearning = useMIDIStore((state) =>
    state.learnTarget?.kind === 'parameter' && createMIDIParameterBindingId(state.learnTarget) === bindingId);
  const label = isMaster
    ? t('Master opacity (all layers)')
    : t('Layer {letter} opacity', { letter: String.fromCharCode(65 + layer) });
  const percent = Math.round(opacity * 100);

  return (
    <MIDIParameterLabel
      as="div"
      target={target}
      className={[
        isMaster ? 'slot-grid-master-fader' : 'slot-grid-row-label',
        isBound ? 'midi-bound' : '',
        isLearning ? 'midi-learning' : '',
      ].filter(Boolean).join(' ')}
      title={isBound
        ? t('{label}: {percent}% (MIDI) - right-click for MIDI', { label, percent })
        : t('{label}: {percent}% - right-click for MIDI', { label, percent })}
    >
      <span className={isMaster ? 'slot-grid-master-letter' : 'slot-grid-row-letter'}>
        {isMaster ? 'M' : String.fromCharCode(65 + layer)}
      </span>
      <input
        type="range"
        className={isMaster ? 'slot-grid-master-slider' : 'slot-grid-opacity-slider'}
        aria-label={label}
        min={0}
        max={1}
        step={0.01}
        value={opacity}
        onChange={(event) => {
          const value = parseFloat(event.target.value);
          if (isMaster) setMasterLayerOpacity(value);
          else setLayerOpacity(layer, value);
        }}
        onPointerUp={(event) => event.currentTarget.blur()}
      />
    </MIDIParameterLabel>
  );
}
