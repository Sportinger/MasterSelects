// Sensitivity slider of one parameter MIDI binding (MIDI Mapping cards, MIDI Controller popover,
// MIDI right-click menu). Dragging acts on the incoming signal at once; the binding is saved when
// the drag ends. Double-click sets 1x.

import { useEffect, useRef, useState } from 'react';
import { updateParameterMIDIBinding } from '../../../services/midi/midiBindingMutations';
import {
  clampMIDISensitivity,
  formatMIDISensitivity,
  hasMIDISensitivity,
  midiSensitivityFromSlider,
  midiSensitivityToSlider,
  setMIDISensitivityDraft,
} from '../../../services/midi/midiSensitivity';
import type { MIDIParameterBinding } from '../../../types/midi';
import './MIDISensitivitySlider.css';
import { t } from '../../../i18n';

function saveSensitivity(bindingId: string, sensitivity: number): void {
  updateParameterMIDIBinding(bindingId, { sensitivity: sensitivity === 1 ? undefined : sensitivity });
  setMIDISensitivityDraft(bindingId, null);
}

export function MIDISensitivitySlider({ binding }: { binding: MIDIParameterBinding }) {
  const [draft, setDraft] = useState<number | null>(null);
  const unsaved = useRef<{ bindingId: string; sensitivity: number } | null>(null);

  const commit = () => {
    const pending = unsaved.current;
    unsaved.current = null;
    if (pending) saveSensitivity(pending.bindingId, pending.sensitivity);
    setDraft(null);
  };

  // A menu that closes during a drag keeps the value that was set.
  useEffect(() => () => {
    const pending = unsaved.current;
    unsaved.current = null;
    if (pending) saveSensitivity(pending.bindingId, pending.sensitivity);
  }, []);

  if (!hasMIDISensitivity(binding)) return null;
  const sensitivity = draft ?? clampMIDISensitivity(binding.sensitivity);

  return (
    <label
      className="midi-sensitivity"
      title={t('How strongly the signal moves the parameter between Min and Max. Double-click: 1×')}
    >
      <span>{t('Sensitivity')}</span>
      <input
        type="range"
        aria-label={t('Sensitivity')}
        aria-valuetext={formatMIDISensitivity(sensitivity)}
        min={-1}
        max={1}
        step={0.01}
        value={midiSensitivityToSlider(sensitivity)}
        onChange={(event) => {
          const next = midiSensitivityFromSlider(Number(event.target.value));
          unsaved.current = { bindingId: binding.id, sensitivity: next };
          setMIDISensitivityDraft(binding.id, next);
          setDraft(next);
        }}
        onPointerUp={commit}
        onPointerCancel={commit}
        onKeyUp={commit}
        onBlur={commit}
        onDoubleClick={() => {
          unsaved.current = null;
          saveSensitivity(binding.id, 1);
          setDraft(null);
        }}
      />
      <output>{formatMIDISensitivity(sensitivity)}</output>
    </label>
  );
}
