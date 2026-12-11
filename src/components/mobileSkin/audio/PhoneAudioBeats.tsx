// "Beats" tab of the Audio sheet: detect the beats of a music clip and line the clips of a video track
// up on them, with the editor's own actions. Detect runs the desktop's beat/onset analysis
// (generateBeatOnsetForClip, the same as Properties, Analysis); "Put on the beat" creates the
// desktop's beat rule (createBeatRule: clips in time order, one per beat or every 2nd/4th beat) on a
// detected beat grid or the composition tempo map. The rule lands inside the sheet's edit session
// (Done = one undo step, Cancel = gone) and stays editable in the Nodes editor ("Beat rules").

import { useMemo, useState } from 'react';

import { Logger } from '../../../services/logger';
import { createBeatRule } from '../../../services/compositionRules/beatRuleActions';
import { listBeatRuleSourceOptions } from '../../../services/compositionRules/beatRuleSource';
import { useTimelineStore } from '../../../stores/timeline';
import type { PhoneEditSession } from '../sheets/phoneEditSession';
import { usePhoneUiStore } from '../state/phoneUiStore';
import { blurAfterPointer } from './PhoneAudioControls';
import { PHONE_BEAT_STEPS, phoneBeatClipIds, phoneBeatTargetTracks, phoneDefaultBeatSource } from './phoneAudioBeatPlan';
import { PHONE_AUDIO_TEST_IDS as IDS } from './phoneAudioTestIds';
import { PhoneChipRow } from '../transition/phoneSheetPrimitives';
import { plural, t } from '../../../i18n';

const log = Logger.create('PhoneAudioBeats');

const DETECT_AFTER_DONE = t('This sheet has changes that are not kept yet. Tap Done first, then open Audio, Beats again: detecting writes the beats into the clip right away.');

const WAVEFORM_WAIT_MS = 60_000;

/** Resolves once the clip's waveform is no longer being generated (or after WAVEFORM_WAIT_MS). */
function waitForWaveform(clipId: string): Promise<void> {
  const busy = () => useTimelineStore.getState().clips.find((clip) => clip.id === clipId)?.waveformGenerating === true;
  if (!busy()) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      unsubscribe();
      log.warn('The waveform was still being generated after waiting; detecting anyway', { clipId });
      resolve();
    }, WAVEFORM_WAIT_MS);
    const unsubscribe = useTimelineStore.subscribe((state) => state.clips, () => {
      if (busy()) return;
      window.clearTimeout(timer);
      unsubscribe();
      resolve();
    });
  });
}

interface Props {
  session: PhoneEditSession;
  /** The sheet is importing or recording: nothing may start meanwhile. */
  busy: boolean;
  onBeatRules: () => void;
}

