// Raw view of incoming MIDI for displays (the MIDI Controller panel): the last value per message
// and a listener per message. The dispatcher records every message here before it maps it, so a
// knob shows its movement whether or not anything is bound to it. Runtime only, nothing is saved.

import type { MIDIParameterMessageBinding } from '../../types/midi';

export interface MIDIInputMonitorEvent {
  /** `cc:<channel>:<control>` or `note:<channel>:<note>`. */
  key: string;
  message: MIDIParameterMessageBinding;
  kind: 'control-change' | 'note-on' | 'note-off';
  /** CC value or note velocity (0 for Note Off). */
  value: number;
  /** Web MIDI input id; absent for internal sources (Live Notes, simulated messages). */
  sourceId?: string;
  at: number;
}

export interface MIDIInputMonitorValue {
  value: number;
  /** Notes: key held down. */
  pressed: boolean;
  sourceId?: string;
  at: number;
}

/**
 * Source id of messages the editor sends itself (MIDI Controller panel "Assign"): listeners see
 * them (the control flashes), but they do not change the remembered value of the control.
 */
export const MIDI_SYNTHETIC_SOURCE_ID = 'masterselects:synthetic';

interface MIDIInputMonitorRuntime {
  values: Map<string, MIDIInputMonitorValue>;
  listeners: Set<(event: MIDIInputMonitorEvent) => void>;
}

// One runtime across module reloads (Vite HMR), like the live value overlay.
const RUNTIME_KEY = Symbol.for('masterselects.midiInputMonitor');
const globalRecord = globalThis as typeof globalThis & { [RUNTIME_KEY]?: MIDIInputMonitorRuntime };
const runtime: MIDIInputMonitorRuntime = globalRecord[RUNTIME_KEY] ??= {
  values: new Map(),
  listeners: new Set(),
};

/** Parse a raw message into a monitor event; null for anything but notes and CCs. */
export function parseMIDIInputMonitorEvent(
  data: ArrayLike<number>,
  sourceId?: string,
  at = Date.now(),
): MIDIInputMonitorEvent | null {
  const status = data[0] ?? 0;
  const data1 = data[1] ?? 0;
  const data2 = data[2] ?? 0;
  const type = status & 0xf0;
  const channel = (status & 0x0f) + 1;
  if (type === 0xb0) {
    return {
      key: `cc:${channel}:${data1}`,
      message: { type: 'control-change', channel, control: data1 },
      kind: 'control-change',
      value: data2,
      sourceId,
      at,
    };
  }
  if (type === 0x90 || type === 0x80) {
    const isOn = type === 0x90 && data2 > 0;
    return {
      key: `note:${channel}:${data1}`,
      message: { type: 'note', channel, note: data1 },
      kind: isOn ? 'note-on' : 'note-off',
      value: isOn ? data2 : 0,
      sourceId,
      at,
    };
  }
  return null;
}

/** Record one raw message (called by the MIDI input dispatcher). Never throws into the sender. */
export function recordMIDIInputMessage(data: ArrayLike<number>, sourceId?: string): void {
  const event = parseMIDIInputMonitorEvent(data, sourceId);
  if (!event) return;
  if (sourceId !== MIDI_SYNTHETIC_SOURCE_ID) {
    runtime.values.set(event.key, {
      value: event.value,
      pressed: event.kind === 'note-on',
      sourceId,
      at: event.at,
    });
  }
  for (const listener of runtime.listeners) {
    try {
      listener(event);
    } catch {
      // A display listener must never break MIDI handling.
    }
  }
}

export function getMIDIInputMonitorValue(key: string): MIDIInputMonitorValue | undefined {
  return runtime.values.get(key);
}

export function subscribeMIDIInputMonitor(listener: (event: MIDIInputMonitorEvent) => void): () => void {
  runtime.listeners.add(listener);
  return () => {
    runtime.listeners.delete(listener);
  };
}

export function clearMIDIInputMonitor(): void {
  runtime.values.clear();
}
