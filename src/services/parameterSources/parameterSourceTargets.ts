import type { TimelineClip } from '../../types/timeline';
import { isColorGradeNode, parseColorProperty, RUNTIME_COLOR_PARAM_DEFS } from '../../types/colorCorrection';
import { HUE_SHIFT_PARAMS } from '../../effects/color/remainingColorParams';
import type { EffectParam } from '../../effects/types';
import { effectParamDisplay, type ParamDisplay } from '../../effects/paramDisplay';
import { GAUSSIAN_BLUR_PARAMS } from '../../effects/blur/gaussian/params';
import { slitScanParams } from '../../effects/time/slit-scan/parameters';
import { graphParameterTargets } from './graphParameterTargets';
import { isTransformParameterPath, transformParameterTargets } from './transformParameterTargets';
import { STICK_FIGURE_EFFECT_TYPE, stickFigureParameterTargets } from './stickFigureParameterTargets';
import { effectParamLabelContext } from './effectParamLabelContext';

export interface ParameterSourceTarget {
  path: string;
  label: string;
  group: string;
  value: number;
  defaultValue: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  hardMin?: number;
  hardMax?: number;
  /** Display only: rows show value × display.scale with its suffix (Hue Shift: turns as degrees). */
  display?: ParamDisplay;
  /** Cyclic value (Hue Shift): min/max are only the slider; typed values are never limited. */
  wraps?: boolean;
  /** Context of a label with two meanings: show it with tx(labelContext, label). */
  labelContext?: string;
}

export type ParameterSourceClip = Pick<TimelineClip, 'effects' | 'colorCorrection' | 'nodeGraph' | 'startTime'>
  & Partial<Pick<TimelineClip, 'transitionSourceMap' | 'id' | 'transform'>>;

interface CachedTargets {
  effects: ParameterSourceClip['effects'];
  colorCorrection: ParameterSourceClip['colorCorrection'];
  transform: ParameterSourceClip['transform'];
  targets: readonly ParameterSourceTarget[];
}
// Inspector rows ask for targets in store selectors, which run on every playhead tick; an effect with
// an operator graph (Analog Signal Lab) compiles that graph to list its targets. The targets depend only
// on the clip's transform, colour grade and effects, so each version of them is listed once.
const targetCache = new WeakMap<ParameterSourceClip, CachedTargets>();

/** Explicit consumer capabilities, not a promise that every numeric property is drivable. */
export function parameterSourceTargets(clip: ParameterSourceClip): ParameterSourceTarget[] {
  const cached = targetCache.get(clip);
  if (cached && cached.effects === clip.effects && cached.colorCorrection === clip.colorCorrection && cached.transform === clip.transform) {
    return cached.targets as ParameterSourceTarget[];
  }
  // Frozen, because every caller shares the cached list.
  const targets = Object.freeze(listParameterSourceTargets(clip).map((target) => {
    const labelContext = target.labelContext ?? effectParamLabelContext(clip.effects, target.path);
    return labelContext ? { ...target, labelContext } : target;
  }));
  targetCache.set(clip, { effects: clip.effects, colorCorrection: clip.colorCorrection, transform: clip.transform, targets });
  return targets as ParameterSourceTarget[];
}

function listParameterSourceTargets(clip: ParameterSourceClip): ParameterSourceTarget[] {
  const targets: ParameterSourceTarget[] = transformParameterTargets(clip.transform);
  for (const version of clip.colorCorrection?.versions ?? []) {
    for (const node of version.nodes.filter(isColorGradeNode)) {
      for (const def of RUNTIME_COLOR_PARAM_DEFS) {
        const stored = node.params[def.key];
        targets.push({ ...def, path: `color.${version.id}.${node.id}.${def.key}`,
          group: `Color ${version.name} / ${node.name}`, value: typeof stored === 'number' ? stored : def.defaultValue,
          unit: def.key === 'hue' ? 'degrees' : def.key === 'exposure' ? 'stops' : 'number' });
      }
    }
  }
  for (const effect of clip.effects) {
    if (effect.type === 'slit-scan') {
      for (const name of ['delay', 'mapAmount', 'mapNoiseAmount']) {
        const def = slitScanParams[name], stored = effect.params[name];
        targets.push({ path: `effect.${effect.id}.${name}`, label: def.label, group: effect.name,
          value: typeof stored === 'number' ? stored : Number(def.default), defaultValue: Number(def.default),
          min: def.min!, max: def.max!, hardMin: def.min!, hardMax: def.max!, step: def.step!,
          unit: name === 'delay' ? 'seconds' : 'number' });
      }
      continue;
    }
    if (effect.type === STICK_FIGURE_EFFECT_TYPE) {
      targets.push(...stickFigureParameterTargets(effect));
      continue;
    }
    targets.push(...graphParameterTargets(effect));
    const entry = effect.type === 'hue-shift' ? { name: 'shift', def: HUE_SHIFT_PARAMS.shift, unit: 'turns' }
      : effect.type === 'gaussian-blur' ? { name: 'radius', def: GAUSSIAN_BLUR_PARAMS.radius, unit: 'pixels' } : undefined;
    if (!entry) continue;
    const { name, unit } = entry, def: EffectParam = entry.def;
    const stored = effect.params[name];
    targets.push({ path: `effect.${effect.id}.${name}`, label: def.label, group: effect.name,
      value: typeof stored === 'number' ? stored : Number(def.default), defaultValue: Number(def.default),
      min: def.min ?? 0, max: def.max ?? 1, step: def.step ?? 0.01, unit,
      ...(def.displayScale || def.displayUnit ? { display: effectParamDisplay(def, typeof stored === 'number' ? stored : Number(def.default)) } : {}),
      ...(def.wraps ? { wraps: true } : {}),
      ...(effect.type === 'gaussian-blur' ? { hardMin: 0 } : {}) });
  }
  return targets;
}

export function getParameterSourceTarget(clip: ParameterSourceClip, property: string): ParameterSourceTarget | undefined {
  if (!parseColorProperty(property) && !property.startsWith('effect.') && !isTransformParameterPath(property)) return undefined;
  return parameterSourceTargets(clip).find(target => target.path === property);
}

export function isParameterNodeDriven(clip: ParameterSourceClip, property: string): boolean {
  const binding = clip.nodeGraph?.parameterSources?.targets[property];
  return Boolean(binding?.source && binding.enabled !== false);
}
