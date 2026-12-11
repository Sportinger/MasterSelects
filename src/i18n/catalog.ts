// Translating one text: pure functions over a catalog, so they can be tested without the running app.
//
// The English text in the source code is the key. A catalog maps it to the text of one language; a text
// the catalog does not know is shown in English.

export type PluralForms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };
export type CatalogEntry = string | PluralForms;
export type Catalog = Readonly<Record<string, CatalogEntry>>;
export type TextParams = Readonly<Record<string, string | number>>;

const PLACEHOLDER = /\{(\w+)\}/g;

/** Catalog key of a text whose meaning depends on where it stands: `tx('verb', 'Open')` reads `verb|Open`. */
export const contextKey = (context: string, text: string): string => `${context}|${text}`;

/** Replaces `{name}` by its value; a placeholder without a value stays visible, so the gap is noticed. */
export function fillText(text: string, params?: TextParams): string {
  if (!params) return text;
  return text.replace(PLACEHOLDER, (whole, name: string) => (name in params ? String(params[name]) : whole));
}

/** The `{name}` placeholders of a text, sorted: source and translation must use the same ones. */
export function placeholdersOf(text: string): string[] {
  return [...new Set([...text.matchAll(PLACEHOLDER)].map(match => match[1]))].toSorted();
}

export interface Translator {
  /** The text in the current language, with `{name}` placeholders filled in. */
  t(text: string, params?: TextParams): string;
  /** Like `t` for a text that needs different translations in different places. */
  tx(context: string, text: string, params?: TextParams): string;
  /** A text with a number: `plural(n, '{count} clip', '{count} clips')`. `{count}` is filled in. */
  plural(count: number, one: string, other: string, params?: TextParams): string;
  /** Texts asked for that the catalog does not have (they were shown in English). */
  missing(): string[];
}

export function createTranslator(language: string, catalog: Catalog | null): Translator {
  const missing = new Set<string>();
  const rules = new Intl.PluralRules(catalog ? language : 'en');

  const lookup = (key: string): CatalogEntry | undefined => {
    if (!catalog) return undefined;
    const entry = catalog[key];
    if (entry === undefined) missing.add(key);
    return entry;
  };
  const single = (entry: CatalogEntry | undefined, fallback: string): string =>
    typeof entry === 'string' ? entry : entry?.other ?? fallback;

  return {
    t: (text, params) => fillText(single(lookup(text), text), params),
    tx: (context, text, params) => fillText(single(lookup(contextKey(context, text)), text), params),
    plural: (count, one, other, params) => {
      const entry = lookup(other);
      const category = rules.select(count);
      const text = entry === undefined
        ? (category === 'one' ? one : other)
        : typeof entry === 'string' ? entry : entry[category] ?? entry.other;
      return fillText(text, { ...params, count });
    },
    missing: () => [...missing].toSorted(),
  };
}
