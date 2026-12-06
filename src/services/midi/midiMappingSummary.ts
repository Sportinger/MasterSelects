import { getSlotGridLabel } from '../../stores/mediaStore/slotGridGeometry';
import type { TimelineMarker } from '../../stores/timeline/types';
import {
  formatMIDIParameterMessageBinding,
  resolveMIDIButtonPressMode,
  formatMIDINoteBinding,
  type MarkerMIDIAction,
  type MIDISlotAction,
  type MIDINoteBinding,
  type MIDIParameterBindings,
  type MIDIParameterBinding,
  type MIDIParameterMessageBinding,
  type MIDIParameterTarget,
  type MIDITransportAction,
} from '../../types/midi';
import { formatMIDISensitivity, hasMIDISensitivity } from './midiSensitivity';

export interface MIDIMappingSummaryEntry {
  id: string;
  scope: 'transport' | 'marker' | 'slot' | 'parameter';
  action: MIDITransportAction | MarkerMIDIAction | MIDISlotAction | 'setParameter';
  actionLabel: string;
  targetLabel: string;
  behaviorLabel: string;
  binding: MIDINoteBinding | MIDIParameterMessageBinding;
  bindingLabel: string;
  markerId?: string;
  markerTime?: number;
  slotIndex?: number;
  parameterBindingId?: string;
  parameterTarget?: MIDIParameterTarget;
  parameterBinding?: MIDIParameterBinding;
  /** Parameter mappings: how many parameter bindings this MIDI message drives (all of them fire). */
  sharedMessageCount?: number;
}

type MIDITransportBindings = Record<MIDITransportAction, MIDINoteBinding | null>;
type MIDISlotBindings = Record<number, MIDINoteBinding | null>;

export function createMIDITransportMappingId(action: MIDITransportAction, binding: MIDINoteBinding): string {
  return `transport-${action}-${binding.channel}-${binding.note}`;
}

export function createMIDIMarkerMappingId(
  markerId: string,
  action: MarkerMIDIAction,
  binding: MIDINoteBinding
): string {
  return `marker-${markerId}-${action}-${binding.channel}-${binding.note}`;
}

export function createMIDISlotMappingId(slotIndex: number, binding: MIDINoteBinding): string {
  return `slot-${slotIndex}-${binding.channel}-${binding.note}`;
}

export interface MIDISlotTarget {
  slotIndex: number;
  label: string;
  compositionName?: string;
}

