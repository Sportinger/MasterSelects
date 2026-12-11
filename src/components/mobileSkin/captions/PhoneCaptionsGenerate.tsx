// Generate section of the Captions sheet: the transcription provider and account state, every speech
// source of the timeline with its transcript state (transcribe, progress, error, cancel), and the
// two ways to add captions - bound to one speech clip, or automatic over the whole timeline.

import { useState } from 'react';

import { useSettingsStore } from '../../../stores/settingsStore';
import { hasHostedAiSession, useAccountStore } from '../../../stores/accountStore';
import { useTimelineStore } from '../../../stores/timeline';
import { usePhoneUiStore } from '../state/phoneUiStore';
import { blurAfterPointer } from '../audio/PhoneAudioControls';
import { middleTruncate } from '../transition/phoneMiddleTruncate';
import { PhoneChipRow } from '../transition/phoneSheetPrimitives';
import { formatPhoneCaptionTime, listPhoneSpeechSources, type PhoneSpeechSource } from './phoneCaptionModel';
import {
  cancelPhoneTranscription, PHONE_TRANSCRIPTION_PROVIDERS, phoneTranscribeBlocker, phoneTranscriptionReadiness, startPhoneTranscription, usePhoneTranscriptionReadiness,
} from './phoneTranscription';
import { PHONE_CAPTIONS_TEST_IDS as IDS } from './phoneCaptionsTestIds';
import { plural, t } from '../../../i18n';

function sourceStateText(source: PhoneSpeechSource): string {
  if (source.status === 'transcribing') {
    const percent = Math.round(source.progress);
    return source.message
      ? t('Transcribing · {percent} % · {message}', { percent, message: source.message })
      : t('Transcribing · {percent} %', { percent });
  }
  if (source.status === 'error') return t('Failed: {reason}', { reason: source.message ?? t('no reason given') });
  if (source.status === 'ready' || source.wordCount > 0) return plural(source.wordCount, '{count} words', '{count} words');
  return t('No transcript yet');
}

