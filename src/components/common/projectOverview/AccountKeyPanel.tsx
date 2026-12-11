import { useState, type FormEvent } from 'react';
import { PASSPHRASE_MIN_CHARS } from '../../../services/account/accountKeyCrypto';
import type { AccountKeyState } from '../../../services/account/accountKey';
import { t } from '../../../i18n';

interface AccountKeyPanelProps {
  state: AccountKeyState;
  /** Set a passphrase (first, anew, or after forgetting it). */
  onSet(passphrase: string): Promise<void>;
  onUnlock(passphrase: string): Promise<void>;
  onClose(): void;
}

/**
 * The passphrase of the account key, inside the project overview (docs/Features/Project-Overview.md, Account key).
 * Unlocking asks once per device; setting asks twice and says what forgetting it costs.
 */
export function AccountKeyPanel({ state, onSet, onUnlock, onClose }: AccountKeyPanelProps) {
  // A locked device can still set a new passphrase, after a clear warning.
  const [mode, setMode] = useState<'unlock' | 'set'>(state === 'locked' ? 'unlock' : 'set');
  const [passphrase, setPassphrase] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const setting = mode === 'set';
  const tooShort = setting && passphrase.length < PASSPHRASE_MIN_CHARS;
  const mismatch = setting && repeat.length > 0 && repeat !== passphrase;
  const ready = passphrase.length > 0 && !tooShort && (!setting || repeat === passphrase) && !busy;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      await (setting ? onSet(passphrase) : onUnlock(passphrase));
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? t(caught.message) : t('That did not work. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="project-overview-key" onSubmit={event => void submit(event)}>
      <p className="project-overview-key-text">
        {setting
          ? t('Your passphrase shows the names of your shared projects on every device you sign in on. MasterSelects cannot read it.')
          : t('Enter your passphrase once to see your shared projects with their names on this device.')}
      </p>
      <input
        aria-label={t('Passphrase')}
        autoComplete={setting ? 'new-password' : 'current-password'}
        autoFocus
        className="project-overview-key-field"
        disabled={busy}
        onChange={event => setPassphrase(event.target.value)}
        placeholder={t('Passphrase')}
        type="password"
        value={passphrase}
      />
      {setting && (
        <input
          aria-label={t('Repeat the passphrase')}
          autoComplete="new-password"
          className="project-overview-key-field"
          disabled={busy}
          onChange={event => setRepeat(event.target.value)}
          placeholder={t('Repeat the passphrase')}
          type="password"
          value={repeat}
        />
      )}
      {setting && (
        <p className="project-overview-key-warning">
          {state === 'locked'
            ? t('A new passphrase on this device loses the names and room keys kept in your account so far. Your projects on your devices stay.')
            : t('Forgot it? Set a new one on a device that is still unlocked. Otherwise the names and room keys in this overview are lost; the projects on your devices stay.')}
        </p>
      )}
      {(error || (tooShort && passphrase.length > 0) || mismatch) && (
        <p className="project-overview-key-error" role="alert">
          {error ?? (mismatch ? t('The two passphrases differ.') : t('At least {count} characters.', { count: PASSPHRASE_MIN_CHARS }))}
        </p>
      )}
      <div className="project-overview-key-actions">
        {state === 'locked' && (
          <button className="project-overview-key-link" onClick={() => { setMode(setting ? 'unlock' : 'set'); setError(null); }} onPointerUp={event => event.currentTarget.blur()} type="button">
            {setting ? t('Enter my passphrase') : t('Forgot it?')}
          </button>
        )}
        <button className="project-overview-key-secondary" onClick={onClose} onPointerUp={event => event.currentTarget.blur()} type="button">{t('Cancel')}</button>
        <button className="project-overview-key-primary" disabled={!ready} onPointerUp={event => event.currentTarget.blur()} type="submit">
          {busy ? t('One moment…') : setting ? t('Set passphrase') : t('Unlock')}
        </button>
      </div>
    </form>
  );
}
