import { useEffect } from 'react';
import { useMIDIStore } from '../stores/midiStore';
import type { MIDIDeviceInfo } from '../types/midi';
import { dispatchMIDIInputMessage } from '../services/midi/midiInputDispatcher';
import { t } from '../i18n';

// Linux (ALSA) always exposes a "Midi Through" loopback port. It is not a
// controller, so listing it made "1 device" appear with nothing plugged in.
const SYSTEM_LOOPBACK_PORT = /^midi through\b/i;

function buildDeviceList(access: MIDIAccess): MIDIDeviceInfo[] {
  const devices: MIDIDeviceInfo[] = [];

  access.inputs.forEach((input) => {
    if (input.state === 'disconnected' || SYSTEM_LOOPBACK_PORT.test(input.name ?? '')) {
      return;
    }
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

  // Controller button lights follow the editor state while MIDI is on (MIDI Controller panel docs).
  useEffect(() => {
    if (!isEnabled) return undefined;
    let stop: (() => void) | null = null;
    let cancelled = false;
    void import('../services/midi/controller/midiControllerLedSync').then((module) => {
      if (!cancelled) stop = module.startMIDIControllerLedSync();
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [isEnabled]);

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
      access.inputs.forEach((input) => {
        input.onmidimessage = (event: MIDIMessageEvent) => {
          if (event.data) dispatchMIDIInputMessage(event.data, input.id);
        };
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
          error instanceof Error ? error.message : t('Failed to access MIDI devices.')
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
