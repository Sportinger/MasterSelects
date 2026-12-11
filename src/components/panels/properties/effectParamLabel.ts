// The name of an effect control in the interface language. Definitions keep English labels (they are
// also data for tools and presets); a label with two meanings names its context (labelContext).
// The contexts are written out so the catalog tool finds their entries; add a new one here.
import type { EffectParam } from '../../../effects/types';
import { t, tx } from '../../../i18n';

export function effectParamLabel(param: Pick<EffectParam, 'label' | 'labelContext'>): string {
  if (param.labelContext === 'lamp') return tx('lamp', param.label);
  return t(param.label);
}
