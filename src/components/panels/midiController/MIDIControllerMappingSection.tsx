// The Controller section at the top of the MIDI Mapping panel: the controller picture with
// every assignment, collapsible (remembered). Clicking a control scrolls to its mapping cards;
// hovering a card lights up its control.

import { lazy, Suspense } from 'react';
import { useMIDIControllerStore } from '../../../stores/midiControllerStore';
import { useMIDIStore } from '../../../stores/midiStore';
import './MIDIControllerPanel.css';

const MIDIControllerView = lazy(() => import('./MIDIControllerPanel').then((module) => ({ default: module.MIDIControllerView })));

export function MIDIControllerMappingSection() {
  const open = useMIDIControllerStore((state) => state.mappingSectionOpen);
  const setOpen = useMIDIControllerStore((state) => state.setMappingSectionOpen);
  const deviceName = useMIDIControllerStore((state) => state.selectedDeviceName ?? state.lastDeviceName);
  const isEnabled = useMIDIStore((state) => state.isEnabled);
  return (
    <section className={`midi-controller-section${open ? ' is-open' : ''}`}>
      <button
        type="button"
        className="midi-controller-section-header"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="midi-controller-section-chevron" aria-hidden="true">▸</span>
        Controller
        <span className="midi-controller-section-status">
          {!isEnabled ? 'MIDI off' : deviceName ?? 'no device'}
        </span>
      </button>
      {open && (
        <Suspense fallback={null}>
          <MIDIControllerView mode="section" />
        </Suspense>
      )}
    </section>
  );
}
