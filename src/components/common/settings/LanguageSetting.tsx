import { useCallback, useState, type ChangeEvent } from 'react';
import {
  LANGUAGES,
  getLanguage,
  getLanguageLoadFailure,
  isLanguageId,
  storeChosenLanguage,
  t,
  type LanguageId,
} from '../../../i18n';
import { reloadForAppUpdate } from '../../../services/appUpdate/reloadForAppUpdate';

/**
 * The language of the interface. A change saves the project and reloads the editor, because the texts are
 * read once at the start (src/i18n/index.ts). The stored choice is taken back when the reload does not happen.
 */
export function LanguageSetting() {
  const [shown, setShown] = useState<LanguageId>(getLanguage());
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const loadFailure = getLanguageLoadFailure();

  const handleChange = useCallback(async (event: ChangeEvent<HTMLSelectElement>) => {
    const next = event.target.value;
    const previous = getLanguage();
    if (!isLanguageId(next) || next === previous || busy) return;
    if (!storeChosenLanguage(next)) {
      setNote(t('The browser does not let this page store settings, so the language cannot be changed.'));
      return;
    }
    setShown(next);
    setBusy(true);
    setNote(t('Saving the project, then reloading…'));
    const outcome = await reloadForAppUpdate();
    if (outcome.status === 'reloading') return;
    storeChosenLanguage(previous);
    setShown(previous);
    setBusy(false);
    setNote(
      outcome.status === 'export-running'
        ? t('An export is running. Change the language when it has finished.')
        : outcome.status === 'save-failed' ? outcome.message : null,
    );
  }, [busy]);

  return (
    <div className="settings-group">
      <div className="settings-group-title">{t('Language')}</div>

      <label className="settings-row">
        <span className="settings-label">{t('Language of the interface')}</span>
        <select value={shown} onChange={handleChange} disabled={busy} className="settings-select">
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