export function PhoneAudioBeats({ session, busy, onBeatRules }: Props) {
  const showUnavailable = usePhoneUiStore((state) => state.showUnavailable);
  const clips = useTimelineStore((state) => state.clips);
  const tracks = useTimelineStore((state) => state.tracks);
  const options = useMemo(() => listBeatRuleSourceOptions(clips), [clips]);
  const targets = useMemo(() => phoneBeatTargetTracks(tracks, clips), [tracks, clips]);
  const [sourceValue, setSourceValue] = useState(() => phoneDefaultBeatSource(options));
  const [trackId, setTrackId] = useState<string | null>(() => targets[0]?.id ?? null);
  const [step, setStep] = useState<(typeof PHONE_BEAT_STEPS)[number]>(1);
  const [detecting, setDetecting] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const [message, setMessage] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);

  // A detected clip changes its option value from "<id>:unanalyzed" to "<id>:source": follow it.
  const option = options.find((candidate) => candidate.value === sourceValue)
    ?? options.find((candidate) => candidate.value.split(':')[0] === sourceValue.split(':')[0] && candidate.source)
    ?? options[0];
  const target = targets.find((track) => track.id === trackId) ?? targets[0];
  const clipIds = target ? phoneBeatClipIds(clips, target.id) : [];

  const detect = (clipId: string) => {
    if (busy || detecting) return;
    if (session.changed) { showUnavailable({ actionId: IDS.beatsDetect, label: t('Detect beats'), reason: DETECT_AFTER_DONE }); return; }
    const name = clips.find((clip) => clip.id === clipId)?.name ?? t('the clip');
    setDetecting(clipId);
    setMessage({ text: t('Listening to {name}…', { name }), tone: 'info' });
    // The editor skips analysis while the clip's waveform is still being built: wait for it first.
    void waitForWaveform(clipId).then(() => useTimelineStore.getState().generateBeatOnsetForClip(clipId)).catch((error: unknown) => {
      log.error('Beat detection failed', error);
    }).then(() => {
      setDetecting(null);
      const clip = useTimelineStore.getState().clips.find((candidate) => candidate.id === clipId);
      const found = clip?.audioState?.sourceAnalysisRefs?.beatGridId ?? clip?.audioState?.processedAnalysisRefs?.beatGridId;
      if (found) {
        setSourceValue(`${clipId}:${clip?.audioState?.sourceAnalysisRefs?.beatGridId ? 'source' : 'processed'}`);
        setMessage({ text: t('Beats of {name} are ready.', { name }), tone: 'info' });
      } else {
        log.warn('Beat detection finished without a beat grid', { clipId });
        setMessage({ text: t('No beats could be detected in {name} (see the log).', { name }), tone: 'error' });
      }
    });
  };

  const place = () => {
    if (busy || placing || !option?.source || !target) return;
    const source = option.source;
    const ids = clipIds;
    setPlacing(true);
    setMessage(null);
    let outcome: Awaited<ReturnType<typeof createBeatRule>> | null = null;
    void session.apply(async () => {
      outcome = await createBeatRule({ clipIds: ids, source, params: { beatStep: step, targetTrackId: target.id }, label: 'Put on the beat' });
    }).then(() => {
      setPlacing(false);
      const result = outcome as Awaited<ReturnType<typeof createBeatRule>> | null;
      if (result?.success) {
        setMessage({
          text: plural(ids.length, '{count} clip of {track} now start on the beat. Done keeps it, Cancel undoes it.',
            '{count} clips of {track} now start on the beat. Done keeps it, Cancel undoes it.', { track: target.name }),
          tone: 'info',
        });
      } else {
        const reason = result?.conflicts.map((conflict) => t(conflict.message)).join(' ') || t('The clips could not be put on the beat (see the log).');
        log.warn('Put on the beat was refused', { conflicts: result?.conflicts });
        setMessage({ text: reason, tone: 'error' });
      }
    });
  };

  const placeReason = !target ? t('Put clips on a video track first: their clips go on the beat in time order.')
    : !option?.source ? t('Detect the beats of this clip first.')
      : detecting ? t('Wait until the beats are detected.') : null;

  return (
    <div className="phone-audio-section" role="tabpanel" aria-label={t('Beats')}>
      <span className="phone-audio-more__heading">{t('Beats from')}</span>
      <PhoneChipRow role="radiogroup" label={t('Beats from')}>
        {options.map((candidate) => (
          <button key={candidate.value} type="button" role="radio" className="phone-audio-beats__chip" aria-checked={candidate.value === option?.value}
            data-testid={IDS.beatsSource} data-value={candidate.value} onPointerUp={blurAfterPointer} onClick={() => setSourceValue(candidate.value)}>
            {candidate.source?.kind === 'tempo-map' ? t('Tempo map') : candidate.label}
          </button>
        ))}
      </PhoneChipRow>
      {option?.analysisClipId ? (
        <button type="button" className="phone-audio-big" data-testid={IDS.beatsDetect}
          aria-disabled={busy || Boolean(detecting) || session.changed || undefined}
          onPointerUp={blurAfterPointer} onClick={() => detect(option.analysisClipId!)}>
          {detecting ? t('Detecting beats…') : t('Detect beats')}
        </button>
      ) : null}

      <span className="phone-audio-more__heading">{t('Clips of')}</span>
      <PhoneChipRow role="radiogroup" label={t('Clips of')}>
        {targets.map((track) => (
          <button key={track.id} type="button" role="radio" className="phone-audio-beats__chip" aria-checked={track.id === target?.id}
            data-testid={IDS.beatsTrack} data-track-id={track.id} onPointerUp={blurAfterPointer} onClick={() => setTrackId(track.id)}>
            {track.name}
          </button>
        ))}
      </PhoneChipRow>
      <span className="phone-audio-more__heading">{t('One clip per')}</span>
      <PhoneChipRow role="radiogroup" label={t('One clip per')}>
        {PHONE_BEAT_STEPS.map((value) => (
          <button key={value} type="button" role="radio" className="phone-audio-beats__chip" aria-checked={value === step}
            data-testid={IDS.beatsStep} data-step={value} onPointerUp={blurAfterPointer} onClick={() => setStep(value)}>
            {value === 1 ? t('Beat') : plural(value, '{count} beat', '{count} beats')}
          </button>
        ))}
      </PhoneChipRow>
      <button type="button" className="phone-audio-big" data-testid={IDS.beatsPlace} aria-disabled={Boolean(placeReason) || busy || placing || undefined}
        onPointerUp={blurAfterPointer}
        onClick={() => {
          if (placeReason) { showUnavailable({ actionId: IDS.beatsPlace, label: t('Put on the beat'), reason: placeReason }); return; }
          place();
        }}>
        {placing ? t('Placing…')
          : clipIds.length > 0 ? plural(clipIds.length, 'Put {count} clip on the beat', 'Put {count} clips on the beat') : t('Put clips on the beat')}
      </button>
      {message ? (
        <p className={message.tone === 'error' ? 'phone-audio-sheet__error' : 'phone-audio-sheet__hint'} role="status" data-testid={IDS.beatsMessage}>{message.text}</p>
      ) : null}
      <button type="button" className="phone-audio-toggle" data-testid={IDS.beatsRules} onPointerUp={blurAfterPointer} onClick={onBeatRules}>
        {t('Beat rules in the Nodes editor…')}
      </button>
    </div>
  );
}
