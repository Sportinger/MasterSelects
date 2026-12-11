import { readChosenLanguage } from '../../../i18n/languages';

export type LegalLang = 'de' | 'en';

/**
 * The language chosen in the settings; without a choice German for German browsers, English otherwise.
 * Shared by the legal dialog and checkout consent.
 */
export function detectLegalLang(): LegalLang {
  const chosen = readChosenLanguage();
  if (chosen) return chosen === 'de' ? 'de' : 'en';
  if (typeof navigator === 'undefined') return 'en';
  const language = navigator.language?.toLowerCase() ?? '';
  return language.startsWith('de') ? 'de' : 'en';
}
