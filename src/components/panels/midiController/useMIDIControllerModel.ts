// Everything the MIDI Controller panel shows, derived from the stores: the device, its profile
// (calibrated or generic), every mapping and which control it lands on, with short labels.

import { useMemo } from 'react';
import { useMIDIStore } from '../../../stores/midiStore';
import { useMIDIControllerStore } from '../../../stores/midiControllerStore';
import { useTimelineStore } from '../../../stores/timeline';
import { useMediaStore } from '../../../stores/mediaStore';
import type { MIDIDeviceInfo } from '../../../types/midi';
import {
  collectMIDIMappingSummary,
  getSlotGridLabel,
  type MIDIMappingSummaryEntry,
  type MIDISlotTarget,
} from '../../../services/midi/midiMappingSummary';
import {
  collectMIDIMappingMessages,
  matchMIDIControllerAssignments,
} from '../../../services/midi/controller/midiControllerAssignments';
import {
  describeMIDIMappingTarget,
  summarizeMIDIControlTargets,
  type MIDILabelClipInfo,
  type MIDIControlTargetLabel,
} from '../../../services/midi/controller/midiControllerLabels';
import {
  applyMIDIControllerCalibration,
  createGenericMIDIControllerProfile,
  findMIDIControllerProfileId,
  getBuiltInMIDIControllerProfile,
  pickMIDIControllerDevice,
  type MIDIControllerProfile,
} from '../../../services/midi/controller/midiControllerProfiles';
import type { MIDIControlDisplay, MIDIControlTargetView } from './MIDIControllerSurface';
import { t } from '../../../i18n';

export type MIDIControllerConnection = 'midi-off' | 'no-device' | 'connected' | 'disconnected';

export interface MIDIControllerModel {
  devices: MIDIDeviceInfo[];
  deviceName: string | null;
  /** Web MIDI input ids of the shown device (messages from other inputs are ignored). */
  deviceIds: ReadonlySet<string>;
  connection: MIDIControllerConnection;
  profileId: string;
  detectedProfileId: string;
  profile: MIDIControllerProfile;
  entries: MIDIMappingSummaryEntry[];
  displays: Map<string, MIDIControlDisplay>;
  /** Mappings on messages no control of this profile sends. */
  unmatched: Array<{ entry: MIDIMappingSummaryEntry; label: MIDIControlTargetLabel }>;
}

function useMIDISlotTargets(slotBindings: Record<number, unknown>): MIDISlotTarget[] {
  const compositions = useMediaStore((state) => state.compositions);
  const slotAssignments = useMediaStore((state) => state.slotAssignments);
  return useMemo(() => {
    const targets = new Map<number, MIDISlotTarget>();
    for (const slotKey of Object.keys(slotBindings)) {
      const slotIndex = Number(slotKey);
      if (Number.isInteger(slotIndex) && slotIndex >= 0) targets.set(slotIndex, { slotIndex, label: getSlotGridLabel(slotIndex) });
    }
    for (const [compositionId, slotIndex] of Object.entries(slotAssignments)) {
      if (!Number.isInteger(slotIndex) || slotIndex < 0) continue;
      const composition = compositions.find((candidate) => candidate.id === compositionId);
      targets.set(slotIndex, { slotIndex, label: getSlotGridLabel(slotIndex), compositionName: composition?.name });
    }
    return [...targets.values()];
  }, [compositions, slotAssignments, slotBindings]);
}

/**
 * The device the panel shows: the chosen one, else a connected one with a built-in profile, else
 * the first connected hardware, else the one shown last time (MIDI off or unplugged).
 */
