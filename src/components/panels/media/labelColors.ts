// AE label color palette (exported for reuse in TimelineClip)
import type { LabelColor } from '../../../stores/mediaStore/types';
import { t } from '../../../i18n';

export const LABEL_COLORS: { key: LabelColor; hex: string; name: string }[] = [
  { key: 'none', hex: 'transparent', name: t('None') },
  { key: 'red', hex: '#e2514c', name: t('Red') },
  { key: 'yellow', hex: '#dbb63b', name: t('Yellow') },
  { key: 'aqua', hex: '#4ec0c0', name: t('Aqua') },
  { key: 'pink', hex: '#d77bba', name: t('Pink') },
  { key: 'lavender', hex: '#a278c1', name: t('Lavender') },
  { key: 'peach', hex: '#e8a264', name: t('Peach') },
  { key: 'seafoam', hex: '#6bc488', name: t('Sea Foam') },
  { key: 'blue', hex: '#4a90e2', name: t('Blue') },
  { key: 'green', hex: '#6db849', name: t('Green') },
  { key: 'purple', hex: '#8b5fc7', name: t('Purple') },
  { key: 'orange', hex: '#e07934', name: t('Orange') },
  { key: 'brown', hex: '#a57249', name: t('Brown') },
  { key: 'fuchsia', hex: '#d14da1', name: t('Fuchsia') },
  { key: 'cyan', hex: '#49bce3', name: t('Cyan') },
  { key: 'tan', hex: '#c4a86c', name: t('Tan') },
];

export function getLabelHex(color?: LabelColor): string {
  if (!color || color === 'none') return 'transparent';
  return LABEL_COLORS.find(c => c.key === color)?.hex || 'transparent';
}
