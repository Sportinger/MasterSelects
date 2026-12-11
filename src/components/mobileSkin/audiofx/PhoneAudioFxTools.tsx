// Clean-up and AI sections of the Audio effects sheet: normalize, silence removal (the desktop
// silence cleanup: detect, then remove as edit operations), the repair suggestions and edit stack
// (desktop Properties, Edits tab), stem separation (the editor's background job with its real
// state) and speech, music and sound generation (AI Studio panel, with its own sign-in and
// credit state). Every row is reachable or greyed with its reason - nothing is left out.

import { useEffect, useRef, useState } from 'react';

import { useTimelineStore } from '../../../stores/timeline';
import { usePhoneUiStore } from '../state/phoneUiStore';
import { blurAfterPointer, PhoneSliderRow, PhoneToggleButton } from '../audio/PhoneAudioControls';
import { PHONE_SILENCE_DEFAULTS, type PhoneAudioFxCommands, type PhoneSilenceOptions } from './phoneAudioFxCommands';
import { PHONE_AUDIO_FX_TEST_IDS as IDS } from './phoneAudioFxTestIds';
import { formatNumber, plural, t } from '../../../i18n';

const ACTIVE_STEM_PHASES = new Set(['queued', 'preparing', 'downloading-model', 'loading-model', 'separating', 'storing']);

export function PhoneAudioFxCleanup({ commands, isAudioFile, onRepair, onNormalized }: {
  commands: PhoneAudioFxCommands;
  /** Silence detection reads audio clips (not a video's own sound). */
  isAudioFile: boolean;
  onRepair: () => void;
  onNormalized: (effectId: string) => void;
}) {
  const showToast = usePhoneUiStore((state) => state.showToast);
  const showUnavailable = usePhoneUiStore((state) => state.showUnavailable);
  const [options, setOptions] = useState<PhoneSilenceOptions>(PHONE_SILENCE_DEFAULTS);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const mountedRef = useRef(true);
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);

  const runSilence = async () => {
    if (running) return;
    if (!isAudioFile) {
      showUnavailable({
        actionId: 'audiofx-silence',
        label: t('Remove silence'),
        reason: t('Silence removal works on audio clips. For a video, extract its sound first (Audio, Extract audio), then select the sound clip.'),
      });
      return;
    }
    setRunning(true);
    setResult(t('Looking for silence…'));
    const outcome = await commands.removeSilence(options);
    // The sheet may have closed meanwhile: a failure must still reach the person.
    if (!mountedRef.current) { if (outcome.kind === 'failed') usePhoneUiStore.getState().showToast(outcome.message, 'error'); return; }
    setRunning(false);
    setResult(outcome.kind === 'removed'
      ? plural(outcome.count, 'Removed {count} silent part ({seconds} s).', 'Removed {count} silent parts ({seconds} s).', {
        seconds: formatNumber(outcome.seconds, { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false }),
      })
      : outcome.kind === 'none'
        ? t('No silence below {db} dB longer than {seconds} s found.', {
          db: options.thresholdDb, seconds: formatNumber(options.minSilenceSeconds, { useGrouping: false, maximumFractionDigits: 10 }),
        })
        : outcome.message);
  };

  return (
    <div className="phone-audio-section" role="tabpanel" aria-label={t('Clean up')}>
      <button type="button" className="phone-audio-big" data-testid={IDS.normalize} onPointerUp={blurAfterPointer}
        onClick={() => {
          void commands.normalize().then((id) => {
            if (id) { onNormalized(id); showToast(t('Normalized to -1 dB peak.')); } else showToast(t('Normalize could not be added.'), 'error');
          });
        }}>
        {t('Normalize (peak -1 dB)')}
      </button>

      <div className="phone-audiofx__group" role="group" aria-label={t('Remove silence')}>
        <span className="phone-audiofx__group-title">{t('Remove silence')}</span>
        <PhoneSliderRow
          id="phone-audiofx-silence"
          label={t('Below')}
          sliderValue={options.thresholdDb}
          sliderMin={-80}
          sliderMax={-20}
          sliderStep={1}
          onSlide={(value) => setOptions((current) => ({ ...current, thresholdDb: value }))}
          fieldValue={options.thresholdDb}
          fieldDecimals={0}
          fieldMin={-80}
          fieldMax={-20}
          fieldStep={1}
          fieldSuffix="dB"
          onField={(value) => setOptions((current) => ({ ...current, thresholdDb: Math.min(-20, Math.max(-80, value)) }))}
          sliderTestId={IDS.silenceThresholdSlider}
          fieldTestId={IDS.silenceThreshold}
        />
        <PhoneToggleButton pressed={options.ripple} testId={IDS.silenceRipple}
          onToggle={() => setOptions((current) => ({ ...current, ripple: !current.ripple }))}>
          {options.ripple ? t('Close gaps: on') : t('Close gaps: off')}
        </PhoneToggleButton>
        <button type="button" className="phone-audio-big" data-testid={IDS.silenceRun}
          aria-disabled={running || !isAudioFile || undefined} onPointerUp={blurAfterPointer} onClick={() => { void runSilence(); }}>
          {running ? t('Working…') : t('Find and remove silence')}
        </button>
        {result ? <p className="phone-audio-sheet__hint" data-testid={IDS.silenceResult} role="status">{result}</p> : null}
      </div>

      <button type="button" className="phone-audio-toggle" data-testid={IDS.repair} onPointerUp={blurAfterPointer} onClick={onRepair}>
        {t('Repair suggestions and edit list…')}
      </button>
    </div>
  );
}

