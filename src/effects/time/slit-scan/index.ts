import type { FullscreenEffectDefinition } from '../../types';
import { slitScanParamWarnings, slitScanParams } from './parameters';
import { msg } from '../../../i18n';

/** The editable Image IR group owns rendering; there is no parallel effect shader. */
export const slitScan: FullscreenEffectDefinition = {
  id: 'slit-scan', name: msg('Slit Scan'), category: 'time',
  shader: '// Rendered by the editable Slit Scan Image IR group.', entryPoint: 'slitScanFragment', uniformSize: 0,
  usesInputHistory: true, sourceTimeOwner: 'slit-scan', params: slitScanParams, packUniforms: () => null,
  paramWarnings: slitScanParamWarnings,
};
