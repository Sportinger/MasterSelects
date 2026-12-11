import type { OperatorDefinition } from '../../types/operatorGraph';
import { msg } from '../../i18n';

/**
 * Presentation taxonomy for operator nodes (see docs/ongoing/Node-Taxonomy-Plan.md).
 * Menus are filtered by the owning graph first (image, 3D, splat, audio); these
 * categories are the shared vocabulary inside every graph. IDs never change here.
 */
export const NODE_CATEGORIES = [
  { id: 'inputs', label: msg('Inputs') },
  { id: 'values', label: msg('Values & Time') },
  { id: 'math', label: msg('Math') },
  { id: 'logic', label: msg('Logic & Switch') },
  { id: 'vector', label: msg('Vector & Convert') },
  { id: 'color', label: msg('Color & Mask') },
  { id: 'coordinates', label: msg('Coordinates & Lens') },
  { id: 'sampling', label: msg('Sampling & Filter') },
  { id: 'time', label: msg('Time & Motion') },
  { id: 'patterns', label: msg('Patterns & Fields') },
  { id: 'text', label: msg('Text & Glyph') },
  { id: 'signal', label: msg('Analog Signal') },
  { id: 'geometry', label: msg('Geometry') },
  { id: 'splat-transform', label: msg('Splat Transform') },
  { id: 'splat-attributes', label: msg('Splat Attributes') },
  { id: 'splat-crop', label: msg('Crop & Fade') },
  { id: 'shading', label: msg('Shading') },
  { id: 'particles', label: msg('Particles') },
  { id: 'forces', label: msg('Forces & Physics') },
  { id: 'tracking', label: msg('Tracking & Depth') },
  { id: 'output', label: msg('Output & Render') },
] as const;
export type NodeCategoryId = typeof NODE_CATEGORIES[number]['id'];
export type NodeVisibility = 'public' | 'advanced' | 'internal';

