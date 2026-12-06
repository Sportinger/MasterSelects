// Button LEDs as state: while MIDI is on, the controller's button lights show whether the
// function on each button is on (lit) or off (dark); buttons without an assignment stay dark.
//
// - Parameter on a button: lit while the parameter sits in the upper half of its MIDI range
//   (after a press it is at the top; with Gate it falls back on release). Invert counts.
// - Play/Pause: lit while playing. Slot: lit while that slot plays on a layer. Stop and marker
//   jumps have no state and stay dark.
// The device forgets its lights (power-up, SEND ALL), and some firmware lights a button on its own
// when pressed, so every light is sent again on connect, after SEND ALL and after a press of that
// button. The MIDI Controller picture reads the same states (getMIDIControllerLedStates).

import { useMIDIStore } from '../../../stores/midiStore';
import { useMIDIControllerStore } from '../../../stores/midiControllerStore';
import { useTimelineStore } from '../../../stores/timeline';
import { useMediaStore } from '../../../stores/mediaStore';
import type { MIDIParameterBinding } from '../../../types/midi';
import { collectMIDIMappingSummary, type MIDIMappingSummaryEntry } from '../midiMappingSummary';
import { subscribeMIDILiveValues } from '../midiLiveValues';
import { resolveMIDIParameterCurrentValue } from '../midiParameterValueResolvers';
import { resolveParameterRange } from '../midiParameterUtils';
import { isMIDIParameterBindingInScope } from '../midiSlotScope';
import { MIDI_SYNTHETIC_SOURCE_ID, subscribeMIDIInputMonitor, type MIDIInputMonitorEvent } from '../midiInputMonitor';
import { getMIDIMappingMessage } from './midiControllerAssignments';
import {
  applyMIDIControllerCalibration,
  findMIDIControllerProfileId,
  getBuiltInMIDIControllerProfile,
  getMIDIMessageKey,
  pickMIDIControllerDevice,
  type MIDIControllerProfile,
} from './midiControllerProfiles';
import { forgetMIDIControllerLed, resetMIDIControllerLedCache, syncMIDIControllerLeds } from './midiControllerLeds';

export interface MIDILedContext {
  isPlaying: boolean;
  /** Slot Grid slots currently playing on a layer. */
  activeSlotIndexes: ReadonlySet<number>;
  parameterOn: (binding: MIDIParameterBinding) => boolean;
}

/** SEND ALL: this many different knob/fader CCs within the window. */
const SEND_ALL_MIN_CONTROLS = 16;
const SEND_ALL_WINDOW_MS = 150;

/** Whether the function of one mapping is on. */
export function isMIDIMappingEntryOn(entry: MIDIMappingSummaryEntry, context: MIDILedContext): boolean {
  switch (entry.scope) {
    case 'transport':
      return entry.action === 'playPause' && context.isPlaying;
    case 'slot':
      return entry.slotIndex !== undefined && context.activeSlotIndexes.has(entry.slotIndex);
    case 'parameter':
      return entry.parameterBinding ? context.parameterOn(entry.parameterBinding) : false;
    default:
      return false;
  }
}

/** Lit or dark for every LED button of the profile (control id -> on). */
export function computeMIDIControllerLedStates(
  profile: MIDIControllerProfile,
  entries: readonly MIDIMappingSummaryEntry[],
  context: MIDILedContext,
): Map<string, boolean> {
  const byKey = new Map<string, MIDIMappingSummaryEntry[]>();
  for (const entry of entries) {
    const key = getMIDIMessageKey(getMIDIMappingMessage(entry));
    const list = byKey.get(key);
    if (list) list.push(entry);
    else byKey.set(key, [entry]);
  }
  const states = new Map<string, boolean>();
  for (const control of profile.controls) {
    if (!control.led || control.message?.type !== 'note') continue;
    const targets = byKey.get(getMIDIMessageKey(control.message)) ?? [];
    states.set(control.id, targets.some((entry) => isMIDIMappingEntryOn(entry, context)));
  }
  return states;
}

