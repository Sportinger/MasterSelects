// Re-learn controller map: walk through the controls and record what each one really sends when
// touched, for units with a custom preset. A recorded message equal to the factory one clears the
// override. One deliberate touch per step (midiControllerCalibrationCapture: SEND ALL and double
// touches are dropped); a message that another control already sends needs a confirmation.

import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useMIDIControllerStore } from '../../../stores/midiControllerStore';
import { midiParameterMessagesMatch, type MIDIParameterMessageBinding } from '../../../types/midi';
import type { MIDIInputMonitorEvent } from '../../../services/midi/midiInputMonitor';
import {
  MIDICalibrationCapture,
  MIDI_CALIBRATION_SETTLE_MS,
} from '../../../services/midi/controller/midiControllerCalibrationCapture';
import {
  getBuiltInMIDIControllerProfile,
  getMIDIControllerCalibrationOrder,
  type MIDIControllerControl,
  type MIDIControllerProfile,
} from '../../../services/midi/controller/midiControllerProfiles';

export interface MIDIControllerCalibrationApi {
  active: boolean;
  current: MIDIControllerControl | null;
  index: number;
  total: number;
  single: boolean;
  /** A touch that another control already sends, waiting for "Use anyway" or "Ignore". */
  conflict: { message: MIDIParameterMessageBinding; owner: MIDIControllerControl } | null;
  confirmConflict: () => void;
  dismissConflict: () => void;
  start: () => void;
  startSingle: (controlId: string) => void;
  skip: () => void;
  back: () => void;
  stop: () => void;
  resetAll: () => void;
  resetControl: (controlId: string) => void;
  /** Feed an incoming message; returns whether calibration took it (nothing else should use it). */
  capture: (event: MIDIInputMonitorEvent) => boolean;
}

export function useMIDIControllerCalibration(profile: MIDIControllerProfile): MIDIControllerCalibrationApi {
  const session = useMIDIControllerStore((state) => state.calibration);
  const setCalibration = useMIDIControllerStore((state) => state.setCalibration);
  const setCalibratedMessage = useMIDIControllerStore((state) => state.setCalibratedMessage);
  const resetCalibration = useMIDIControllerStore((state) => state.resetCalibration);
  const order = useMemo(() => getMIDIControllerCalibrationOrder(profile), [profile]);
  const captureRef = useRef<MIDICalibrationCapture | null>(null);
  captureRef.current ??= new MIDICalibrationCapture();
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const active = Boolean(session && session.profileId === profile.id);
  const index = active && session ? session.index : 0;
  const current = active ? order[index] ?? null : null;
  const conflictOwner = active && session?.conflict
    ? profile.controls.find((control) => control.id === session.conflict?.ownerControlId) ?? null
    : null;

  useEffect(() => () => {
    if (settleTimer.current !== null) clearTimeout(settleTimer.current);
  }, []);

  const goTo = useCallback((nextIndex: number) => {
    const state = useMIDIControllerStore.getState().calibration;
    if (!state) return;
    if (state.singleControlId || nextIndex >= order.length || nextIndex < 0) {
      setCalibration(nextIndex < 0 ? { ...state, index: 0, conflict: undefined } : null);
      return;
    }
    setCalibration({ ...state, index: nextIndex, conflict: undefined });
  }, [order.length, setCalibration]);

  /** Record a message for the current step and go on. */
  const record = useCallback((message: MIDIParameterMessageBinding) => {
    const state = useMIDIControllerStore.getState().calibration;
    const control = state ? order[state.index] : undefined;
    if (!state || !control) {
      setCalibration(null);
      return;
    }
    const factory = getBuiltInMIDIControllerProfile(profile.id)?.controls.find((candidate) => candidate.id === control.id)?.message;
    const matchesFactory = Boolean(factory && midiParameterMessagesMatch(factory, message));
    setCalibratedMessage(profile.id, control.id, matchesFactory ? null : message);
    goTo(state.index + 1);
  }, [goTo, order, profile.id, setCalibratedMessage, setCalibration]);

  const settle = useCallback(() => {
    settleTimer.current = null;
    const capture = captureRef.current!;
    const touch = capture.settle(Date.now());
    const state = useMIDIControllerStore.getState().calibration;
    if (!touch || !state || state.profileId !== profile.id || state.conflict) return;
    const control = order[state.index];
    if (!control) {
      setCalibration(null);
      return;
    }
    capture.markRecorded(touch, Date.now());
    // Another control of the map already sends this: probably the wrong control was touched.
    const owner = profile.controls.find((candidate) => (
      candidate.id !== control.id && candidate.message && midiParameterMessagesMatch(candidate.message, touch.message)
    ));
    if (owner) {
      setCalibration({ ...state, conflict: { message: touch.message, ownerControlId: owner.id } });
      return;
    }
    record(touch.message);
  }, [order, profile, record, setCalibration]);

  const capture = useCallback((event: MIDIInputMonitorEvent): boolean => {
    const state = useMIDIControllerStore.getState().calibration;
    if (!state || state.profileId !== profile.id) return false;
    if (captureRef.current!.feed(event)) {
      if (settleTimer.current !== null) clearTimeout(settleTimer.current);
      settleTimer.current = setTimeout(settle, MIDI_CALIBRATION_SETTLE_MS + 10);
    }
    return true;
  }, [profile.id, settle]);

  const begin = (session: { index: number; singleControlId?: string }) => {
    captureRef.current!.reset();
    if (settleTimer.current !== null) clearTimeout(settleTimer.current);
    settleTimer.current = null;
    setCalibration({ profileId: profile.id, ...session });
  };

  return {
    active,
    current,
    index,
    total: order.length,
    single: Boolean(active && session?.singleControlId),
    conflict: session?.conflict && conflictOwner ? { message: session.conflict.message, owner: conflictOwner } : null,
    confirmConflict: () => {
      const pending = useMIDIControllerStore.getState().calibration?.conflict;
      if (pending) record(pending.message);
    },
    dismissConflict: () => {
      const state = useMIDIControllerStore.getState().calibration;
      if (state) setCalibration({ ...state, conflict: undefined });
    },
    start: () => begin({ index: 0 }),
    startSingle: (controlId: string) => {
      const controlIndex = order.findIndex((control) => control.id === controlId);
      if (controlIndex < 0) return;
      begin({ index: controlIndex, singleControlId: controlId });
    },
    skip: () => goTo(index + 1),
    back: () => goTo(index - 1),
    stop: () => setCalibration(null),
    resetAll: () => resetCalibration(profile.id),
    resetControl: (controlId: string) => setCalibratedMessage(profile.id, controlId, null),
    capture,
  };
}
