// Chroma Key: screen-matte keyer with an automatic screen colour and screen subtraction.
// Rendering is owned by the editable operator graph (services/operators/chromaKeyEffectGraph.ts);
// the editor never renders shader.wgsl. It is the single-pass core of that graph with a fixed screen
// colour (no automatic estimate, no screen subtraction, no edge kernel) and documents the matte maths.

import shader from './shader.wgsl?raw';
import type { EffectDefinition, EffectPreset } from '../../types';
import {
  CHROMA_KEY_BLUE_PRIOR, CHROMA_KEY_DEFAULT_SCREEN_COLOR, CHROMA_KEY_GREEN_PRIOR, CHROMA_KEY_MAX_EDGE_PX,
  chromaKeyHexColor, chromaKeyNumbers, chromaKeyPrimaryChannel, chromaKeyScreen, chromaKeySpillMethod,
} from './keyerContract';
import { msg } from '../../../i18n';

/**
 * Practical keys for common screens. They name only matte, edge and spill values and leave Screen at
 * Green (the shared preset rule resets unnamed controls): on a blue screen choose Blue after the preset.
 */
export const CHROMA_KEY_PRESETS: readonly EffectPreset[] = [
  // Wisps of hair and see-through fabric stay: a lower Clip Black keeps faint detail, a higher Clip White keeps it soft.
  { id: 'fine-hair', name: msg('Fine Hair'), params: { clipBlack: 0.15, clipWhite: 0.95 } },
  // A solid body with a clean, slightly tightened edge, for a figure that must not show the background through it.
  { id: 'firm-figure', name: msg('Firm Figure'), params: { clipBlack: 0.4, clipWhite: 0.7, edgeShrink: 1.5, edgeSoftness: 1 } },
  // Dark corners, creases and shadows on the screen are taken out; the finest wisps go with them.
  { id: 'uneven-screen', name: msg('Uneven Screen'), params: { clipBlack: 0.5, clipWhite: 0.9, edgeShrink: 0.5 } },
  // A soft edge that melts into a projected or painted background instead of a cut-out line.
  { id: 'soft-blend', name: msg('Soft Blend'), params: { edgeShrink: 1, edgeSoftness: 3 } },
];

const RETIRED = 'Retired with the screen-matte keyer; use Clip Black and Clip White. Only Chroma Key graphs edited before the rebuild still read it.';

export const chromaKey: EffectDefinition = {
  id: 'chroma-key',
  name: msg('Chroma Key'),
  category: 'keying',

  shader,
  entryPoint: 'chromaKeyFragment',
  uniformSize: 48,

  params: {
    keyColor: {
      type: 'select',
      label: msg('Screen'),
      default: 'green',
      graphOnly: true,
      presetKeeps: true,
      options: [
        { value: 'green', label: msg('Green') },
        { value: 'blue', label: msg('Blue') },
        { value: 'custom', label: msg('Picked color') },
      ],
    },
    // graphOnly: a Chroma Key graph edited before the screen-matte rebuild does not read these; tools say so.
    screenColor: { type: 'color', label: msg('Screen color'), default: CHROMA_KEY_DEFAULT_SCREEN_COLOR, animatable: false, graphOnly: true, presetKeeps: true },
    clipBlack: { type: 'number', label: msg('Clip Black'), default: 0.3, min: 0, max: 1, step: 0.01, animatable: true, graphOnly: true },
    clipWhite: { type: 'number', label: msg('Clip White'), default: 0.85, min: 0, max: 1, step: 0.01, animatable: true, graphOnly: true },
    edgeShrink: { type: 'number', label: msg('Shrink / Grow'), default: 0, min: -CHROMA_KEY_MAX_EDGE_PX, max: CHROMA_KEY_MAX_EDGE_PX, step: 0.1, animatable: true, graphOnly: true },
    edgeSoftness: { type: 'number', label: msg('Edge Softness'), default: 0, min: 0, max: CHROMA_KEY_MAX_EDGE_PX, step: 0.1, animatable: true, graphOnly: true },
    spillSuppression: { type: 'number', label: msg('Spill Suppression'), default: 1, min: 0, max: 1, step: 0.01, animatable: true, graphOnly: true },
    spillMethod: {
      type: 'select',
      label: msg('Spill Method'),
      default: 'average',
      graphOnly: true,
      options: [{ value: 'average', label: msg('Neutral') }, { value: 'max', label: msg('Gentle (keeps yellows)') }],
    },
    view: {
      type: 'select',
      label: msg('View'),
      default: 'result',
      graphOnly: true,
      presetKeeps: true,
      options: [{ value: 'result', label: msg('Final result') }, { value: 'matte', label: msg('Matte') }],
    },
    // Animatable as before the rebuild: an edited old graph still reads them (and their keyframes); the new
    // keyer hides them, and its inspector lists stored values and keyframes as no longer used.
    tolerance: { type: 'number', label: msg('Tolerance'), default: 0.2, min: 0, max: 1, step: 0.01, animatable: true, hidden: true, deprecated: RETIRED },
    softness: { type: 'number', label: msg('Edge Softness (retired)'), default: 0.1, min: 0, max: 0.5, step: 0.01, animatable: true, hidden: true, deprecated: RETIRED },
  },

  presets: CHROMA_KEY_PRESETS,

  packUniforms: (params) => {
    const screen = chromaKeyScreen(params.keyColor);
    const color = screen === 'custom' ? chromaKeyHexColor(params.screenColor) : screen === 'blue' ? [...CHROMA_KEY_BLUE_PRIOR] : [...CHROMA_KEY_GREEN_PRIOR];
    const primary = chromaKeyPrimaryChannel(color);
    const numbers = chromaKeyNumbers(params);
    return new Float32Array([
      color[0], color[1], color[2], 0,
      primary === 0 ? 1 : 0, primary === 1 ? 1 : 0, primary === 2 ? 1 : 0, 0,
      numbers.clipBlack, numbers.clipWhite, numbers.spill, chromaKeySpillMethod(params.spillMethod) === 'max' ? 1 : 0,
    ]);
  },
};
