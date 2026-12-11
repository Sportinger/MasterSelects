// Sub pages of the phone Settings sheet: leave a note, diagnostics, cache reset with a confirmation
// that names exactly what goes, and the desktop settings pages shown as they are.
import { Suspense, lazy, useEffect, useState, type ComponentType } from 'react';
import { PhoneSheet } from '../sheets/PhoneSheet';
import { usePhoneRuntime } from '../runtime/PhoneRuntimeContext';
import { Logger } from '../../../services/logger';
import { submitSupportNote } from '../../../services/supportNoteService';
import { projectFileService } from '../../../services/project/ProjectFileService';
import { saveCurrentProject } from '../../../services/projectSync';
import { getActiveRepositorySession } from '../../../services/project/repository/lifecycle/editorRepositoryLifecycle';
import { clearAllCacheAndReloadConfirmed } from '../../common/toolbar/cacheActions';
import { blurTappedControl, PhoneStatusLine, usePhoneStatus } from '../library/phoneListUi';
import { collectPhoneDiagnostics, formatPhoneDiagnostics, type PhoneDiagnostics } from './phoneAppInfo';
import { PHONE_SETTINGS_TEST_IDS as IDS } from './phoneSettingsTestIds';
import { formatPhoneProjectLoads } from './phoneProjectLoads';
import { PhoneRecentLoads } from './PhoneRecentLoads';
import { usePhoneProjectLoads } from './usePhoneProjectLoads';
import '../../common/settings/SettingsDialog.css';
import { t } from '../../../i18n';

const log = Logger.create('PhoneSettings');

interface PageProps { onBack: () => void }

export function PhoneLeaveNotePage({ onBack }: PageProps) {
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const { status, report } = usePhoneStatus();
  const send = async () => {
    const text = message.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await submitSupportNote(text);
      setSent(true);
      setMessage('');
      report({ ok: true, message: t('Thanks, your note was sent.') });
    } catch (error) {
      log.warn('Support note failed', error);
      // The draft stays so a second try needs no retyping.
      report({ ok: false, message: t('Not sent: {error}. Your text is still here; try again.', { error: error instanceof Error ? error.message : String(error) }) });
    } finally {
      setSending(false);
    }
  };
  return (
    <PhoneSheet title={t('Leave a note')} height="tall" onCancel={onBack} cancelLabel={sent ? t('Back') : t('Cancel')}
      onDone={() => void send()} doneLabel={sending ? t('Sending…') : t('Send')} doneDisabled={sending || message.trim().length === 0}>
      <div className="phone-lib" onPointerUpCapture={blurTappedControl}>
        <p className="phone-lib__note">{t('Tell the developer what works, what does not, or what you miss. Nothing is sent until you tap Send.')}</p>
        <textarea className="phone-lib__textarea" data-testid={IDS.noteInput} value={message} maxLength={4000} aria-label={t('Your note')}
          onChange={(event) => setMessage(event.target.value)} />
        <PhoneStatusLine status={status} testId={IDS.status} />
        <button type="button" className="phone-lib__button phone-lib__button--wide phone-lib__button--primary" data-testid={IDS.noteSend}
          aria-disabled={sending || message.trim().length === 0} onClick={() => void send()}>
          {sending ? t('Sending…') : t('Send')}
        </button>
      </div>
    </PhoneSheet>
  );
}

export function PhoneDiagnosticsPage({ onBack }: PageProps) {
  const { status: runtime } = usePhoneRuntime();
  const [diagnostics, setDiagnostics] = useState<PhoneDiagnostics | null>(null);
  const { status, report } = usePhoneStatus();
  const loads = usePhoneProjectLoads();
  useEffect(() => {
    let alive = true;
    void collectPhoneDiagnostics(runtime).then((next) => { if (alive) setDiagnostics(next); });
    return () => { alive = false; };
  }, [runtime]);
  const copy = async () => {
    if (!diagnostics) return;
    try {
      await navigator.clipboard.writeText([formatPhoneDiagnostics(diagnostics), ...formatPhoneProjectLoads(loads)].join('\n'));
      report({ ok: true, message: t('Copied. Paste it into your note or issue.') });
    } catch {
      report({ ok: false, message: t('Copying is not allowed here. Select the text and copy it by hand.') });
    }
  };
  return (
    <PhoneSheet title={t('Diagnostics')} height="tall" onCancel={onBack} cancelLabel={t('Back')}>
      <div className="phone-lib" onPointerUpCapture={blurTappedControl}>
        {diagnostics ? (
          <dl className="phone-lib__info" data-testid={IDS.diagnosticsRows}>
            {diagnostics.shown.map(([label, value]) => (
              <div key={label} style={{ display: 'contents' }}><dt>{label}</dt><dd>{value}</dd></div>
            ))}
          </dl>
        ) : <p className="phone-lib__note">{t('Collecting…')}</p>}
        {diagnostics && diagnostics.errors.length > 0 && (
          <>
            <h3 className="phone-lib__section">{t('Recent errors')}</h3>
            <ul className="phone-lib__usage">{diagnostics.errors.map((line, index) => <li key={index}>{line}</li>)}</ul>
          </>
        )}
        <PhoneRecentLoads rows={loads} />
        <p className="phone-lib__note">{t('Addresses, keys and long ids are removed. Nothing leaves your phone unless you share it.')}</p>
        <PhoneStatusLine status={status} testId={IDS.status} />
        <button type="button" className="phone-lib__button phone-lib__button--wide" data-testid={IDS.diagnosticsCopy} onClick={() => void copy()}>
          {t('Copy report')}
        </button>
      </div>
    </PhoneSheet>
  );
}

