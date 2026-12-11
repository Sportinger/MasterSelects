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
import { t } from '../../i18n';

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
  /** Markers: the marker name without its time, for short labels. */
  targetName?: string;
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
  return action === 'playPause' ? t('Play / Pause') : t('Stop');
}

function getTransportBehaviorLabel(action: MIDITransportAction): string {
  return action === 'playPause'
    ? t('Toggle timeline playback')
    : t('Stop playback and return to the start');
}

function getMarkerActionLabel(action: MarkerMIDIAction): string {
  if (action === 'playFromMarker') {
    return t('Play From Marker');
  }

  if (action === 'jumpToMarkerAndStop') {
    return t('Jump To Marker And Stop');
  }

  return t('Jump To Marker');
}

function getMarkerBehaviorLabel(action: MarkerMIDIAction): string {
  if (action === 'playFromMarker') {
    return t('Move the playhead to the marker time and start playback');
  }

  if (action === 'jumpToMarkerAndStop') {
    return t('Move the playhead to the marker time and stop playback');
  }

  return t('Move the playhead to the marker time and keep the current playback state');
}

export { getSlotGridLabel };

function getSlotTargetLabel(slotIndex: number, slotTargets: MIDISlotTarget[]): string {
  const target = slotTargets.find((candidate) => candidate.slotIndex === slotIndex);
  const label = target?.label ?? getSlotGridLabel(slotIndex);
  return target?.compositionName ? `${label} - ${target.compositionName}` : label;
}

function getParameterBehaviorLabel(target: MIDIParameterTarget): string {
  const propertyCount = target.properties?.length ?? 1;
  const { min, max } = target;
  if (typeof min === 'number' && typeof max === 'number' && Number.isFinite(min) && Number.isFinite(max)) {
    return propertyCount > 1
      ? t('Set {count} linked parameters over {min} to {max}', { count: propertyCount, min, max })
      : t('Set parameter value over {min} to {max}', { min, max });
  }
  return propertyCount > 1
    ? t('Set {count} linked parameters', { count: propertyCount })
    : t('Set parameter value');
}

/** Toggle / momentary for buttons; Set (the old default) adds nothing. */
function pressModeLabel(binding: MIDIParameterBinding): string | null {
  const mode = resolveMIDIButtonPressMode(binding);
  if (mode === 'toggle') return t('toggle');
  return mode === 'momentary' ? t('momentary') : null;
}

function getParameterBindingBehaviorLabel(binding: MIDIParameterBinding): string {
  const label = getParameterBehaviorLabel(binding);
  const modifiers = [
    binding.invert ? t('inverted') : null,
    binding.damping ? t('damped') : null,
    binding.sensitivity !== undefined && hasMIDISensitivity(binding)
      ? t('sensitivity {value}', { value: formatMIDISensitivity(binding.sensitivity) }) : null,
    pressModeLabel(binding),
    binding.slotScope ? t('focused slot only') : null,
    binding.pickup && binding.message.type === 'control-change' ? t('pickup') : null,
  ].filter(Boolean);

  return modifiers.length > 0 ? `${label} (${modifiers.join(', ')})` : label;
}

function getBindingSortValue(binding: MIDINoteBinding | MIDIParameterMessageBinding): number {
  if ('control' in binding) {
    return binding.control;
  }

  return binding.note;
}

function getMarkerName(marker: TimelineMarker): string {
  return marker.label.trim() || t('Marker');
}

export function getMarkerTargetLabel(marker: TimelineMarker): string {
  return t('{marker} at {time}', { marker: getMarkerName(marker), time: formatMarkerTime(marker.time) });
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
      targetLabel: t('Global Transport'),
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
      targetName: getMarkerName(marker),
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
        actionLabel: t('Trigger Slot'),
        targetLabel: getSlotTargetLabel(slotIndex, slotTargets),
        behaviorLabel: t('Trigger this slot on its layer'),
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
      actionLabel: t('Set Parameter'),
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
