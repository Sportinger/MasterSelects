// Button LEDs on the controller: a button with an assignment is lit (Note On, velocity 127, on the
// button's own note), an empty one is dark. Only notes whose state changed are sent again.

import { Logger } from '../../logger';
import type { MIDIParameterMessageBinding } from '../../../types/midi';
import { getMIDIMessageKey } from './midiControllerProfiles';

const log = Logger.create('MIDIControllerLeds');

let accessPromise: Promise<MIDIAccess | null> | null = null;
let currentOutputId: string | null = null;
const sentStates = new Map<string, boolean>();

function getMIDIAccess(): Promise<MIDIAccess | null> {
  if (!accessPromise) {
    accessPromise = typeof navigator !== 'undefined' && navigator.requestMIDIAccess
      ? navigator.requestMIDIAccess().catch((error: unknown) => {
        log.warn('No MIDI output access for button LEDs', { error: String(error) });
        accessPromise = null;
        return null;
      })
      : Promise.resolve(null);
  }
  return accessPromise;
}

/** The output port of the same device: the same name as the input, else the first one with the name in it. */
function findOutput(access: MIDIAccess, deviceName: string): MIDIOutput | null {
  let fallback: MIDIOutput | null = null;
  for (const output of access.outputs.values()) {
    const name = output.name ?? '';
    if (name === deviceName) return output;
    if (!fallback && (name.includes(deviceName) || deviceName.includes(name))) fallback = output;
  }
  return fallback;
}

export interface MIDIControllerLedState {
  message: MIDIParameterMessageBinding;
  on: boolean;
}

/** Send the LED states to the device's output (note messages only). Resolves to whether an output was found. */
export async function syncMIDIControllerLeds(deviceName: string, states: readonly MIDIControllerLedState[]): Promise<boolean> {
  const access = await getMIDIAccess();
  const output = access ? findOutput(access, deviceName) : null;
  if (!output) return false;
  if (output.id !== currentOutputId) {
    currentOutputId = output.id;
    sentStates.clear();
  }
  try {
    for (const { message, on } of states) {
      if (message.type !== 'note') continue;
      const key = getMIDIMessageKey(message);
      if (sentStates.get(key) === on) continue;
      output.send([0x90 | ((message.channel - 1) & 0x0f), message.note, on ? 127 : 0]);
      sentStates.set(key, on);
    }
  } catch (error) {
    log.warn('Could not send button LEDs', { error: String(error) });
    sentStates.clear();
  }
  return true;
}

/** Forget what was sent (the device was replugged or LEDs were switched off and on). */
export function resetMIDIControllerLedCache(): void {
  sentStates.clear();
  currentOutputId = null;
}
