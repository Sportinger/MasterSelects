// "Assign to <control>" in a parameter's MIDI context menu: binds the parameter to the control
// selected in the MIDI Controller panel, without touching the hardware.

import { useMIDIControllerStore } from '../../../stores/midiControllerStore';
import type { MIDIParameterTarget } from '../../../types/midi';
import { assignParameterToSelectedMIDIControl } from '../../../services/midi/controller/midiControllerAssign';
import { formatMIDIControlMessage } from '../../../services/midi/controller/midiControllerProfiles';
import { t } from '../../../i18n';

export function AssignToSelectedControlMenuItem({ target, onDone }: { target: MIDIParameterTarget; onDone: () => void }) {
  const selected = useMIDIControllerStore((state) => state.selectedControl);
  if (!selected?.message) return null;
  return (
    <div
      className="context-menu-item"
      onClick={() => {
        assignParameterToSelectedMIDIControl(target);
        onDone();
      }}
    >
      {t('Assign to {control} ({message})', {
        control: selected.controlName, message: formatMIDIControlMessage(selected.message),
      })}
    </div>
  );
}
