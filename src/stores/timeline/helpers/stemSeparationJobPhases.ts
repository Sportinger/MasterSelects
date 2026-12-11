import type { ClipStemSeparationJobPhase } from '../types';
import { t } from '../../../i18n';

export const ACTIVE_STEM_JOB_PHASES = new Set<ClipStemSeparationJobPhase>([
  'queued',
  'preparing',
  'downloading-model',
  'loading-model',
  'separating',
  'storing',
]);

export function isActiveStemJobPhase(
  phase: ClipStemSeparationJobPhase | null | undefined,
): phase is ClipStemSeparationJobPhase {
  return !!phase && ACTIVE_STEM_JOB_PHASES.has(phase);
}

export function formatStemJobPhase(phase: string): string {
  switch (phase) {
    case 'queued':
      return t('Queued');
    case 'preparing':
      return t('Preparing audio');
    case 'downloading-model':
      return t('Downloading stem model');
    case 'loading-model':
      return t('Loading stem model');
    case 'separating':
      return t('Separating stems');
    case 'storing':
      return t('Storing stems');
    default:
      return t('Stem separation');
  }
}
