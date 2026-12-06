// The Controller section of the MIDI Mapping panel: the controller picture with every assignment,
// foldable (remembered). Clicking a control scrolls to its mapping cards; hovering a card lights up
// its control. In a wide tab the panel puts it left of the cards (MIDIMappingPanel.css).

import { lazy, Suspense } from 'react';
import { useMIDIControllerStore } from '../../../stores/midiControllerStore';
import { MIDIControllerFoldHeader } from './MIDIControllerFoldHeader';
import './MIDIControllerPanel.css';

const MIDIControllerView = lazy(() => import('./MIDIControllerPanel').then((module) => ({ default: module.MIDIControllerView })));

export function MIDIControllerMappingSection() {
  const open = useMIDIControllerStore((state) => state.mappingSectionOpen);
  const setOpen = useMIDIControllerStore((state) => state.setMappingSectionOpen);
  return (
    <section className={`midi-controller-section${open ? ' is-open' : ''}`}>
      <MIDIControllerFoldHeader open={open} onToggle={() => setOpen(!open)} />
      {open && (
        <Suspense fallback={null}>
          <MIDIControllerView mode="section" />
        </Suspense>
      )}
    </section>
  );
}
