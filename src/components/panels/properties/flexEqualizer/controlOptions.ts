import type {
  AudioEqAnalyzerMode,
  AudioEqBandType,
  AudioEqPresetKind,
} from '../../../../engine/audio/eq/AudioEqTypes';
import { t, tx } from '../../../../i18n';

export const BAND_TYPE_OPTIONS: Array<{ value: AudioEqBandType; label: string }> = [
  { value: 'bell', label: t('Bell') },
  { value: 'low-shelf', label: t('Low Shelf') },
  { value: 'high-shelf', label: t('High Shelf') },
  { value: 'low-cut', label: t('Low Cut') },
  { value: 'high-cut', label: t('High Cut') },
  { value: 'notch', label: t('Notch') },
  { value: 'band-pass', label: t('Band Pass') },
  { value: 'tilt-shelf', label: tx('EQ band type', 'Tilt') },
  { value: 'all-pass', label: t('All Pass') },
];

export const PRESET_OPTIONS: Array<{ value: AudioEqPresetKind; label: string }> = [
  { value: '3-band', label: '3' },
  { value: '10-band-graphic', label: '10' },
  { value: 'parametric', label: t('Param') },
  { value: 'mastering', label: t('Master') },
  { value: 'custom', label: t('Custom') },
];

export const ANALYZER_VIEW_OPTIONS: Array<{ value: AudioEqAnalyzerMode; label: string }> = [
  { value: 'pre', label: t('Source') },
  { value: 'post', label: t('EQ') },
  { value: 'pre-post', label: t('Both') },
];