/** A parameter on a button is "on" while it sits in the upper half of its MIDI range. */
export function isMIDIParameterBindingOn(binding: MIDIParameterBinding): boolean {
  if (!isMIDIParameterBindingInScope(binding)) return false;
  const { min, max } = resolveParameterRange(binding);
  if (!Number.isFinite(min) || !Number.isFinite(max) || max === min) return false;
  const value = resolveMIDIParameterCurrentValue(binding, min);
  let share = (value - min) / (max - min);
  if (binding.invert) share = 1 - share;
  return share >= 0.5;
}

interface LedTarget {
  deviceName: string;
  profile: MIDIControllerProfile;
}

/** The connected controller the panel shows, if it has a built-in profile with LEDs. */
function resolveLedTarget(): LedTarget | null {
  const midi = useMIDIStore.getState();
  if (!midi.isEnabled) return null;
  const controller = useMIDIControllerStore.getState();
  const deviceName = pickMIDIControllerDevice([...midi.devices, ...midi.virtualDevices], controller.selectedDeviceName, controller.lastDeviceName);
  if (!deviceName || !midi.devices.some((device) => device.name === deviceName)) return null;
  const profileId = controller.profileByDevice[deviceName] || findMIDIControllerProfileId(deviceName);
  const builtIn = getBuiltInMIDIControllerProfile(profileId);
  if (!builtIn || !builtIn.controls.some((control) => control.led)) return null;
  return { deviceName, profile: applyMIDIControllerCalibration(builtIn, controller.calibrations[profileId]) };
}

function collectActiveSlotIndexes(): Set<number> {
  const { activeLayerSlots, slotAssignments } = useMediaStore.getState();
  const indexes = new Set<number>();
  for (const compositionId of Object.values(activeLayerSlots ?? {})) {
    if (!compositionId) continue;
    const slotIndex = slotAssignments?.[compositionId];
    if (typeof slotIndex === 'number') indexes.add(slotIndex);
  }
  return indexes;
}

function collectEntries(): MIDIMappingSummaryEntry[] {
  const midi = useMIDIStore.getState();
  return collectMIDIMappingSummary(midi.transportBindings, useTimelineStore.getState().markers, midi.slotBindings, [], midi.parameterBindings);
}

type LedStatesListener = () => void;

interface LedSyncRuntime {
  states: ReadonlyMap<string, boolean>;
  listeners: Set<LedStatesListener>;
  stop: (() => void) | null;
}

const RUNTIME_KEY = Symbol.for('masterselects.midiControllerLedSync');
const runtime: LedSyncRuntime = ((globalThis as Record<symbol, unknown>)[RUNTIME_KEY] as LedSyncRuntime | undefined)
  ?? { states: new Map(), listeners: new Set(), stop: null };
(globalThis as Record<symbol, unknown>)[RUNTIME_KEY] = runtime;

/** Lit/dark per control id of the shown controller (empty while MIDI is off). */
export function getMIDIControllerLedStates(): ReadonlyMap<string, boolean> {
  return runtime.states;
}

export function subscribeMIDIControllerLedStates(listener: LedStatesListener): () => void {
  runtime.listeners.add(listener);
  return () => {
    runtime.listeners.delete(listener);
  };
}

function publishStates(next: Map<string, boolean>): void {
  const previous = runtime.states;
  let changed = previous.size !== next.size;
  if (!changed) {
    for (const [id, on] of next) {
      if (previous.get(id) !== on) {
        changed = true;
        break;
      }
    }
  }
  if (!changed) return;
  runtime.states = next;
  for (const listener of [...runtime.listeners]) listener();
}