export function PhoneCacheResetPage({ onBack }: PageProps) {
  const [busy, setBusy] = useState(false);
  const { status, report } = usePhoneStatus();
  const reset = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const writable = getActiveRepositorySession()?.opening.writable !== false;
      if (projectFileService.isProjectOpen() && writable && !await saveCurrentProject({ source: 'manual' })) {
        report({ ok: false, message: t('The project could not be saved first, so nothing was cleared.') });
        setBusy(false);
        return;
      }
      await clearAllCacheAndReloadConfirmed();
    } catch (error) {
      log.error('Cache reset failed', error);
      report({ ok: false, message: t('The reset did not finish: {error}.', { error: error instanceof Error ? error.message : String(error) }) });
      setBusy(false);
    }
  };
  return (
    <PhoneSheet title={t('Reset caches')} height="tall" onCancel={onBack}>
      <div className="phone-lib" onPointerUpCapture={blurTappedControl}>
        <p className="phone-lib__note">{t('This clears on this device:')}</p>
        <ul className="phone-lib__usage">
          <li>{t('your settings and preferences')}</li>
          <li>{t('cached thumbnails, waveforms, analyses and media copies of old projects')}</li>
          <li>{t('remembered folder access and saved integration keys')}</li>
          <li>{t('the offline copy of the app')}</li>
        </ul>
        <p className="phone-lib__note">
          {t('Kept: projects stored in this browser and in project folders. The open project is saved first, then the app reloads.')}
        </p>
        <PhoneStatusLine status={status} testId={IDS.status} />
        <button type="button" className="phone-lib__button phone-lib__button--wide phone-lib__button--danger" data-testid={IDS.cacheResetConfirm}
          aria-disabled={busy} onClick={() => void reset()}>
          {busy ? t('Saving and clearing…') : t('Clear and reload')}
        </button>
        <button type="button" className="phone-lib__button phone-lib__button--wide" data-testid={IDS.cacheResetKeep} onClick={onBack}>
          {t('Keep everything')}
        </button>
      </div>
    </PhoneSheet>
  );
}

export interface PhoneDesktopSettingsPage {
  id: string;
  title: string;
  /** Why it stays greyed on a phone; omitted when it works. */
  limit?: string;
  load?: () => Promise<ComponentType>;
}

export const PHONE_DESKTOP_SETTINGS_PAGES: readonly PhoneDesktopSettingsPage[] = [
  { id: 'general', title: t('General'), load: () => import('../../common/settings/GeneralSettings').then((m) => m.GeneralSettings) },
  { id: 'import', title: t('Import'), load: () => import('../../common/settings/ImportSettings').then((m) => m.ImportSettings) },
  { id: 'audio', title: t('Audio'), load: () => import('../../common/settings/AudioSettings').then((m) => m.AudioSettings) },
  { id: 'previews', title: t('Previews'), load: () => import('../../common/settings/PreviewsSettings').then((m) => m.PreviewsSettings) },
  { id: 'performance', title: t('Performance'), load: () => import('../../common/settings/PerformanceSettings').then((m) => m.PerformanceSettings) },
  { id: 'midi', title: t('MIDI'), load: () => import('../../common/settings/MidiSettings').then((m) => m.MidiSettings) },
  { id: 'analytics', title: t('Usage statistics'), load: () => import('../../common/settings/ProductAnalyticsSettings').then((m) => m.ProductAnalyticsSettings) },
  {
    id: 'nativeHelper', title: t('Native helper'),
    limit: t('The native helper (fast decoding, web downloads with yt-dlp, MatAnyone2, MuScriptor) is a desktop program with Python and local models; neither iPhone Safari nor the Android app can install or run it, so the phone never tries to reach it. Export the project and continue on a computer for these steps.'),
  },
];

export function PhoneDesktopSettingsView({ page, onBack }: PageProps & { page: PhoneDesktopSettingsPage }) {
  const [Content] = useState(() => (page.load ? lazy(() => page.load!().then((component) => ({ default: component }))) : null));
  return (
    <PhoneSheet title={page.title} height="tall" onCancel={onBack} cancelLabel={t('Back')}>
      <div className="phone-settings-desktop" data-testid={IDS.desktopPage} data-category={page.id}>
        <p className="phone-lib__note">{t('Changes on this page apply right away, the same as in the full editor.')}</p>
        {Content && (
          <Suspense fallback={<p className="phone-lib__note">{t('Loading…')}</p>}>
            <Content />
          </Suspense>
        )}
      </div>
    </PhoneSheet>
  );
}
