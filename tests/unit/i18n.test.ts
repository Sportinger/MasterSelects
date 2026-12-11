// The language system (src/i18n): translating one text, numbers, missing texts and the stored choice.
import { afterEach, describe, expect, it } from 'vitest';
import { contextKey, createTranslator, fillText, placeholdersOf, type Catalog } from '../../src/i18n/catalog';
import {
  LANGUAGE_STORAGE_KEY, browserLanguage, isLanguageId, readChosenLanguage, readLanguageChoice, resolveLanguage, storeLanguageChoice,
} from '../../src/i18n/languages';
import { detectLegalLang } from '../../src/components/common/legal/legalLang';

const german: Catalog = {
  'Cancel': 'Abbrechen',
  '{plan} plan activated': 'Plan {plan} aktiviert',
  '{count} clips': { one: '{count} Clip', other: '{count} Clips' },
  [contextKey('verb', 'Open')]: 'Öffnen',
  [contextKey('state', 'Open')]: 'Offen',
};

describe('translating a text', () => {
  it('shows the English source text when no catalog is loaded', () => {
    const { t, tx, plural, missing } = createTranslator('en', null);
    expect(t('Cancel')).toBe('Cancel');
    expect(t('{plan} plan activated', { plan: 'Starter' })).toBe('Starter plan activated');
    expect(tx('verb', 'Open')).toBe('Open');
    expect(plural(1, '{count} clip', '{count} clips')).toBe('1 clip');
    expect(plural(3, '{count} clip', '{count} clips')).toBe('3 clips');
    expect(missing()).toEqual([]);
  });

  it('takes the text of the catalog and fills the placeholders', () => {
    const { t, tx, plural } = createTranslator('de', german);
    expect(t('Cancel')).toBe('Abbrechen');
    expect(t('{plan} plan activated', { plan: 'Starter' })).toBe('Plan Starter aktiviert');
    expect(tx('verb', 'Open')).toBe('Öffnen');
    expect(tx('state', 'Open')).toBe('Offen');
    expect(plural(1, '{count} clip', '{count} clips')).toBe('1 Clip');
    expect(plural(0, '{count} clip', '{count} clips')).toBe('0 Clips');
  });

  it('falls back to English for a text the catalog lacks and remembers it', () => {
    const { t, plural, missing } = createTranslator('de', german);
    expect(t('Export')).toBe('Export');
    expect(plural(2, '{count} track', '{count} tracks')).toBe('2 tracks');
    expect(missing()).toEqual(['Export', '{count} tracks']);
  });

  it('leaves a placeholder without a value visible', () => {
    expect(fillText('{done} of {total}', { done: 2 })).toBe('2 of {total}');
    expect(placeholdersOf('{b} and {a} and {b}')).toEqual(['a', 'b']);
  });
});

describe('the chosen language', () => {
  afterEach(() => localStorage.removeItem(LANGUAGE_STORAGE_KEY));

  it('is null until the person chooses one and ignores unknown values', () => {
    expect(readChosenLanguage()).toBeNull();
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'xx');
    expect(readChosenLanguage()).toBeNull();
    expect(isLanguageId('de')).toBe(true);
    expect(isLanguageId('xx')).toBe(false);
  });

  it('is kept and decides the language of the legal texts', () => {
    expect(storeLanguageChoice('de')).toBe(true);
    expect(readLanguageChoice()).toBe('de');
    expect(readChosenLanguage()).toBe('de');
    expect(detectLegalLang()).toBe('de');
    storeLanguageChoice('en');
    expect(detectLegalLang()).toBe('en');
  });

  it('is English without a setting and follows the browser only when set to automatic', () => {
    expect(resolveLanguage(null, ['de-DE'])).toBe('en');
    expect(resolveLanguage('auto', ['de-AT', 'en'])).toBe('de');
    expect(resolveLanguage('auto', ['fr-FR', 'de'])).toBe('de');
    expect(resolveLanguage('auto', ['fr-FR'])).toBe('en');
    expect(resolveLanguage('de', ['en-US'])).toBe('de');
    expect(browserLanguage(['ja'])).toBeNull();
    storeLanguageChoice('auto');
    expect(readLanguageChoice()).toBe('auto');
  });
});
