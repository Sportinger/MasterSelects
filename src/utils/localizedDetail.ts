// A message that is data and text at once: the English sentence goes to logs, tool results and saved state, while
// the interface shows the same sentence in its language. The template rides along under a symbol, so JSON (tool
// results, saved projects) keeps only the English text. After a reload the symbol is gone and the English is shown.

import { fillText, formatNumber, t } from '../i18n';

/** A number with fixed decimals, a name the user gave (shown as is), or an English name marked with msg(). */
export type LocalizedDetailParam = { value: number; digits: number } | { name: string } | { label: string };

export interface LocalizedDetailText {
  /** English template marked with msg(), with {placeholders}. */
  text: string;
  params: Record<string, LocalizedDetailParam>;
}

export const LOCALIZED_DETAIL: unique symbol = Symbol('localizedDetail');

export interface LocalizedDetailCarrier {
  [LOCALIZED_DETAIL]?: LocalizedDetailText;
}

/** The English sentence, written exactly like the template literal it replaces (fixed decimals, no grouping). */
export function englishDetail(text: string, params: Record<string, LocalizedDetailParam> = {}): string {
  return fillText(text, Object.fromEntries(Object.entries(params).map(([key, param]) => [key,
    'value' in param ? param.value.toFixed(param.digits) : 'name' in param ? param.name : param.label])));
}

/** `{ [field]: English, [LOCALIZED_DETAIL]: template }`, to spread into the message object. */
export function localizedDetail<Field extends string>(
  field: Field, text: string, params: Record<string, LocalizedDetailParam> = {},
): Record<Field, string> & Required<LocalizedDetailCarrier> {
  return { [field]: englishDetail(text, params), [LOCALIZED_DETAIL]: { text, params } } as Record<Field, string> & Required<LocalizedDetailCarrier>;
}

/** The message in the interface language; `fallback` (the English field) is translated as a whole if it has no template. */
export function describeLocalizedDetail(carrier: object, fallback: string): string {
  const detail = (carrier as LocalizedDetailCarrier)[LOCALIZED_DETAIL];
  if (!detail) return t(fallback);
  return t(detail.text, Object.fromEntries(Object.entries(detail.params).map(([key, param]) => [key,
    'value' in param
      ? formatNumber(param.value, { minimumFractionDigits: param.digits, maximumFractionDigits: param.digits, useGrouping: false })
      : 'name' in param ? param.name : t(param.label)])));
}

// For fields that hold only a string (progress messages in store state): the English sentence is stored, and its
// template is remembered here for this session. Bounded, so long runs with changing numbers do not grow it.
const rememberedTemplates = new Map<string, LocalizedDetailText>();
const REMEMBERED_LIMIT = 200;

/** The English sentence; describeLocalizedText() shows it in the interface language during this session. */
export function localizedText(text: string, params: Record<string, LocalizedDetailParam> = {}): string {
  const english = englishDetail(text, params);
  rememberedTemplates.delete(english);
  rememberedTemplates.set(english, { text, params });
  if (rememberedTemplates.size > REMEMBERED_LIMIT) rememberedTemplates.delete(rememberedTemplates.keys().next().value!);
  return english;
}

/** A stored English message in the interface language: its remembered template, or the whole text via t(). */
export function describeLocalizedText(english: string): string {
  const detail = rememberedTemplates.get(english);
  return detail ? describeLocalizedDetail({ [LOCALIZED_DETAIL]: detail }, english) : t(english);
}
