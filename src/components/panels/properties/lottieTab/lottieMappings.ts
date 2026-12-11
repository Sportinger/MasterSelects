import {
  vectorAnimationDataBindingValueToNumber,
  type VectorAnimationDataBindingProperty,
  type VectorAnimationDataBindingValue,
  type VectorAnimationStateMachineInput,
} from '../../../../types/vectorAnimation';
import { formatNumber, t } from '../../../../i18n';

export function cleanBackgroundColor(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

export function formatSeconds(seconds: number): string {
  return t('{seconds}s', { seconds: formatNumber(seconds, { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false }) });
}

export function formatInputType(input: VectorAnimationStateMachineInput): string {
  if (input.type === 'boolean') return t('Bool');
  if (input.type === 'number') return t('Number');
  if (input.type === 'string') return t('Text');
  return t('Trigger');
}

export function formatDataBindingType(property: VectorAnimationDataBindingProperty): string {
  if (property.type === 'boolean') return t('Bool');
  if (property.type === 'integer') return t('Integer');
  if (property.type === 'number') return t('Number');
  if (property.type === 'color') return t('Color');
  if (property.type === 'enum') return t('Enum');
  if (property.type === 'string') return t('Text');
  return t('Trigger');
}

export function formatDimensionValue(value: number | undefined): string {
  return value === undefined ? '' : String(value);
}

export function riveColorToHex(value: VectorAnimationDataBindingValue | undefined): string {
  const numericValue = vectorAnimationDataBindingValueToNumber(value);
  const rgb = numericValue & 0xffffff;
  return `#${rgb.toString(16).padStart(6, '0')}`;
}

export function hexToRiveColor(value: string): number {
  const normalized = /^#[0-9a-f]{6}$/i.test(value) ? value.slice(1) : '000000';
  return 0xff000000 | Number.parseInt(normalized, 16);
}
