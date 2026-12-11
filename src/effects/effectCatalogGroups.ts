import { msg } from '../i18n';
/**
 * Presentation groups for the video effect catalog, ordered as shown in pickers
 * and menus. Effect `category` stays an internal registry field; these groups
 * sort by look (docs/ongoing/Node-Taxonomy-Plan.md, section 5).
 */
export const EFFECT_GROUPS = [
  { id: 'color', label: msg('Color & Tone'), effects: ['brightness', 'contrast', 'exposure', 'levels', 'saturation', 'vibrance', 'temperature', 'hue-shift', 'invert', 'posterize', 'threshold'] },
  { id: 'blur', label: msg('Blur & Sharpen'), effects: ['box-blur', 'gaussian-blur', 'motion-blur', 'radial-blur', 'zoom-blur', 'sharpen'] },
  { id: 'stylize', label: msg('Light & Stylize'), effects: ['glow', 'sheen', 'vignette', 'edge-detect', 'acuarela', 'rom1'] },
  { id: 'generate', label: msg('Generate'), effects: ['color-wheel', 'perspective-grid', 'stick-figure'] },
  { id: 'distort', label: msg('Lens & Distort'), effects: ['transform', 'lens-correction', 'guided-perspective', 'ai-edge-fill', 'fisheye', 'bulge', 'twirl', 'wave', 'kaleidoscope', 'mirror', 'rgb-split', 'crystal', 'glass-dispersion', 'film-prism', 'holo'] },
  { id: 'pixel', label: msg('Pixel & Mosaic'), effects: ['pixelate', 'block-mosaic', 'blockify', 'quadtree-zoom', 'scatter-mosaic', 'pixel-poster', 'pixel-sort', 'voronoi'] },
  { id: 'print', label: msg('Print & Halftone'), effects: ['halftone', 'pattern-halftone', 'dither', 'dither-studio', 'riso', 'riso-glow', 'paper-print', 'tone-geometry'] },
  { id: 'lines', label: msg('Lines & Engraving'), effects: ['crosshatch', 'vector-tiling', 'contour', 'contour-map', 'outline', 'wave-lines', 'drift-lines'] },
  { id: 'textile', label: msg('Textile & Craft'), effects: ['embroidery', 'kilim', 'cross-stitch', 'stitch-poster'] },
  { id: 'text', label: msg('Text & Glyph'), effects: ['ascii', 'ascii-ghost', 'glyph-matrix', 'symbol-matrix', 'retro-matrix', 'matrix', 'grid-glyph', 'number-field', 'pixel-code', 'word-mosaic', 'inscribe', 'dither-text', 'data-hatch', 'pixel-dither', 'contour-type', 'brand-generator', 'capsule-cloud', 'ui-collage'] },
  { id: 'analog', label: msg('Analog & Glitch'), effects: ['analog-signal-lab', 'crt-screen', 'scanlines', 'grain', 'glitch', 'glitch-grid', 'block-dissolve', 'block-silhouette', 'data-hud', 'pixel-sort-bands', 'block-cloud', 'flow-mosh', 'ribbon-scan', 'memory-leak'] },
  { id: 'keying', label: msg('Keying'), effects: ['chroma-key'] },
  { id: 'time', label: msg('Time'), effects: ['slit-scan', 'time-stack', 'kinetic-trace'] },
  { id: 'tracking', label: msg('Tracking & Overlays'), effects: ['face-cables', 'hand-particles', 'hud-tracker', 'cctv', 'subject', 'tracked-scene', 'stardust', 'rain-reveal'] },
  { id: 'scene', label: msg('3D & Particles'), effects: ['mesh-morph', 'projector-light', 'voxel-relief', 'splat-exploration', 'bricks', 'pixel-particle-disintegrate', 'flocking', 'weave'] },
] as const;
export type EffectGroupId = typeof EFFECT_GROUPS[number]['id'];

const GROUP_OF = new Map<string, typeof EFFECT_GROUPS[number]>(EFFECT_GROUPS.flatMap(group => group.effects.map(id => [id, group] as const)));
export function effectGroup(effectId: string): { id: EffectGroupId | 'other'; label: string } {
  const group = GROUP_OF.get(effectId);
  return group ? { id: group.id, label: group.label } : { id: 'other', label: msg('Other') };
}

/**
 * Looks rendered by one shared engine. They are "styles" of each other: the inspector can switch
 * between them in place (services/effects/effectStyles.ts).
 */
const ENGINES: Record<string, readonly string[]> = {
  'two-tone-pattern': ['drift-lines', 'glitch-grid', 'riso-glow', 'scatter-mosaic', 'crt-screen', 'crystal', 'film-prism', 'glass-dispersion', 'glitch', 'holo', 'ribbon-scan', 'wave-lines', 'bricks', 'embroidery', 'outline',
    'cross-stitch', 'dither', 'halftone', 'paper-print', 'pixel-poster', 'riso', 'contour-map', 'crosshatch', 'kilim', 'vector-tiling',
    'dither-studio', 'pattern-halftone', 'tone-geometry'],
  'glyph-mosaic': ['ascii', 'brand-generator', 'grid-glyph', 'inscribe', 'number-field', 'pixel-code', 'stitch-poster', 'word-mosaic', 'contour-type',
    'capsule-cloud', 'data-hatch', 'dither-text', 'glyph-matrix', 'matrix', 'pixel-dither', 'retro-matrix', 'symbol-matrix', 'ui-collage'],
  'tracking-overlay': ['cctv', 'hud-tracker', 'rain-reveal', 'stardust', 'tracked-scene'],
};
const ENGINE_OF = new Map(Object.entries(ENGINES).flatMap(([engine, ids]) => ids.map(id => [id, engine] as const)));
export function effectEngine(effectId: string): string | undefined { return ENGINE_OF.get(effectId); }
export function effectEngineMembers(engine: string): readonly string[] { return ENGINES[engine] ?? []; }

/** Kept for saved projects and reachable as a style of its engine, but not offered as a new effect.
 * (Rom1 was hidden while it was a style of Acuarela; since Acuarela became a watercolour, Rom1 is the
 * only watery-smoke look and is offered again.) */
export const EFFECTS_HIDDEN_FROM_CATALOG: ReadonlySet<string> = new Set<string>();
