// The name of an effect control in the interface language. Definitions keep English labels (they are
// also data for tools and presets); a label with two meanings names its context (labelContext),
// marked with msgx(context, label) where it is defined.
import type { EffectParam } from '../../../effects/types';
import { t, tx } from '../../../i18n';

export function effectParamLabel(param: Pick<EffectParam, 'label' | 'labelContext'>): string {
  return param.labelContext ? tx(param.labelContext, param.label) : t(param.label);
}
