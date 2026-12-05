import { useEffect } from 'react';
import { useMIDIStore } from '../stores/midiStore';
import type { MIDIDeviceInfo } from '../types/midi';
import { dispatchMIDIInputMessage } from '../services/midi/midiInputDispatcher';

function buildDeviceList(access: MIDIAccess): MIDIDeviceInfo[] {
  const devices: MIDIDeviceInfo[] = [];

  access.inputs.forEach((input) => {
    devices.push({
      id: input.id,
      name: input.name || 'Unknown',
      manufacturer: input.manufacturer || 'Unknown',
    });
  });

  return devices;
}

export function useMIDIRuntime() {
  const isEnabled = useMIDIStore((state) => state.isEnabled);

  useEffect(() => {
    if (!navigator.requestMIDIAccess) {
      useMIDIStore.getState().setSupported(false);
      return;
    }

    useMIDIStore.getState().setSupported(true);

    if (!isEnabled) {
      useMIDIStore.getState().resetRuntimeState();
      return;
    }

    let cancelled = false;
    let midiAccess: MIDIAccess | null = null;

    const attachInputListeners = (access: MIDIAccess) => {
      const handleMessage = (event: MIDIMessageEvent) => {
        if (event.data) dispatchMIDIInputMessage(event.data);
      };

      access.inputs.forEach((input) => {
        input.onmidimessage = handleMessage;
      });
    };

    const refreshDevices = (access: MIDIAccess) => {
      useMIDIStore.getState().setDevices(buildDeviceList(access));
      attachInputListeners(access);
    };

    useMIDIStore.getState().setConnectionStatus('requesting');

    navigator.requestMIDIAccess().then(
      (access) => {
        if (cancelled) {
          access.inputs.forEach((input) => {
            input.onmidimessage = null;
          });
          return;
        }

        midiAccess = access;
        useMIDIStore.getState().setConnectionStatus('connected');
        refreshDevices(access);

        access.onstatechange = () => {
          if (!cancelled) {
            refreshDevices(access);
          }
        };
      },
      (error) => {
        if (cancelled) {
          return;
        }

        useMIDIStore.getState().setConnectionStatus(
          'error',
          error instanceof Error ? error.message : 'Failed to access MIDI devices.'
        );
      }
    );

    return () => {
      cancelled = true;

      if (midiAccess) {
        midiAccess.onstatechange = null;
        midiAccess.inputs.forEach((input) => {
          input.onmidimessage = null;
        });
      }

      useMIDIStore.getState().setDevices([]);
    };
  }, [isEnabled]);
}
