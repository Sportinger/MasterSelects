import { tx } from '../../../i18n';
export const ALL_FONT_WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900] as const;

export function getFontWeightLabel(weight: number): string {
  if (weight === 100) return tx('font weight', 'Thin');
  if (weight === 200) return tx('font weight', 'Extra Light');
  if (weight === 300) return tx('font weight', 'Light');
  if (weight === 400) return tx('font weight', 'Regular');
  if (weight === 500) return tx('font weight', 'Medium');
  if (weight === 600) return tx('font weight', 'Semi Bold');
  if (weight === 700) return tx('font weight', 'Bold');
  if (weight === 800) return tx('font weight', 'Extra Bold');
  if (weight === 900) return tx('font weight', 'Black');
  return `${weight}`;
}
