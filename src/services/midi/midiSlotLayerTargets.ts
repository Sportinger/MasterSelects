// MIDI targets of the Slot Grid layers: the opacity of each live layer A-D and the
// master opacity of all live layers (docs/Features/Slot-Grid.md, "MIDI for layers").
// They are parameter bindings with a reserved clip id, so MIDI Learn, the MIDI
// Mapping panel, invert, range and damping work as for any other parameter.

import { useMediaStore } from '../../stores/mediaStore';
import type { MIDIParameterBinding, MIDIParameterTarget } from '../../types/midi';

export const SLOT_LAYER_MIDI_CLIP_ID = '__slot-layers__';
const LAYER_OPACITY_PATTERN = /^layer\.(master|[0-3])\.opacity$/u;

export type SlotLayerMIDITarget = number | 'master';

export function getSlotLayerOpacityProperty(layer: SlotLayerMIDITarget): string {
  return `layer.${layer}.opacity`;
}

export function parseSlotLayerOpacityProperty(property: string): SlotLayerMIDITarget | null {
  const match = LAYER_OPACITY_PATTERN.exec(property);
  if (!match) return null;
  return match[1] === 'master' ? 'master' : Number(match[1]);
}

export function isSlotLayerMIDIBinding(binding: Pick<MIDIParameterBinding, 'clipId'>): boolean {
  return binding.clipId === SLOT_LAYER_MIDI_CLIP_ID;
}

function getLayerLabel(layer: SlotLayerMIDITarget): string {
  return layer === 'master' ? 'Slot Grid master opacity' : `Layer ${String.fromCharCode(65 + layer)} opacity`;
}

export function readSlotLayerOpacity(layer: SlotLayerMIDITarget): number {
  const state = useMediaStore.getState();
  return layer === 'master' ? state.masterLayerOpacity ?? 1 : state.layerOpacities[layer] ?? 1;
}

/** MIDI Learn target of a layer opacity slider (or the master slider). */
export function createSlotLayerOpacityTarget(layer: SlotLayerMIDITarget): MIDIParameterTarget {
  return {
    clipId: SLOT_LAYER_MIDI_CLIP_ID,
    property: getSlotLayerOpacityProperty(layer),
    label: getLayerLabel(layer),
    min: 0,
    max: 1,
    currentValue: readSlotLayerOpacity(layer),
  };
}

/** Apply one MIDI value to a layer target; false when the property is no layer target. */
export function applySlotLayerMIDIValue(property: string, value: number): boolean {
  const layer = parseSlotLayerOpacityProperty(property);
  if (layer === null) return false;
  const state = useMediaStore.getState();
  if (layer === 'master') state.setMasterLayerOpacity(value);
  else state.setLayerOpacity(layer, value);
  return true;
}