const EXACT: Record<string, NodeCategoryId> = {
  'image.frame': 'inputs', 'image.normalized-uv': 'inputs', 'image.resolution': 'inputs', 'image.named-input': 'inputs',
  'media.source': 'inputs', 'audio.input': 'inputs', 'splat.source': 'inputs', 'geometry.source': 'inputs',
  'geometry.position': 'inputs', 'geometry.curve-info': 'inputs', 'geometry.clip-time': 'inputs', 'weave.pattern': 'geometry',
  'geometry.motion-time': 'time',
  'image.timeline-time': 'values', 'math.constant': 'values', 'signal.sine-gain.scalar': 'values',
  'convert.degrees-to-radians.scalar': 'math',
  'convert.rgb-to-hsv': 'color', 'convert.hsv-to-rgb': 'color', 'convert.rgb-to-oklch': 'color', 'convert.oklch-to-rgb': 'color', 'image.mask-overlay': 'color', 'image.luminance': 'color',
  'image.rgb-split': 'vector', 'image.rgb-combine': 'vector',
  'color.sobel-magnitude': 'sampling', 'field.sobel': 'sampling', 'image.sample': 'sampling', 'image.load-pixel-clamped': 'sampling',
  'image.materialize': 'sampling', 'image.resource-input': 'sampling', 'image.segment-sort-luma': 'sampling', 'image.segment-sort-axis': 'sampling', 'image.quadtree-partition': 'sampling',
  'image.sample-history': 'time', 'image.frame-history': 'time', 'image.temporal-smooth': 'time', 'image.temporal-smooth.scalar': 'time',
  'image.temporal-history': 'time', 'image.source-motion': 'time', 'image.optical-flow': 'time', 'image.motion-consistency': 'time',
  'image.directional-smooth': 'time', 'field.motion': 'time',
  'color.rgb-stripe-mask': 'patterns', 'geometry.voronoi-seeds': 'patterns', 'geometry.jump-flood': 'patterns',
  'geometry.marching-squares-topology': 'patterns', 'field.read-nearest-seed': 'patterns',
  'data.decode-byte-pixel': 'signal', 'source.memory-window': 'signal',
  'scene.mesh': 'geometry',
  'source.face-landmarks': 'tracking', 'source.saved-depth': 'tracking', 'surface.hybrid': 'tracking',
  'image.output': 'output', 'audio.output': 'output', 'scene.output': 'output', 'scene.render': 'output',
  'scene.transform': 'output', 'scene.clip-transform': 'output',
  'splat.limit': 'splat-transform', 'splat.scale': 'splat-transform', 'splat.rotate': 'splat-transform',
  'splat.color': 'splat-attributes', 'splat.noise': 'splat-attributes', 'splat.select': 'splat-attributes', 'splat.merge': 'splat-attributes',
  'splat.camera-fade': 'splat-crop', 'splat.sphere-crop': 'splat-crop',
  'splat.particles': 'particles', 'splat.conveyor': 'splat-transform', 'splat.release': 'particles', 'splat.falloff-box': 'splat-crop', 'splat.ring-bend': 'splat-transform', 'splat.particle-system': 'particles', 'splat.gravity': 'forces', 'splat.drag': 'forces', 'splat.turbulence': 'forces',
  'simulation.image-particles': 'particles', 'simulation.particle-release': 'particles', 'simulation.particle-motion': 'particles', 'simulation.rope': 'forces',
  'splat.surface': 'output', 'splat.render': 'output', 'splat.clean-surface': 'output', 'splat.ray-field': 'output', 'splat.mesh-overlay': 'output',
  // Flocking swarm graph.
  'flock.emitter': 'particles', 'flock.merge-spawn': 'particles', 'flock.simulation': 'particles', 'flock.rules': 'particles',
  'flock.cruise': 'particles', 'flock.cluster': 'particles', 'flock.compose': 'particles',
  'flock.attractor': 'forces', 'flock.vortex': 'forces', 'flock.turbulence': 'forces', 'flock.curl-flow': 'forces', 'flock.home': 'forces', 'flock.fluid': 'forces', 'flock.drag': 'forces', 'flock.wind': 'forces',
  'flock.path': 'forces', 'flock.follow-path': 'forces', 'flock.obstacle': 'forces', 'flock.boundary': 'forces',
  'flock.value': 'values', 'flock.oscillator': 'values', 'flock.time': 'values', 'flock.math': 'math', 'flock.remap': 'math',
  'flock.audio': 'inputs', 'flock.palette': 'color', 'flock.trails': 'output', 'flock.output': 'output',
};
const PREFIX: ReadonlyArray<[string, NodeCategoryId]> = [
  ['values.', 'values'], ['math.', 'math'], ['compare.', 'logic'], ['logic.', 'logic'], ['select.', 'logic'], ['control.select.', 'logic'],
  ['vector.', 'vector'], ['convert.', 'vector'], ['color.', 'color'],
  ['coordinates.', 'coordinates'], ['optics.', 'coordinates'], ['fisheye.', 'coordinates'],
  ['sampling.', 'sampling'], ['image.kernel', 'sampling'], ['image.derivative.', 'sampling'],
  ['image.sequence', 'time'], ['feedback.', 'time'], ['motion.', 'time'],
  ['noise.', 'patterns'], ['pattern.', 'patterns'], ['field.', 'patterns'], ['glyph.', 'text'], ['analog.', 'signal'],
  ['geometry.', 'geometry'], ['material.', 'shading'], ['texture.', 'shading'], ['camera.', 'shading'], ['light.', 'shading'],
  ['forces.', 'forces'], ['collision.', 'forces'], ['simulation.', 'particles'],
  ['tracking.', 'tracking'], ['depth.', 'tracking'], ['render.', 'output'],
  ['flock.select-', 'logic'], ['flock.render-', 'output'],
];

/** Explicit category, or undefined for an unmapped operator (a catalog test keeps this exhaustive). */
export function operatorCategoryId(operator: Pick<OperatorDefinition, 'id'>): NodeCategoryId | undefined {
  return EXACT[operator.id] ?? PREFIX.find(([prefix]) => operator.id.startsWith(prefix))?.[1];
}
export function nodeCategoryLabel(id: NodeCategoryId | undefined): string {
  return NODE_CATEGORIES.find(category => category.id === id)?.label ?? msg('Other');
}
export const operatorCategoryLabel = (operator: Pick<OperatorDefinition, 'id'>) => nodeCategoryLabel(operatorCategoryId(operator));