export function formatMarkerTime(seconds: number): string {
  const safeSeconds = Math.max(0, seconds);
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const secs = Math.floor(safeSeconds % 60);

  if (hours > 0) {
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }

  return `${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

function getTransportActionLabel(action: MIDITransportAction): string {
  return action === 'playPause' ? 'Play / Pause' : 'Stop';
}

function getTransportBehaviorLabel(action: MIDITransportAction): string {
  return action === 'playPause'
    ? 'Toggle timeline playback'
    : 'Stop playback and return to the start';
}

function getMarkerActionLabel(action: MarkerMIDIAction): string {
  if (action === 'playFromMarker') {
    return 'Play From Marker';
  }

  if (action === 'jumpToMarkerAndStop') {
    return 'Jump To Marker And Stop';
  }

  return 'Jump To Marker';
}

function getMarkerBehaviorLabel(action: MarkerMIDIAction): string {
  if (action === 'playFromMarker') {
    return 'Move the playhead to the marker time and start playback';
  }

  if (action === 'jumpToMarkerAndStop') {
    return 'Move the playhead to the marker time and stop playback';
  }

  return 'Move the playhead to the marker time and keep the current playback state';
}

export { getSlotGridLabel };

function getSlotTargetLabel(slotIndex: number, slotTargets: MIDISlotTarget[]): string {
  const target = slotTargets.find((candidate) => candidate.slotIndex === slotIndex);
  const label = target?.label ?? getSlotGridLabel(slotIndex);
  return target?.compositionName ? `${label} - ${target.compositionName}` : label;
}

function getParameterBehaviorLabel(target: MIDIParameterTarget): string {
  const propertyCount = target.properties?.length ?? 1;
  const rangeLabel =
    typeof target.min === 'number' &&
    typeof target.max === 'number' &&
    Number.isFinite(target.min) &&
    Number.isFinite(target.max)
      ? ` over ${target.min} to ${target.max}`
      : '';

  return propertyCount > 1
    ? `Set ${propertyCount} linked parameters${rangeLabel}`
    : `Set parameter value${rangeLabel}`;
}

/** Toggle / momentary for buttons; Set (the old default) adds nothing. */
function pressModeLabel(binding: MIDIParameterBinding): string | null {
  const mode = resolveMIDIButtonPressMode(binding);
  return mode === 'toggle' || mode === 'momentary' ? mode : null;
}

function getParameterBindingBehaviorLabel(binding: MIDIParameterBinding): string {
  const label = getParameterBehaviorLabel(binding);
  const modifiers = [
    binding.invert ? 'inverted' : null,
    binding.damping ? 'damped' : null,
    binding.sensitivity !== undefined && hasMIDISensitivity(binding)
      ? `sensitivity ${formatMIDISensitivity(binding.sensitivity)}` : null,
    pressModeLabel(binding),
    binding.slotScope ? 'focused slot only' : null,
    binding.pickup && binding.message.type === 'control-change' ? 'pickup' : null,
  ].filter(Boolean);

  return modifiers.length > 0 ? `${label} (${modifiers.join(', ')})` : label;
}

function getBindingSortValue(binding: MIDINoteBinding | MIDIParameterMessageBinding): number {
  if ('control' in binding) {
    return binding.control;
  }

  return binding.note;
}

export function getMarkerTargetLabel(marker: TimelineMarker): string {
  const label = marker.label.trim() || 'Marker';
  return `${label} at ${formatMarkerTime(marker.time)}`;
}

export function collectMIDIMappingSummary(
  transportBindings: MIDITransportBindings,
  markers: TimelineMarker[],
  slotBindings: MIDISlotBindings = {},
  slotTargets: MIDISlotTarget[] = [],
  parameterBindings: MIDIParameterBindings = {}
): MIDIMappingSummaryEntry[] {
  const transportEntries: MIDIMappingSummaryEntry[] = (Object.entries(transportBindings) as Array<[
    MIDITransportAction,
    MIDINoteBinding | null,
  ]>)
    .flatMap(([action, binding]) => (binding ? [{
      id: createMIDITransportMappingId(action, binding),
      scope: 'transport',
      action,
      actionLabel: getTransportActionLabel(action),
      targetLabel: 'Global Transport',
      behaviorLabel: getTransportBehaviorLabel(action),
      binding,
      bindingLabel: formatMIDINoteBinding(binding),
    }] : []));

  const markerEntries: MIDIMappingSummaryEntry[] = markers.flatMap((marker) => (
    (marker.midiBindings ?? []).map((binding) => ({
      id: createMIDIMarkerMappingId(marker.id, binding.action, binding),
      scope: 'marker' as const,
      action: binding.action,
      actionLabel: getMarkerActionLabel(binding.action),
      targetLabel: getMarkerTargetLabel(marker),
      behaviorLabel: getMarkerBehaviorLabel(binding.action),
      binding,
      bindingLabel: formatMIDINoteBinding(binding),
      markerId: marker.id,
      markerTime: marker.time,
    }))
  ));

  const slotEntries: MIDIMappingSummaryEntry[] = Object.entries(slotBindings)
    .flatMap(([slotKey, binding]) => {
      if (!binding) {
        return [];
      }

      const slotIndex = Number(slotKey);
      return [{
        id: createMIDISlotMappingId(slotIndex, binding),
        scope: 'slot' as const,
        action: 'triggerSlot' as const,
        actionLabel: 'Trigger Slot',
        targetLabel: getSlotTargetLabel(slotIndex, slotTargets),
        behaviorLabel: 'Trigger this slot on its layer',
        binding,
        bindingLabel: formatMIDINoteBinding(binding),
        slotIndex,
      }];
    });

  const parameterBindingList = Object.values(parameterBindings);
  const parameterMessageCounts = new Map<string, number>();
  for (const binding of parameterBindingList) {
    const key = formatMIDIParameterMessageBinding(binding.message);
    parameterMessageCounts.set(key, (parameterMessageCounts.get(key) ?? 0) + 1);
  }

  const parameterEntries: MIDIMappingSummaryEntry[] = parameterBindingList
    .map((binding) => ({
      id: binding.id,
      scope: 'parameter' as const,
      action: 'setParameter' as const,
      actionLabel: 'Set Parameter',
      targetLabel: binding.label,
      behaviorLabel: getParameterBindingBehaviorLabel(binding),
      binding: binding.message,
      bindingLabel: formatMIDIParameterMessageBinding(binding.message),
      parameterBindingId: binding.id,
      parameterBinding: binding,
      sharedMessageCount: parameterMessageCounts.get(formatMIDIParameterMessageBinding(binding.message)) ?? 1,
      parameterTarget: {
        clipId: binding.clipId,
        property: binding.property,
        properties: binding.properties,
        label: binding.label,
        min: binding.min,
        max: binding.max,
        currentValue: binding.currentValue,
        // Re-learn and remove mean this very binding, with its scope (null: the unscoped one).
        slotScope: binding.slotScope ?? null,
      },
    }));

  return [...transportEntries, ...markerEntries, ...slotEntries, ...parameterEntries].sort((left, right) => {
    if (left.binding.channel !== right.binding.channel) {
      return left.binding.channel - right.binding.channel;
    }

    const leftSortValue = getBindingSortValue(left.binding);
    const rightSortValue = getBindingSortValue(right.binding);
    if (leftSortValue !== rightSortValue) {
      return leftSortValue - rightSortValue;
    }

    if (left.scope !== right.scope) {
      return left.scope.localeCompare(right.scope);
    }

    return left.actionLabel.localeCompare(right.actionLabel);
  });
}
