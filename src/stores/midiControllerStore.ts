// MIDI Controller panel: which device it shows, its calibration and display preferences
// (persisted in this browser: they belong to the physical controller, not to a project), plus
// runtime state for the selected control, the pending Assign and Calibrate mode.
//
// The background photo is not stored here: it lives in the project folder (midiControllerBackground).

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { MIDIParameterMessageBinding } from '../types/midi';
import { isMIDIParameterMessageBinding } from '../types/midi';
import type { MIDIControllerCalibration } from '../services/midi/controller/midiControllerProfiles';
import { getMIDIMessageKey } from '../services/midi/controller/midiControllerProfiles';

export type MIDIControllerBackgroundMode = 'drawing' | 'photo';

/** The control a pending Assign binds the next learned target to. */
export interface MIDIControllerAssignTarget {
  controlId: string;
  controlName: string;
  message: MIDIParameterMessageBinding;
}

export interface MIDIControllerSelectedControl {
  profileId: string;
  controlId: string;
  controlName: string;
  message: MIDIParameterMessageBinding | null;
}

export interface MIDIControllerCalibrationSession {
  profileId: string;
  /** Index into the profile's calibration order. */
  index: number;
  /** Calibrate only this control, then stop. */
  singleControlId?: string;
  /** The touch sends what another control of the map already sends: waits for a confirmation. */
  conflict?: { message: MIDIParameterMessageBinding; ownerControlId: string };
}

interface MIDIControllerState {
  /** Device name the panel shows; null picks the first device with a profile, else the first one. */
  selectedDeviceName: string | null;
  /** The device shown last time, so the picture stays while MIDI is off or the device unplugged. */
  lastDeviceName: string | null;
  /** Manual profile choice per device name (otherwise detected from the name). */
  profileByDevice: Record<string, string>;
  /** Calibrated messages per profile and control id. */
  calibrations: Record<string, MIDIControllerCalibration>;
  /** Messages the generic profile has seen, per device name. */
  learnedMessages: Record<string, MIDIParameterMessageBinding[]>;
  backgroundModes: Record<string, MIDIControllerBackgroundMode>;
  ledsEnabled: boolean;
  /** Own wording for a control's label, per profile and control id (replaces the automatic one). */
  customLabels: Record<string, Record<string, string>>;
  /** The Controller section at the top of the MIDI Mapping panel is open. */
  mappingSectionOpen: boolean;
  /** The picture in the standalone MIDI Controller panel is unfolded. */
  panelPictureOpen: boolean;

  /** Mapping card under the pointer in the MIDI Mapping panel: its control lights up. */
  hoveredMappingId: string | null;
  /** Mapping cards of the control clicked in the Controller section, highlighted in the list. */
  linkedMappingIds: readonly string[];

  /** The control clicked in the panel; "Assign to selected control" in Properties binds to it. */
  selectedControl: MIDIControllerSelectedControl | null;
  assignTarget: MIDIControllerAssignTarget | null;
  /** Why the last Assign could not bind (shown in the panel until the next action). */
  assignNotice: string | null;
  calibration: MIDIControllerCalibrationSession | null;

  setCustomLabel: (profileId: string, controlId: string, label: string | null) => void;
  setMappingSectionOpen: (open: boolean) => void;
  setPanelPictureOpen: (open: boolean) => void;
  setHoveredMappingId: (mappingId: string | null) => void;
  setLinkedMappingIds: (mappingIds: readonly string[]) => void;
  setSelectedDeviceName: (name: string | null) => void;
  setLastDeviceName: (name: string) => void;
  setDeviceProfile: (deviceName: string, profileId: string | null) => void;
  setCalibratedMessage: (profileId: string, controlId: string, message: MIDIParameterMessageBinding | null) => void;
  resetCalibration: (profileId: string) => void;
  addLearnedMessage: (deviceName: string, message: MIDIParameterMessageBinding) => void;
  clearLearnedMessages: (deviceName: string) => void;
  setBackgroundMode: (profileId: string, mode: MIDIControllerBackgroundMode) => void;
  setLedsEnabled: (enabled: boolean) => void;
  selectControl: (control: MIDIControllerSelectedControl | null) => void;
  setAssignTarget: (target: MIDIControllerAssignTarget | null, notice?: string | null) => void;
  setCalibration: (session: MIDIControllerCalibrationSession | null) => void;
}

const MAX_LEARNED_MESSAGES = 256;

function sanitizeMessageRecord<T>(value: unknown, read: (entry: unknown) => T | null): Record<string, T> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result: Record<string, T> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    const parsed = read(entry);
    if (parsed !== null) result[key] = parsed;
  }
  return result;
}

function readCalibration(value: unknown): MIDIControllerCalibration | null {
  return sanitizeMessageRecord(value, (entry) => (isMIDIParameterMessageBinding(entry) ? entry : null));
}

function readMessageList(value: unknown): MIDIParameterMessageBinding[] | null {
  return Array.isArray(value) ? value.filter(isMIDIParameterMessageBinding).slice(0, MAX_LEARNED_MESSAGES) : null;
}