/** Building parts of one effect or compiler-near tools: shown only with "Advanced nodes". */
const ADVANCED = new Set([
  'fisheye.aa', 'fisheye.edges', 'fisheye.resolve', 'fisheye.jitter-pattern', 'fisheye.lens-coordinates', 'fisheye.projection-model',
  'fisheye.radius-curve', 'fisheye.edge-coordinates', 'fisheye.edge-coverage', 'fisheye.channel-resolve', 'fisheye.sample-average',
  'sampling.texel-offset', 'sampling.gaussian-weight', 'sampling.normalize-rgba', 'sampling.bounded-count', 'color.sobel-magnitude',
  'color.rgb-stripe-mask', 'signal.sine-gain.scalar', 'feedback.decay-max-rgba', 'glyph.atlas-alpha',
  'coordinates.restore-lens.vec2', 'coordinates.divide-x.vec2', 'image.materialize', 'image.load-pixel-clamped',
  'image.kernel-index', 'image.kernel-grid-reduce', 'image.kernel-rect-reduce',
  'image.sequence-index', 'image.sequence-blend', 'image.sequence-reduce',
  'image.derivative.auto.scalar', 'image.derivative.fine.scalar', 'image.derivative.coarse.scalar',
]);
export function operatorVisibility(operator: Pick<OperatorDefinition, 'id' | 'addable'>): NodeVisibility {
  if (!operator.addable) return 'internal';
  return ADVANCED.has(operator.id) ? 'advanced' : 'public';
}

/**
 * Families shown as one menu entry; the inspector switches the saved variant.
 * Adaptive math/vector families already resolve their variant from wiring.
 */
const MENU_FAMILIES = new Set(['values.numeric', 'control.switch', 'color.luminance', 'geometry.primitive', 'image.derivative', 'image.temporal-smooth', 'vector.reduce-min']);
const FAMILY_REPRESENTATIVE: Record<string, string> = {
  'control.switch': 'select.scalar', 'color.luminance': 'color.luminance-rec709.rgb', 'geometry.primitive': 'geometry.primitive',
  'image.derivative': 'image.derivative.auto.scalar', 'image.temporal-smooth': 'image.temporal-smooth', 'values.numeric': 'values.number',
};
export function menuFamilyKey(operator: Pick<OperatorDefinition, 'id' | 'family' | 'adaptivePorts'>): string {
  return operator.family && (operator.adaptivePorts || MENU_FAMILIES.has(operator.family)) ? operator.family : operator.id;
}

/** One entry per operation family; wiring or the inspector selects the concrete saved variant. */
export function collapseOperatorFamilies<T extends Pick<OperatorDefinition, 'id' | 'family' | 'adaptivePorts' | 'variant'>>(operators: readonly T[]): T[] {
  const families = new Map<string, T>();
  for (const operator of operators) {
    const key = menuFamilyKey(operator), current = families.get(key);
    const preferred = FAMILY_REPRESENTATIVE[key];
    if (!current || (preferred ? operator.id === preferred : operator.variant === 'scalar' && current.variant !== 'scalar')) families.set(key, operator);
  }
  return [...families.values()];
}

