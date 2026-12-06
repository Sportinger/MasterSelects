// Calibrate mode: walk through the controls and record what each one really sends when touched,
// for units with a custom preset. A recorded message equal to the factory one clears the override.

import { useCallback, useMemo, useRef } from 'react';
import { useMIDIControllerStore } from '../../../stores/midiControllerStore';
import { midiParameterMessagesMatch } from '../../../types/midi';
import { MIDI_SYNTHETIC_SOURCE_ID, type MIDIInputMonitorEvent } from '../../../services/midi/midiInputMonitor';
import {
  getBuiltInMIDIControllerProfile,
  getMIDIControllerCalibrationOrder,
  type MIDIControllerControl,
  type MIDIControllerProfile,
} from '../../../services/midi/controller/midiControllerProfiles';

/** A knob keeps sending while it turns: further messages of the control just recorded are ignored this long. */
const SAME_CONTROL_HOLD_MS = 700;

export interface MIDIControllerCalibrationApi {
  active: boolean;
  current: MIDIControllerControl | null;
  index: number;
  total: number;
  single: boolean;
  start: () => void;
  startSingle: (controlId: string) => void;
  skip: () => void;
  back: () => void;
  stop: () => void;
  resetAll: () => void;
  resetControl: (controlId: string) => void;
  /** Feed an incoming message; returns whether it was recorded. */
  capture: (event: MIDIInputMonitorEvent) => boolean;
}

export function useMIDIControllerCalibration(profile: MIDIControllerProfile): MIDIControllerCalibrationApi {
  const session = useMIDIControllerStore((state) => state.calibration);
  const setCalibration = useMIDIControllerStore((state) => state.setCalibration);
  const setCalibratedMessage = useMIDIControllerStore((state) => state.setCalibratedMessage);
  const resetCalibration = useMIDIControllerStore((state) => state.resetCalibration);
  const order = useMemo(() => getMIDIControllerCalibrationOrder(profile), [profile]);
  const lastCapture = useRef<{ key: string; at: number } | null>(null);
  const active = Boolean(session && session.profileId === profile.id);
  const index = active && session ? session.index : 0;
  const current = active ? order[index] ?? null : null;

  const goTo = useCallback((nextIndex: number) => {
    const state = useMIDIControllerStore.getState().calibration;
    if (!state) return;
    if (state.singleControlId || nextIndex >= order.length || nextIndex < 0) {
      setCalibration(nextIndex < 0 ? { ...state, index: 0 } : null);
      return;
    }
    setCalibration({ ...state, index: nextIndex });
  }, [order.length, setCalibration]);

  const capture = useCallback((event: MIDIInputMonitorEvent): boolean => {
    const state = useMIDIControllerStore.getState().calibration;
    if (!state || state.profileId !== profile.id) return false;
    if (event.sourceId === MIDI_SYNTHETIC_SOURCE_ID || event.kind === 'note-off') return false;
    const last = lastCapture.current;
    if (last && last.key === event.key && event.at - last.at < SAME_CONTROL_HOLD_MS) {
      last.at = event.at;
      return false;
    }
    const control = order[state.index];
    if (!control) {
      setCalibration(null);
      return false;
    }
    const factory = getBuiltInMIDIControllerProfile(profile.id)?.controls.find((candidate) => candidate.id === control.id)?.message;
    const matchesFactory = Boolean(factory && midiParameterMessagesMatch(factory, event.message));
    setCalibratedMessage(profile.id, control.id, matchesFactory ? null : event.message);
    lastCapture.current = { key: event.key, at: event.at };
    goTo(state.index + 1);
    return true;
  }, [goTo, order, profile.id, setCalibratedMessage, setCalibration]);

  return {
    active,
    current,
    index,
    total: order.length,
    single: Boolean(active && session?.singleControlId),
    start: () => {
      lastCapture.current = null;
      setCalibration({ profileId: profile.id, index: 0 });
    },
    startSingle: (controlId: string) => {
      const controlIndex = order.findIndex((control) => control.id === controlId);
      if (controlIndex < 0) return;
      lastCapture.current = null;
      setCalibration({ profileId: profile.id, index: controlIndex, singleControlId: controlId });
    },
    skip: () => goTo(index + 1),
    back: () => goTo(index - 1),
    stop: () => setCalibration(null),
    resetAll: () => resetCalibration(profile.id),
    resetControl: (controlId: string) => setCalibratedMessage(profile.id, controlId, null),
    capture,
  };
}
