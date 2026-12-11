// The languages of the interface. English is the language of the source code and the fallback for every text.

export const LANGUAGES = [
  { id: 'en', name: 'English' },
  { id: 'de', name: 'Deutsch' },
] as const;

export type LanguageId = (typeof LANGUAGES)[number]['id'];

export const DEFAULT_LANGUAGE: LanguageId = 'en';

/** Kept outside the settings store: the language is read before any other module of the app runs. */
export const LANGUAGE_STORAGE_KEY = 'ms.language';

export function isLanguageId(value: unknown): value is LanguageId {
  return LANGUAGES.some(language => language.id === value);
}

/** The language the person chose, or null when they never chose one (also in workers and on the server). */
export function readChosenLanguage(): LanguageId | null {
  try {
    const stored = globalThis.localStorage?.getItem(LANGUAGE_STORAGE_KEY);
    return isLanguageId(stored) ? stored : null;
  } catch {
    return null; // storage blocked by the browser
  }
}

/** Returns false when the browser refuses to store it; the choice would then be lost on the reload. */
export function storeChosenLanguage(language: LanguageId): boolean {
  try {
    globalThis.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    return true;
  } catch {
    return false;
  }
}
