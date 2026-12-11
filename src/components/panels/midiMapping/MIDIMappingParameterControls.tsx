// Min/max/invert/damp, sensitivity and, on buttons, the press mode (Toggle/Momentary/Set): the control row of
// parameter MIDI mapping cards and of the MIDI Controller popover.

import type { SyntheticEvent } from 'react';
import { resolveMIDIButtonPressMode, type MIDIParameterBinding } from '../../../types/midi';
import { MIDI_BUTTON_PRESS_MODES } from '../../../services/midi/midiButtonPress';
import { MIDISensitivitySlider } from './MIDISensitivitySlider';
import type { ParameterRangeDraftControls } from './useParameterRangeDrafts';
import { t } from '../../../i18n';

const stopEventPropagation = (event: SyntheticEvent) => {
  event.stopPropagation();
};

interface MIDIMappingParameterControlsProps {
  binding: MIDIParameterBinding;
  controls: ParameterRangeDraftControls;
}

export function MIDIMappingParameterControls({ binding, controls }: MIDIMappingParameterControlsProps) {
  const rangeDraft = controls.getParameterRangeDraft(binding);
  const pressMode = resolveMIDIButtonPressMode(binding);

  return (
    <div
      className="midi-mapping-parameter-controls"
      onClick={stopEventPropagation}
      onKeyDown={stopEventPropagation}
    >
      <label className="midi-mapping-field midi-mapping-range-field">
        <span>{t('Min')}</span>
        <input
          type="number"
          value={rangeDraft.min}
          onChange={(event) => controls.updateParameterRangeDraft(binding, 'min', event.target.value)}
          onBlur={() => controls.commitParameterRangeDraft(binding)}
          onKeyDown={(event) => controls.handleParameterRangeKeyDown(event, binding)}
        />
      </label>
      <label className="midi-mapping-field midi-mapping-range-field">
        <span>{t('Max')}</span>
        <input
          type="number"
          value={rangeDraft.max}
          onChange={(event) => controls.updateParameterRangeDraft(binding, 'max', event.target.value)}
          onBlur={() => controls.commitParameterRangeDraft(binding)}
          onKeyDown={(event) => controls.handleParameterRangeKeyDown(event, binding)}
        />
      </label>
      <button
        className={`settings-button midi-mapping-invert-button${binding.invert ? ' is-active' : ''}`}
        onClick={() => controls.toggleParameterInvert(binding)}
        title={t('Invert MIDI value')}
        type="button"
      >
        {t('Invert')}
      </button>
      <label
        className="midi-mapping-checkbox"
        title={t('Smooth MIDI parameter changes')}
      >
        <input
          type="checkbox"
          checked={!!binding.damping}
          onChange={() => controls.toggleParameterDamping(binding)}
        />
        <span>{t('Damp')}</span>
      </label>
      <MIDISensitivitySlider binding={binding} />
      {pressMode && (
        <div className="midi-mapping-press" role="radiogroup" aria-label={t('Button press')}>
          {MIDI_BUTTON_PRESS_MODES.map((option) => (
            <button
              key={option.mode}
              type="button"
              role="radio"
              aria-checked={pressMode === option.mode}
              className={pressMode === option.mode ? 'is-active' : undefined}
              title={option.title}
              onClick={() => controls.setParameterPressMode(binding, option.mode)}
            >
              {option.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