export function PhoneCaptionsGenerate({ onCreate, onSettings }: {
  onCreate: (input: { sourceClipId: string | null; startTime?: number; duration?: number }) => Promise<void>;
  onSettings: () => void;
}) {
  const showUnavailable = usePhoneUiStore((state) => state.showUnavailable);
  const provider = useSettingsStore((state) => state.transcriptionProvider);
  const setProvider = useSettingsStore((state) => state.setTranscriptionProvider);
  const signedIn = useAccountStore((state) => hasHostedAiSession(state.session));
  const readiness = usePhoneTranscriptionReadiness();
  const clips = useTimelineStore((state) => state.clips);
  const tracks = useTimelineStore((state) => state.tracks);
  const sources = listPhoneSpeechSources(clips, tracks);
  const [problem, setProblem] = useState<string | null>(null);
  const [queueing, setQueueing] = useState(false);
  const running = sources.some((source) => source.status === 'transcribing');
  const withWords = sources.filter((source) => source.wordCount > 0);
  const timelineEnd = clips.reduce((end, clip) => Math.max(end, clip.startTime + clip.duration), 0);

  const transcribe = async (source: PhoneSpeechSource) => {
    setProblem(null);
    const blocker = phoneTranscribeBlocker(source.clipId);
    if (blocker) {
      showUnavailable({ actionId: 'captions-transcribe', label: t('Transcribe'), reason: blocker });
      return;
    }
    const failure = await startPhoneTranscription(source.clipId);
    if (failure) setProblem(t('{name}: {problem}', { name: source.name, problem: failure }));
  };

  const transcribeAll = async () => {
    if (readiness.kind === 'needs-account') {
      showUnavailable({ actionId: 'captions-transcribe-all', label: t('Transcribe all'), reason: readiness.reason });
      return;
    }
    const pending = sources.filter((source) => source.wordCount === 0 && source.status !== 'transcribing');
    if (pending.length === 0) { setProblem(t('Every speech clip already has a transcript.')); return; }
    setQueueing(true);
    setProblem(null);
    const failures: string[] = [];
    for (const source of pending) {
      const failure = await startPhoneTranscription(source.clipId);
      if (failure) failures.push(t('{name}: {problem}', { name: source.name, problem: failure }));
    }
    setQueueing(false);
    if (failures.length > 0) setProblem(failures.join(' '));
  };

  const createFor = (source: PhoneSpeechSource) => {
    if (source.wordCount === 0) {
      showUnavailable({ actionId: 'captions-create-source', label: t('Add captions'), reason: t('{name} has no transcript yet. Transcribe it first.', { name: source.name }) });
      return;
    }
    void onCreate({ sourceClipId: source.clipId });
  };

  const createTimeline = () => {
    if (withWords.length === 0) {
      showUnavailable({ actionId: 'captions-create-timeline', label: t('Captions for the timeline'), reason: t('No clip on the timeline has a transcript yet. Transcribe at least one speech clip first.') });
      return;
    }
    const start = Math.min(...withWords.map((source) => source.startTime));
    void onCreate({ sourceClipId: null, startTime: start, duration: Math.max(0.1, timelineEnd - start) });
  };

  return (
    <div className="phone-audio-section" role="tabpanel" aria-label={t('Generate captions')}>
      <div className="phone-captions__group" role="group" aria-label={t('Transcription')}>
        <span className="phone-captions__group-title">{t('Speech to text')}</span>
        <p className="phone-audio-sheet__hint phone-captions__notice" data-testid={IDS.account} data-signed-in={signedIn} data-provider={provider} data-ready={readiness.kind === 'ready'}>
          {signedIn ? t('Signed in: hosted transcription uses your credits.') : (
            <>
              <span>{t('Not signed in: only “On this phone” works.')}</span>
              <button type="button" className="phone-inline-link" data-testid={IDS.openSettings} onPointerUp={blurAfterPointer} onClick={onSettings}>
                {t('Sign in')}
              </button>
            </>
          )}
        </p>
        <PhoneChipRow role="radiogroup" label={t('Transcription provider')}>
          {PHONE_TRANSCRIPTION_PROVIDERS.map((entry) => {
            // A provider that cannot run (hosted, signed out) is greyed. The stored one keeps its mark,
            // greyed, as in Settings (the group is never empty and nothing claims a fallback); the notice
            // and "Transcribe on this phone" say why it waits. Same rule as the transcriber's readiness.
            const locked = phoneTranscriptionReadiness(entry.id, signedIn).kind !== 'ready';
            const selected = provider === entry.id;
            return (
              <button key={entry.id} type="button" role="radio" className="phone-captions__chip" aria-checked={selected}
                aria-pressed={selected} aria-disabled={locked || undefined} data-testid={IDS.provider} data-provider={entry.id}
                data-stored={provider === entry.id || undefined}
                onPointerUp={blurAfterPointer}
                onClick={() => {
                  if (locked) {
                    showUnavailable({ actionId: `captions-provider-${entry.id}`, label: entry.label, reason: t('{note} It needs a signed-in account: Settings, Account.', { note: entry.note }) });
                    return;
                  }
                  setProvider(entry.id);
                }}>
                {entry.label}
              </button>
            );
          })}
        </PhoneChipRow>
        {readiness.kind === 'needs-account' ? (
          <button type="button" className="phone-primary-button" data-testid={IDS.useLocal} title={readiness.reason}
            onPointerUp={blurAfterPointer} onClick={() => setProvider('local')}>
            {t('Transcribe on this phone')}
          </button>
        ) : (
          <p className="phone-audio-sheet__hint">{PHONE_TRANSCRIPTION_PROVIDERS.find((entry) => entry.id === provider)?.note}</p>
        )}
      </div>

      {sources.length === 0 ? (
        <p className="phone-audio-sheet__hint" data-testid={IDS.generateNote}>{t('No video or audio clip on this timeline yet. Add media first.')}</p>
      ) : (
        <ul className="phone-audio-list" aria-label={t('Speech clips')}>
          {sources.map((source) => (
            <li key={source.clipId} className="phone-captions__source" data-testid={IDS.source} data-clip-id={source.clipId} data-transcript={source.status}>
              <span className="phone-captions__source-text">
                <span className="phone-audio-list__name" title={source.name}>{middleTruncate(source.name, 20)}</span>
                <span className="phone-audio-list__meta" data-testid={IDS.sourceState}>{t('at {time} · {state}', { time: formatPhoneCaptionTime(source.startTime), state: sourceStateText(source) })}</span>
              </span>
              <button type="button" className={`phone-captions__small${source.wordCount === 0 && !running && readiness.kind === 'ready' ? ' phone-captions__small--primary' : ''}`} data-testid={IDS.sourceTranscribe}
                aria-disabled={running || readiness.kind === 'needs-account' || undefined} onPointerUp={blurAfterPointer}
                onClick={() => { if (!running) void transcribe(source); }}>
                {source.wordCount > 0 ? t('Again') : t('Transcribe')}
              </button>
              <button type="button" className={`phone-captions__small${source.wordCount > 0 ? ' phone-captions__small--primary' : ''}`} data-testid={IDS.sourceCreate}
                aria-disabled={source.wordCount === 0 || undefined} onPointerUp={blurAfterPointer} onClick={() => createFor(source)}>
                {t('Add captions')}
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="phone-captions__row">
        <button type="button" className="phone-audio-toggle" data-testid={IDS.transcribeAll}
          aria-disabled={running || queueing || readiness.kind === 'needs-account' || sources.length === 0 || undefined}
          onPointerUp={blurAfterPointer} onClick={() => { if (!running && !queueing) void transcribeAll(); }}>
          {queueing ? t('Transcribing…') : t('Transcribe all')}
        </button>
        {running ? (
          <button type="button" className="phone-audio-toggle" data-testid={IDS.cancelTranscription} onPointerUp={blurAfterPointer}
            onClick={() => { void cancelPhoneTranscription(); }}>
            {t('Stop')}
          </button>
        ) : null}
      </div>
      {problem ? <p className="phone-audio-sheet__error" role="alert" data-testid={IDS.generateNote}>{problem}</p> : null}

      <button type="button" className="phone-audio-big" data-testid={IDS.createTimeline}
        aria-disabled={withWords.length === 0 || undefined} onPointerUp={blurAfterPointer} onClick={createTimeline}>
        {t('Add captions for the whole timeline')}
      </button>
    </div>
  );
}
