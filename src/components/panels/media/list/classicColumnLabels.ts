import type { MediaClassicColumnId } from './types';
import { t } from '../../../../i18n';

export const MEDIA_CLASSIC_COLUMN_LABELS: Record<MediaClassicColumnId, string> = {
  label: '\u25cf',
  name: t('Name'),
  badges: t('Status'),
  duration: t('Duration'),
  resolution: t('Resolution'),
  fps: t('FPS'),
  container: t('Container'),
  codec: t('Codec'),
  audio: t('Audio'),
  bitrate: t('Bitrate'),
  size: t('Size'),
};