/** Start keeping the LEDs in step with the editor; returns the stop function. */
export function startMIDIControllerLedSync(): () => void {
  runtime.stop?.();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastTargetKey: string | null = null;
  let recentCCs: Array<{ key: string; at: number }> = [];
  let hasParameterOnLedButton = true;

  const flush = () => {
    timer = null;
    const target = resolveLedTarget();
    const targetKey = target ? `${target.deviceName}|${target.profile.id}` : null;
    if (targetKey !== lastTargetKey) {
      // A newly connected (or switched) device knows nothing yet: send every light.
      resetMIDIControllerLedCache();
      lastTargetKey = targetKey;
    }
    if (!target) {
      publishStates(new Map());
      return;
    }
    const enabled = useMIDIControllerStore.getState().ledsEnabled;
    const context: MIDILedContext = {
      isPlaying: Boolean(useTimelineStore.getState().isPlaying),
      activeSlotIndexes: collectActiveSlotIndexes(),
      parameterOn: isMIDIParameterBindingOn,
    };
    const entries = collectEntries();
    hasParameterOnLedButton = entries.some((entry) => entry.scope === 'parameter' && entry.parameterBinding?.message.type === 'note');
    const computed = computeMIDIControllerLedStates(target.profile, entries, context);
    const states = enabled ? computed : new Map([...computed.keys()].map((id) => [id, false] as const));
    publishStates(enabled ? states : new Map());
    const messages = target.profile.controls.flatMap((control) => (
      states.has(control.id) && control.message ? [{ message: control.message, on: states.get(control.id)! }] : []
    ));
    void syncMIDIControllerLeds(target.deviceName, messages);
  };

  const schedule = () => {
    if (timer === null) timer = setTimeout(flush, 16);
  };

  const handleInput = (event: MIDIInputMonitorEvent) => {
    if (!event.sourceId || event.sourceId === MIDI_SYNTHETIC_SOURCE_ID) return;
    if (event.kind === 'control-change') {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      recentCCs = recentCCs.filter((entry) => now - entry.at < SEND_ALL_WINDOW_MS);
      recentCCs.push({ key: event.key, at: now });
      if (new Set(recentCCs.map((entry) => entry.key)).size >= SEND_ALL_MIN_CONTROLS) {
        // SEND ALL (or a burst like it): the device may have dropped its lights.
        recentCCs = [];
        resetMIDIControllerLedCache();
        schedule();
      }
      return;
    }
    // A press may light the button on the device itself: send its real state again.
    forgetMIDIControllerLed(event.key);
    schedule();
  };

  const unsubscribers = [
    useMIDIStore.subscribe((state, previous) => {
      if (state.isEnabled !== previous.isEnabled || state.devices !== previous.devices
        || state.virtualDevices !== previous.virtualDevices || state.transportBindings !== previous.transportBindings
        || state.slotBindings !== previous.slotBindings || state.parameterBindings !== previous.parameterBindings) schedule();
    }),
    useMIDIControllerStore.subscribe((state, previous) => {
      if (state.ledsEnabled !== previous.ledsEnabled || state.selectedDeviceName !== previous.selectedDeviceName
        || state.lastDeviceName !== previous.lastDeviceName || state.profileByDevice !== previous.profileByDevice
        || state.calibrations !== previous.calibrations) schedule();
    }),
    useTimelineStore.subscribe((state, previous) => {
      if (state.isPlaying !== previous.isPlaying || state.clips !== previous.clips || state.markers !== previous.markers) schedule();
    }),
    useMediaStore.subscribe((state, previous) => {
      if (state.activeLayerSlots !== previous.activeLayerSlots || state.slotAssignments !== previous.slotAssignments
        || state.focusedSlotCompositionId !== previous.focusedSlotCompositionId) schedule();
    }),
    // Live values move with every knob; only parameters on LED buttons matter, so recheck lazily.
    subscribeMIDILiveValues(() => {
      if (hasParameterOnLedButton) schedule();
    }),
    subscribeMIDIInputMonitor(handleInput),
  ];
  schedule();

  const stop = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    unsubscribers.forEach((unsubscribe) => unsubscribe());
    publishStates(new Map());
    if (runtime.stop === stop) runtime.stop = null;
  };
  runtime.stop = stop;
  return stop;
}