const VARIANT_LABELS: Record<string, string> = {
  float: msg('Float'), integer: msg('Integer'), scalar: msg('Value'), rgb: msg('RGB'), image: msg('Image'), vec2: msg('Vector 2'), vec3: msg('Vector 3'), vec4: msg('Vector 4'),
  'rec601-rgb': msg('Rec.601 (RGB)'), 'rec709-rgb': msg('Rec.709 (RGB)'), 'rec709-image': msg('Rec.709 (Image)'),
  value: msg('Value'), 'value-lazy': msg('Value (lazy)'), vector: msg('Vector 2'), box: msg('Box'), sphere: msg('Sphere'), cylinder: msg('Cylinder'),
  auto: msg('Automatic'), fine: msg('Fine'), coarse: msg('Coarse'),
};
/** Families whose variants are algorithms rather than component counts. */
const FAMILY_VARIANT_LABELS: Record<string, Record<string, string>> = {
  'noise.hash2d': { vec2: msg('Sine'), pcg: msg('Integer (PCG)') },
};
export function operatorVariantLabel(operator: Pick<OperatorDefinition, 'variant'> & Partial<Pick<OperatorDefinition, 'family'>>): string {
  const variant = operator.variant ?? '';
  return FAMILY_VARIANT_LABELS[operator.family ?? '']?.[variant] ?? VARIANT_LABELS[variant]
    ?? variant.replace(/-/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());
}
/** Inspector row label for a family's variant choice. */
export function operatorFamilyChoiceLabel(family: string | undefined): string {
  return family === 'values.numeric' ? msg('Type') : family === 'geometry.primitive' ? msg('Shape') : family === 'color.luminance' ? msg('Standard')
    : family === 'control.switch' ? msg('Switches') : family === 'image.derivative' ? msg('Precision') : family === 'image.temporal-smooth' ? msg('Smooths')
      : family === 'noise.hash2d' ? msg('Algorithm') : msg('Components');
}

export interface OperatorMenuGroup<T> { id: NodeCategoryId | 'other'; label: string; entries: T[] }
/** Groups a graph's addable operators by category in catalog order, collapsing families. */
export function groupOperatorMenu<T extends OperatorDefinition>(operators: readonly T[], options: { advanced?: boolean } = {}): OperatorMenuGroup<T>[] {
  const visible = collapseOperatorFamilies(operators.filter(operator => {
    const visibility = operatorVisibility(operator);
    return visibility === 'public' || (options.advanced && visibility === 'advanced');
  }));
  const groups: OperatorMenuGroup<T>[] = NODE_CATEGORIES.map(category => ({ id: category.id, label: category.label, entries: [] as T[] }));
  const other: OperatorMenuGroup<T> = { id: 'other', label: msg('Other'), entries: [] };
  for (const operator of visible) {
    const id = operatorCategoryId(operator);
    (groups.find(group => group.id === id) ?? other).entries.push(operator);
  }
  for (const group of [...groups, other]) group.entries = group.entries.toSorted((a, b) => a.label.localeCompare(b.label));
  return [...groups, other].filter(group => group.entries.length > 0);
}

const CARD_LABELS: Record<NodeCategoryId, string> = {
  inputs: msg('Input'), values: msg('Value'), math: msg('Math'), logic: msg('Logic'), vector: msg('Vector'), color: msg('Color'), coordinates: msg('Coordinates'),
  sampling: msg('Sampling'), time: msg('Time'), patterns: msg('Pattern'), text: msg('Glyph'), signal: msg('Analog Signal'), geometry: msg('Geometry'),
  'splat-transform': msg('Splat'), 'splat-attributes': msg('Splat'), 'splat-crop': msg('Splat'), shading: msg('Shading'), particles: msg('Particles'), forces: msg('Force'),
  tracking: msg('Tracking'), output: msg('Output'),
};
/** The badge of a node group: one whole text per category, so each translates on its own. */
const CARD_GROUP_LABELS: Record<NodeCategoryId, string> = {
  inputs: msg('Input Group'), values: msg('Value Group'), math: msg('Math Group'), logic: msg('Logic Group'), vector: msg('Vector Group'),
  color: msg('Color Group'), coordinates: msg('Coordinates Group'), sampling: msg('Sampling Group'), time: msg('Time Group'),
  patterns: msg('Pattern Group'), text: msg('Glyph Group'), signal: msg('Analog Signal Group'), geometry: msg('Geometry Group'),
  'splat-transform': msg('Splat Group'), 'splat-attributes': msg('Splat Group'), 'splat-crop': msg('Splat Group'), shading: msg('Shading Group'),
  particles: msg('Particles Group'), forces: msg('Force Group'), tracking: msg('Tracking Group'), output: msg('Output Group'),
};
/** Short type badge for node cards; node groups say so. */
export function operatorCardLabel(operator: Pick<OperatorDefinition, 'id' | 'composition'>): string {
  const category = operatorCategoryId(operator);
  if (operator.composition) return category ? CARD_GROUP_LABELS[category] : msg('Node Group');
  return category ? CARD_LABELS[category] : msg('Node');
}
