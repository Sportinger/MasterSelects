// The language of the interface. Use `t('Text')` for every text a person reads; see docs/Features/Languages.md.
//
// The catalog of the chosen language is loaded here with a top-level await, so every module that imports
// `t` runs after it: `t()` is a plain synchronous function and also works in constants at module level.
// The price: a change of language reloads the page (`LanguageSetting.tsx`).

import { createTranslator, fillText, type Catalog, type TextParams } from './catalog';
import { CATALOG_LOADERS } from './catalogs';
import { DEFAULT_LANGUAGE, readLanguageChoice, resolveLanguage, type LanguageId } from './languages';

interface ActiveLanguage {
  language: LanguageId;
  catalog: Catalog | null;
  /** Set when the chosen language could not be loaded and English is shown instead. */
  failure: string | null;
}

const page = (globalThis as { document?: { documentElement?: { lang: string } } }).document;

async function loadActiveLanguage(): Promise<ActiveLanguage> {
  // A worker has no page and no stored setting. It gets English at once: a real wait at the top of a worker
  // module could lose the worker's first messages. Texts made in a worker are translated with `t(text)` where
  // the interface shows them.
  if (!page) return { language: DEFAULT_LANGUAGE, catalog: null, failure: null };
  const chosen = resolveLanguage(readLanguageChoice());
  const load = CATALOG_LOADERS[chosen];
  if (!load) return { language: chosen, catalog: null, failure: null };
  try {
    return { language: chosen, catalog: (await load()).default, failure: null };
  } catch (error) {
    const failure = error instanceof Error ? error.message : String(error);
    console.warn(`[i18n] The texts for "${chosen}" could not be loaded; showing English.`, error);
    return { language: DEFAULT_LANGUAGE, catalog: null, failure };
  }
}

const active = await loadActiveLanguage();
const translator = createTranslator(active.language, active.catalog);

// A test or a worker shim may provide a partial `document`.
if (page?.documentElement) page.documentElement.lang = active.language;

export const t = translator.t;
export const tx = translator.tx;
export const plural = translator.plural;

export { msg, msgx } from './mark';

/** The language the interface shows now. */
export const getLanguage = (): LanguageId => active.language;

/** Why the chosen language is not shown, or null. */
export const getLanguageLoadFailure = (): string | null => active.failure;

/** Texts shown in English because the current language has no translation for them yet. */
export const getMissingTranslations = (): string[] => translator.missing();

/** A number in the notation of the current language: 46,522 in English, 46.522 in German. */
export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(active.language, options).format(value);
}

export { fillText, type TextParams };
export {
  LANGUAGES, DEFAULT_LANGUAGE, isLanguageId, readChosenLanguage, readLanguageChoice, resolveLanguage, storeLanguageChoice,
  type LanguageChoice, type LanguageId,
} from './languages';
