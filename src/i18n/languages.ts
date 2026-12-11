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

/** What the person set: one language, or `auto` to follow the language of the browser. */
export type LanguageChoice = LanguageId | 'auto';

const isLanguageChoice = (value: unknown): value is LanguageChoice => value === 'auto' || isLanguageId(value);

/** The stored setting, or null when the person never set one (also in workers and on the server). */
export function readLanguageChoice(): LanguageChoice | null {
  try {
    const stored = globalThis.localStorage?.getItem(LANGUAGE_STORAGE_KEY);
    return isLanguageChoice(stored) ? stored : null;
  } catch {
    return null; // storage blocked by the browser
  }
}

/** The first language of the browser that the interface has (`de-AT` counts as `de`), or null. */
export function browserLanguage(preferred: readonly string[] = globalThis.navigator?.languages ?? []): LanguageId | null {
  for (const tag of preferred) {
    const base = tag.toLowerCase().split('-')[0];
    if (isLanguageId(base)) return base;
  }
  return null;
}

/** The language a setting leads to. Without a setting the interface is English. */
export function resolveLanguage(choice: LanguageChoice | null, preferred?: readonly string[]): LanguageId {
  if (choice === 'auto') return browserLanguage(preferred) ?? DEFAULT_LANGUAGE;
  return choice ?? DEFAULT_LANGUAGE;
}

/** The language the person's setting leads to, or null when they never set one. */
export function readChosenLanguage(): LanguageId | null {
  const choice = readLanguageChoice();
  return choice ? resolveLanguage(choice) : null;
}

/** Returns false when the browser refuses to store it; the setting would then be lost on the reload. */
export function storeLanguageChoice(choice: LanguageChoice): boolean {
  try {
    globalThis.localStorage.setItem(LANGUAGE_STORAGE_KEY, choice);
    return true;
  } catch {
    return false;
  }
}