export function useMIDIControllerModel(): MIDIControllerModel {
  const isEnabled = useMIDIStore((state) => state.isEnabled);
  const hardwareDevices = useMIDIStore((state) => state.devices);
  const virtualDevices = useMIDIStore((state) => state.virtualDevices);
  const transportBindings = useMIDIStore((state) => state.transportBindings);
  const slotBindings = useMIDIStore((state) => state.slotBindings);
  const parameterBindings = useMIDIStore((state) => state.parameterBindings);
  const markers = useTimelineStore((state) => state.markers);
  const clips = useTimelineStore((state) => state.clips);
  const selectedDeviceName = useMIDIControllerStore((state) => state.selectedDeviceName);
  const lastDeviceName = useMIDIControllerStore((state) => state.lastDeviceName);
  const profileByDevice = useMIDIControllerStore((state) => state.profileByDevice);
  const calibrations = useMIDIControllerStore((state) => state.calibrations);
  const learnedMessages = useMIDIControllerStore((state) => state.learnedMessages);
  // Slot Grid knobs: a binding scoped to a slot shows only while that slot is focused.
  const focusedSlotCompositionId = useMediaStore((state) => state.focusedSlotCompositionId ?? null);
  const compositions = useMediaStore((state) => state.compositions);
  const slotTargets = useMIDISlotTargets(slotBindings);

  const devices = useMemo(() => [...hardwareDevices, ...virtualDevices], [hardwareDevices, virtualDevices]);
  const deviceName = pickMIDIControllerDevice(devices, selectedDeviceName, lastDeviceName);
  const deviceIds = useMemo(
    () => new Set(devices.filter((device) => device.name === deviceName).map((device) => device.id)),
    [deviceName, devices],
  );
  const connection: MIDIControllerConnection = !isEnabled
    ? 'midi-off'
    : !deviceName ? 'no-device' : deviceIds.size > 0 ? 'connected' : 'disconnected';
  const detectedProfileId = findMIDIControllerProfileId(deviceName);
  const profileId = (deviceName && profileByDevice[deviceName]) || detectedProfileId;

  const entries = useMemo(
    () => collectMIDIMappingSummary(transportBindings, markers, slotBindings, slotTargets, parameterBindings),
    [markers, parameterBindings, slotBindings, slotTargets, transportBindings],
  );

  const learned = deviceName ? learnedMessages[deviceName] : undefined;
  const profile = useMemo(() => {
    const builtIn = getBuiltInMIDIControllerProfile(profileId);
    if (builtIn) return applyMIDIControllerCalibration(builtIn, calibrations[profileId]);
    return createGenericMIDIControllerProfile([...(learned ?? []), ...collectMIDIMappingMessages(entries)]);
  }, [calibrations, entries, learned, profileId]);

  const resolveClip = useMemo(() => {
    const byId = new Map<string, MIDILabelClipInfo>();
    for (const clip of clips) byId.set(clip.id, { name: clip.name, effects: clip.effects });
    return (clipId: string) => byId.get(clipId);
  }, [clips]);

  const { displays, unmatched } = useMemo(() => {
    const scopedEntries = entries.filter((entry) => {
      const scope = entry.parameterBinding?.slotScope;
      return !scope || scope === focusedSlotCompositionId;
    });
    const focusedName = compositions.find((composition) => composition.id === focusedSlotCompositionId)?.name;
    const assignments = matchMIDIControllerAssignments(profile.controls, scopedEntries);
    const nextDisplays = new Map<string, MIDIControlDisplay>();
    for (const control of profile.controls) {
      const targets: MIDIControlTargetView[] = (assignments.byControl.get(control.id) ?? []).map(({ entry, layer }) => ({
        entry,
        layer,
        label: describeMIDIMappingTarget(entry, resolveClip),
        scopeLabel: entry.parameterBinding?.slotScope
          ? (focusedName ? t('Slot {name}', { name: focusedName }) : t('Slot focused'))
          : undefined,
      }));
      const own = targets.filter((target) => !target.layer).map((target) => target.label);
      const layered = targets.filter((target) => target.layer).map((target) => ({
        ...target.label,
        title: `${target.layer}: ${target.label.title}`,
        short: `${target.layer}: ${target.label.short}`,
      }));
      nextDisplays.set(control.id, { control, targets, summary: summarizeMIDIControlTargets(own.length > 0 ? own : layered) });
    }
    return {
      displays: nextDisplays,
      unmatched: assignments.unmatched.map((entry) => ({ entry, label: describeMIDIMappingTarget(entry, resolveClip) })),
    };
  }, [compositions, entries, focusedSlotCompositionId, profile, resolveClip]);

  return {
    devices,
    deviceName,
    deviceIds,
    connection,
    profileId,
    detectedProfileId,
    profile,
    entries,
    displays,
    unmatched,
  };
}
