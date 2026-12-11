import { getEffect } from '../../effects';
import type { Effect } from '../../types/effects';

/**
 * The context of an effect parameter's label with two meanings (Voxel Relief "Light" is a lamp, not "bright"):
 * `effect.<id>.<key>` paths read it from the effect's registered parameter, so a display can use
 * `tx(labelContext, label)`. Undefined for other paths and for labels with one meaning.
 */
export function effectParamLabelContext(effects: readonly Effect[] | undefined, path: string): string | undefined {
  const match = /^effect\.([^.]+)\.([^.]+)/.exec(path);
  if (!match) return undefined;
  const effect = effects?.find((entry) => entry.id === match[1]);
  return effect ? getEffect(effect.type)?.params[match[2]]?.labelContext : undefined;
}