export const useMIDIControllerStore = create<MIDIControllerState>()(
  persist(
    (set) => ({
      selectedDeviceName: null,
      lastDeviceName: null,
      profileByDevice: {},
      calibrations: {},
      learnedMessages: {},
      backgroundModes: {},
      ledsEnabled: true,
      customLabels: {},
      mappingSectionOpen: true,
      panelPictureOpen: true,
      hoveredMappingId: null,
      linkedMappingIds: [],
      selectedControl: null,
      assignTarget: null,
      assignNotice: null,
      calibration: null,

      setCustomLabel: (profileId, controlId, label) =>
        set((state) => {
          const profileLabels = { ...(state.customLabels[profileId] ?? {}) };
          const text = label?.replace(/\s+/gu, ' ').trim().slice(0, 60) ?? '';
          if (text) profileLabels[controlId] = text;
          else delete profileLabels[controlId];
          const next = { ...state.customLabels, [profileId]: profileLabels };
          if (Object.keys(profileLabels).length === 0) delete next[profileId];
          return { customLabels: next };
        }),
      setMappingSectionOpen: (mappingSectionOpen) => set({ mappingSectionOpen }),
      setPanelPictureOpen: (panelPictureOpen) => set({ panelPictureOpen }),
      setHoveredMappingId: (hoveredMappingId) =>
        set((state) => (state.hoveredMappingId === hoveredMappingId ? {} : { hoveredMappingId })),
      setLinkedMappingIds: (linkedMappingIds) => set({ linkedMappingIds }),
      setSelectedDeviceName: (selectedDeviceName) => set({ selectedDeviceName }),
      setLastDeviceName: (lastDeviceName) => set((state) => (state.lastDeviceName === lastDeviceName ? {} : { lastDeviceName })),
      setDeviceProfile: (deviceName, profileId) =>
        set((state) => {
          const next = { ...state.profileByDevice };
          if (profileId) next[deviceName] = profileId;
          else delete next[deviceName];
          return { profileByDevice: next };
        }),
      setCalibratedMessage: (profileId, controlId, message) =>
        set((state) => {
          const current = { ...(state.calibrations[profileId] ?? {}) };
          if (message) current[controlId] = message;
          else delete current[controlId];
          return { calibrations: { ...state.calibrations, [profileId]: current } };
        }),
      resetCalibration: (profileId) =>
        set((state) => {
          const next = { ...state.calibrations };
          delete next[profileId];
          return { calibrations: next };
        }),
      addLearnedMessage: (deviceName, message) =>
        set((state) => {
          const current = state.learnedMessages[deviceName] ?? [];
          const key = getMIDIMessageKey(message);
          if (current.some((entry) => getMIDIMessageKey(entry) === key)) return {};
          return {
            learnedMessages: {
              ...state.learnedMessages,
              [deviceName]: [...current, message].slice(-MAX_LEARNED_MESSAGES),
            },
          };
        }),
      clearLearnedMessages: (deviceName) =>
        set((state) => {
          const next = { ...state.learnedMessages };
          delete next[deviceName];
          return { learnedMessages: next };
        }),
      setBackgroundMode: (profileId, mode) =>
        set((state) => ({ backgroundModes: { ...state.backgroundModes, [profileId]: mode } })),
      setLedsEnabled: (ledsEnabled) => set({ ledsEnabled }),
      selectControl: (selectedControl) => set({ selectedControl }),
      setAssignTarget: (assignTarget, assignNotice = null) => set({ assignTarget, assignNotice }),
      setCalibration: (calibration) => set({ calibration }),
    }),
    {
      name: 'masterselects-midi-controller',
      partialize: (state) => ({
        selectedDeviceName: state.selectedDeviceName,
        lastDeviceName: state.lastDeviceName,
        profileByDevice: state.profileByDevice,
        calibrations: state.calibrations,
        learnedMessages: state.learnedMessages,
        backgroundModes: state.backgroundModes,
        ledsEnabled: state.ledsEnabled,
        customLabels: state.customLabels,
        mappingSectionOpen: state.mappingSectionOpen,
        panelPictureOpen: state.panelPictureOpen,
      }),
      merge: (persisted, current) => {
        const saved = (persisted && typeof persisted === 'object' ? persisted : {}) as Record<string, unknown>;
        return {
          ...current,
          selectedDeviceName: typeof saved.selectedDeviceName === 'string' ? saved.selectedDeviceName : null,
          lastDeviceName: typeof saved.lastDeviceName === 'string' ? saved.lastDeviceName : null,
          profileByDevice: sanitizeMessageRecord(saved.profileByDevice, (entry) => (typeof entry === 'string' ? entry : null)),
          calibrations: sanitizeMessageRecord(saved.calibrations, readCalibration),
          learnedMessages: sanitizeMessageRecord(saved.learnedMessages, readMessageList),
          backgroundModes: sanitizeMessageRecord(saved.backgroundModes, (entry) => (
            entry === 'drawing' || entry === 'photo' ? entry : null
          )),
          ledsEnabled: typeof saved.ledsEnabled === 'boolean' ? saved.ledsEnabled : true,
          customLabels: sanitizeMessageRecord(saved.customLabels, (entry) => {
            const labels = sanitizeMessageRecord(entry, (text) => (typeof text === 'string' && text.trim() ? text.trim().slice(0, 60) : null));
            return Object.keys(labels).length > 0 ? labels : null;
          }),
          mappingSectionOpen: typeof saved.mappingSectionOpen === 'boolean' ? saved.mappingSectionOpen : true,
          panelPictureOpen: typeof saved.panelPictureOpen === 'boolean' ? saved.panelPictureOpen : true,
        };
      },
    },
  ),
);
