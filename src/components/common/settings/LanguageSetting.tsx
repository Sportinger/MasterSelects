import { useCallback, useState, type ChangeEvent } from 'react';
import {
  DEFAULT_LANGUAGE,
  LANGUAGES,
  getLanguage,
  getLanguageLoadFailure,
  readLanguageChoice,
  resolveLanguage,
  storeLanguageChoice,
  t,
  type LanguageChoice,
} from '../../../i18n';
import { reloadForAppUpdate } from '../../../services/appUpdate/reloadForAppUpdate';

const CHOICES: readonly LanguageChoice[] = ['auto', ...LANGUAGES.map(language => language.id)];
const isChoice = (value: string): value is LanguageChoice => (CHOICES as readonly string[]).includes(value);

/**
 * The language of the interface: one language, or the language of the browser. A change that leads to
 * another language saves the project and reloads the editor, because the texts are read once at the start
 * (src/i18n/index.ts). The stored setting is taken back when the reload does not happen.
 */
export function LanguageSetting() {
  const [shown, setShown] = useState<LanguageChoice>(() => readLanguageChoice() ?? DEFAULT_LANGUAGE);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const loadFailure = getLanguageLoadFailure();

  const handleChange = useCallback(async (event: ChangeEvent<HTMLSelectElement>) => {
    const next = event.target.value;
    const previous = shown;
    if (!isChoice(next) || next === previous || busy) return;
    if (!storeLanguageChoice(next)) {
      setNote(t('The browser does not let this page store settings, so the language cannot be changed.'));
      return;
    }
    setShown(next);
    // The same language as now (for example Automatic in a German browser while German is shown): nothing to load.
    if (resolveLanguage(next) === getLanguage()) { setNote(null); return; }
    setBusy(true);
    setNote(t('Saving the project, then reloading…'));
    const outcome = await reloadForAppUpdate();
    if (outcome.status === 'reloading') return;
    storeLanguageChoice(previous);
    setShown(previous);
    setBusy(false);
    setNote(
      outcome.status === 'export-running'
        ? t('An export is running. Change the language when it has finished.')
        : outcome.status === 'save-failed' ? outcome.message : null,
    );
  }, [busy, shown]);

  return (
    <div className="settings-group">
      <div className="settings-group-title">{t('Language')}</div>

      <label className="settings-row">
        <span className="settings-label">{t('Language of the interface')}</span>
        <select value={shown} onChange={handleChange} disabled={busy} className="settings-select">
          <option value="auto">{t('Automatic (language of the browser)')}</option>
          {LANGUAGES.map(language => (
            <option key={language.id} value={language.id}>{language.name}</option>
          ))}
        </select>
      </label>
      <p className="settings-hint" role="status">
        {note ?? t('A change saves the project and reloads the editor. Texts without a translation stay English.')}
      </p>
      {loadFailure && (
        <p className="settings-hint" role="alert">
          {t('The texts of the chosen language could not be loaded, so English is shown: {reason}', { reason: loadFailure })}
        </p>
      )}
    </div>
  );
}