export function PhoneAudioFxAi({ clipId, onAiStudio }: { clipId: string | null; onAiStudio: () => void }) {
  const showUnavailable = usePhoneUiStore((state) => state.showUnavailable);
  const job = useTimelineStore((state) => (clipId ? state.clipStemSeparationJobs[clipId] : undefined));
  const stems = useTimelineStore((state) => (clipId ? state.clips.find((clip) => clip.id === clipId)?.audioState?.stemSeparation?.stems.length ?? 0 : 0));
  const [startError, setStartError] = useState<string | null>(null);
  const active = Boolean(job && ACTIVE_STEM_PHASES.has(job.phase));
  const jobReason = job?.error ?? job?.message;

  const status = job
    ? job.phase === 'failed' ? t('Stem separation failed: {error}.', { error: jobReason ? t(jobReason) : t('no reason given') })
      : job.phase === 'cancelled' ? t('Stem separation was cancelled.')
        : job.phase === 'complete'
          ? (stems ? t('Stems ready ({count}). Mix them under All parameters.', { count: stems }) : t('Stems ready. Mix them under All parameters.'))
          : `${job.message ? t(job.message) : job.phase.replace(/-/g, ' ')} · ${Math.round(job.progress)} %`
    : stems > 0
      ? plural(stems, '{count} stems on this clip. Mix them under All parameters.', '{count} stems on this clip. Mix them under All parameters.')
      : t('Splits voice, drums, bass and the rest into stems. Runs on this device in the background; the first run downloads the model.');

  const start = () => {
    if (!clipId) {
      showUnavailable({ actionId: 'audiofx-stems', label: t('Separate stems'), reason: t('Select a clip with sound first.') });
      return;
    }
    if (active) return;
    setStartError(null);
    void useTimelineStore.getState().startClipStemSeparation(clipId).then((jobId) => {
      if (!jobId && !useTimelineStore.getState().clipStemSeparationJobs[clipId]) setStartError(t('The editor did not start stem separation for this clip.'));
    }).catch((error: unknown) => setStartError(t('Stem separation could not start: {error}.', { error: error instanceof Error ? error.message : String(error) })));
  };

  return (
    <div className="phone-audio-section" role="tabpanel" aria-label={t('AI audio')}>
      <div className="phone-audiofx__group" role="group" aria-label={t('Separate stems')}>
        <span className="phone-audiofx__group-title">{t('Separate stems')}</span>
        <p className="phone-audio-sheet__hint" data-testid={IDS.stemsStatus} role="status">{status}</p>
        {startError ? <p className="phone-audio-sheet__error" role="alert">{startError}</p> : null}
        {active ? (
          <button type="button" className="phone-audio-toggle" data-testid={IDS.stemsCancel} onPointerUp={blurAfterPointer}
            onClick={() => { if (clipId) useTimelineStore.getState().cancelClipStemSeparation(clipId); }}>
            {t('Cancel separation')}
          </button>
        ) : (
          <button type="button" className="phone-audio-big" data-testid={IDS.stemsRun} aria-disabled={!clipId || undefined}
            onPointerUp={blurAfterPointer} onClick={start}>
            {t('Separate stems')}
          </button>
        )}
      </div>
      <button type="button" className="phone-audio-big" data-testid={IDS.aiStudio} onPointerUp={blurAfterPointer} onClick={onAiStudio}>
        {t('Speech, music and sounds (AI Studio)…')}
      </button>
      <p className="phone-audio-sheet__hint">{t('Text to speech, AI music and sound effects run in AI Studio with your account and credits; it shows what is missing.')}</p>
    </div>
  );
}
