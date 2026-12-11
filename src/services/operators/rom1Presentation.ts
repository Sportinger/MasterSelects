import type { EffectPresentationPlan } from './effectPresentationPlans';
import { msg } from '../../i18n';

const octaves = (make: (index: number, name: string) => Array<[string, string]>) =>
  Object.fromEntries(Array.from({ length: 4 }, (_, index) => make(index, `Octave ${index + 1}`)).flat());

/** Folders and port labels of the Rom1 recipe (rom1EffectGraph.ts), in pipeline order. */
export function rom1PresentationPlan(type: string): EffectPresentationPlan | undefined {
  if (type !== 'rom1') return undefined;
  return {
    labels: { scale: msg('Noise Scale (Density, Detail)'), octaves: msg('Noise Octaves (4 layers)'), sum: msg('Octave Sum (currents)'),
      drift: msg('Drift per Frame (Strength, Speed, Gain X/Y)'), edges: msg('Frame Edge Fade'), read: msg('Premultiplied Reads'),
      lift: msg('Wet Mix & Gain Lift'), trail: msg('Trail (fade, keep brighter)'), finish: msg('Opacity Mix & Straight Alpha') },
    portLabels: {
      'safe-density': msg('Density (> 0)'), 'safe-detail': msg('Detail (> 0)'), 'density-uv': msg('UV × Density'), 'noise-uv': msg('Noise Position'),
      ...octaves((index, name) => [[`octave-${index}-point`, `${name} Position`], [`octave-${index}-time`, `${name} Time`],
        [`octave-${index}-noise`, `${name} Noise (0 to 1)`], [`octave-${index}-centered`, `${name} Flow (−1 to 1)`],
        [`octave-${index}-weighted`, `${name} Flow × Weight`], [`octave-${index}-n1-result`, `${name} Noise X`], [`octave-${index}-n1-point`, `${name} Noise X Read`],
        [`octave-${index}-n1-point-offset`, `${name} Time Shift (× 0.071, 0.113)`], [`octave-${index}-noise2`, `${name} Noise × 2`],
        [`octave-${index}-n2-result`, `${name} Noise Y`], [`sum-${index}`, index === 3 ? msg('Flow Sum') : `Flow Sum (${index + 1})`],
        [`normalizer-${index}`, index === 3 ? msg('Weight Sum') : `Weight Sum (${index + 1})`]]),
      ...Object.fromEntries([1, 2, 3].flatMap(index => [[`amplitude-${index}`, `Octave ${index + 1} Weight`], [`frequency-${index}`, `Octave ${index + 1} Scale`]])),
      'offset-base': msg('Currents (−1 to 1)'), 'normalizer-vec2': msg('Weight Sum (x, y)'), 'sum-zero': msg('Zero Flow'),
      'noise-gain': msg('Speed (> 0)'), 'negative-gain-y': msg('− Gain Y'), 'gain-vector': msg('Drift Direction'), 'gain-strength': msg('Direction × Strength'),
      'gain-scale': msg('Direction × Strength × 0.005'), 'gain-noise': msg('Drift Scale'), offset: msg('Drift'), 'warped-uv': msg('Drifted Position'),
      'feedback-uv': msg('Read Position (in frame)'), 'zero-vec2': '(0, 0)', 'one-vec2': '(1, 1)',
      'one-minus-x': '1 − x', 'one-minus-y': '1 − y', 'edge-x': msg('Distance to Side'), 'edge-y': msg('Distance to Top or Bottom'), edge: msg('Distance to Edge'),
      'edge-mask': msg('Edge Fade'),
      'source-alpha-components:w': msg('Picture Alpha'), 'wet-alpha-components:w': msg('Drifted Alpha'), 'feedback-alpha-components:w': msg('Last Frame Alpha'),
      'feedback-alpha-masked': msg('Last Frame Alpha (faded at edges)'), 'source-premultiplied': msg('Picture (premultiplied)'),
      'wet-premultiplied': msg('Drifted Picture (premultiplied)'), 'feedback-premultiplied': msg('Last Frame (premultiplied)'),
      'safe-gain': msg('Gain (≥ 0)'), 'gain-knee': msg('Gain Lift'), 'gain-rgb': msg('Gain Lift (RGB)'), 'alpha-gain': msg('Lift × Alpha'),
      'wet-mix': msg('Wet Picture'), 'lifted-raw': msg('Wet Picture + Lift'), lifted: msg('Lifted Picture'),
      'trail-clamped': msg('Trail (kept in range)'), advected: msg('Faded Trail'), 'trail-fade-floor': msg('Fade Floor (3/4 step)'), 'trail-faded-by': msg('Fade by Trail'), 'trail-shortfall': msg('Missing Fade'), 'trail-faded': msg('Faded Trail (at least a step)'), 'trail-alpha-faded-by': msg('Alpha Fade by Trail'), 'trail-alpha-shortfall': msg('Missing Alpha Fade'), 'trail-alpha-faded': msg('Faded Trail Alpha (at least a step)'), 'feedback-alpha-decayed': msg('Faded Trail Alpha'), 'water-rgb': msg('Smoke'), 'water-alpha-max': msg('Brighter Alpha'), 'water-alpha': msg('Smoke Alpha'),
      'opacity-clamp': msg('Opacity (0 to 1)'), mixed: msg('Mixed (premultiplied)'), 'mixed-alpha': msg('Mixed Alpha'), 'mixed-alpha-safe': msg('Mixed Alpha (> 0)'),
      straight: msg('Straight Colour'), 'straight-clamped': msg('Straight Colour (0 to 1)'), 'water-value': msg('Smoke (RGBA)'), 'result:image': msg('Rom1'),
    },
    // Edited graphs and the recipe saved before 2026-10-22 reuse some ids for other values.
    portLabelsApply: graph => graph.nodes.some(node => node.id === 'feedback-premultiplied'),
    stage: ({ id }) => /^(safe-density|safe-detail|density-uv|noise-uv)$/.test(id) ? 'scale'
      : /^(octave-|amplitude-|frequency-)/.test(id) ? 'octaves'
        : /^(sum-|normalizer-|offset-base$)/.test(id) ? 'sum'
          : /^(noise-gain|negative-gain-y|gain-vector|gain-strength|gain-scale|gain-noise|offset|warped-uv|zero-vec2|one-vec2|feedback-uv)$/.test(id) ? 'drift'
            : /^(warped-parts|one-minus-[xy]|edge-[xy]|edge|edge-mask)$/.test(id) ? 'edges'
              : /^(source|wet-source|feedback-sample|source-split|wet-split|feedback-split|(source|wet|feedback)-alpha-(vec4|components)|feedback-alpha-masked|(source|wet|feedback)-premultiplied)$/.test(id) ? 'read'
                : /^(wet-mix|alpha-gain|lifted-raw|lifted|safe-gain|gain-rgb|gain-knee.*)$/.test(id) ? 'lift'
                  : /^(trail-.*|advected|water-rgb|feedback-alpha-decayed|water-alpha-max|water-alpha)$/.test(id) ? 'trail' : 'finish',
  };
}
