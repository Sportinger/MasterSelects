// 'score' sheet ("Notation"): the desktop score editor (ScoreEditor, normally a detached window)
// inline for the selected score clip, plus a touch bar for everything the desktop does with the
// keyboard: letter notes, chord notes, rest, delete, pitch and octave, previous/next note and stem
// direction (the editor's own shortcut actions by name). Its toolbar keeps durations, dot,
// accidentals, articulations, triplets, ties, playback and zoom; tapping the staff enters notes.
// Without a selected score clip it lists the composition's score clips and can add one.
//
// Each note edit is its own undo step in the editor's history, exactly as in the desktop score
// window (the editor commits whole-score data per edit); the sheet therefore only has Close.

import { lazy, Suspense, useState } from 'react';

import type { PhoneSheetComponent } from '../contracts';
import { PhoneSheet } from '../sheets/PhoneSheet';
import { usePhoneUiStore } from '../state/phoneUiStore';
import { useTimelineStore } from '../../../stores/timeline';
import { Logger } from '../../../services/logger';
import { blurAfterPointer } from '../audio/PhoneAudioControls';
import { createPhoneScoreClip, findSelectedPhoneScoreClip } from './phoneScoreModel';
import { PhoneEmptyState } from '../transition/phoneSheetPrimitives';
import { PHONE_SCORE_TEST_IDS as IDS } from './phoneScoreTestIds';
import '../audio/PhoneAudioSheets.css';
import './PhoneScore.css';
import { formatNumber, t } from '../../../i18n';

const ScoreEditor = lazy(() => import('../../scoreEditor/ScoreEditor').then((m) => ({ default: m.ScoreEditor })));

const log = Logger.create('PhoneScoreSheet');

const LETTERS = ['c', 'd', 'e', 'f', 'g', 'a', 'b'] as const;

const MOVES: readonly { action: string; label: string; aria: string }[] = [
  { action: 'selectPreviousNote', label: '◀', aria: t('Previous note') },
  { action: 'selectNextNote', label: '▶', aria: t('Next note') },
  { action: 'pitchUp', label: t('Step ↑'), aria: t('Raise one step') },
  { action: 'pitchDown', label: t('Step ↓'), aria: t('Lower one step') },
  { action: 'octaveUp', label: t('Oct ↑'), aria: t('Raise one octave') },
  { action: 'octaveDown', label: t('Oct ↓'), aria: t('Lower one octave') },
  { action: 'chordNoteUp', label: t('Chord ↑'), aria: t('Select the next higher note of the chord') },
  { action: 'chordNoteDown', label: t('Chord ↓'), aria: t('Select the next lower note of the chord') },
  { action: 'flipStemDirection', label: t('Flip stem'), aria: t('Flip the stem direction') },
  { action: 'enterRest', label: t('Rest'), aria: t('Enter a rest') },
  { action: 'deleteSelected', label: t('Delete'), aria: t('Delete the selected note or mark') },
];

function TouchBar({ runAction }: { runAction: (action: string) => boolean }) {
  const [chord, setChord] = useState(false);
  const run = (action: string) => {
    if (!runAction(action)) log.warn('The score editor has no such action', { action });
  };
  return (
    <div className="phone-score-touch" data-testid={IDS.touchBar}>
      <div className="phone-score-touch__row" role="group" aria-label={t('Notes')}>
        {LETTERS.map((letter) => (
          <button key={letter} type="button" className="phone-score-touch__key" data-testid={`${IDS.letterPrefix}${letter}`}
            onPointerUp={blurAfterPointer}
            onClick={() => run(`${chord ? 'addChord' : 'enterNote'}${letter.toUpperCase()}`)}>
            {letter.toUpperCase()}
          </button>
        ))}
        <button type="button" className="phone-score-touch__key" aria-pressed={chord} data-testid={IDS.chordMode}
          onPointerUp={blurAfterPointer} onClick={() => setChord((value) => !value)}>
          {t('+ Chord')}
        </button>
      </div>
      <div className="phone-score-touch__row" role="group" aria-label={t('Edit')}>
        {MOVES.map((move) => (
          <button key={move.action} type="button" className="phone-score-touch__key" aria-label={move.aria}
            data-testid={`${IDS.actionPrefix}${move.action}`} onPointerUp={blurAfterPointer} onClick={() => run(move.action)}>
            {move.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export const PhoneScoreSheet: PhoneSheetComponent = () => {
  const closeSheet = usePhoneUiStore((state) => state.closeSheet);
  const clips = useTimelineStore((state) => state.clips);
  const tracks = useTimelineStore((state) => state.tracks);
  const selectedClipIds = useTimelineStore((state) => state.selectedClipIds);
  const [error, setError] = useState<string | null>(null);
  const selected = findSelectedPhoneScoreClip(clips, selectedClipIds);
  const scoreClips = clips.filter((clip) => clip.source?.type === 'score');
  const trackName = (trackId: string) => tracks.find((track) => track.id === trackId)?.name ?? t('Score');

  return (
    // With a clip the editor takes the whole sheet ('fill', up to the list cap) and its staff area fills
    // what the toolbars leave, so the staff is visible and tappable; the empty state stays content-sized.
    <PhoneSheet title={t('Notation')} height="tall" size={selected ? 'fill' : 'list'} onCancel={closeSheet} cancelLabel={t('Close')}>
      <div className={selected ? 'phone-score phone-score--editing' : 'phone-score'} data-testid={IDS.root} data-clip-id={selected?.id ?? ''}>
        {selected ? (
          <>
            <p className="phone-audio-sheet__hint phone-score__hint" data-testid={IDS.limit}>
              {t('Tap the staff to add a note. Score clips do not sound in the timeline or the export yet.')}
            </p>
            <div className="phone-score__editor">
              <Suspense fallback={<p className="phone-audio-sheet__hint">{t('Loading the score editor…')}</p>}>
                <ScoreEditor clipId={selected.id} touchBar={(runAction) => <TouchBar runAction={runAction} />} />
              </Suspense>
            </div>
          </>
        ) : (
          <div className="phone-audio-section">
            <PhoneEmptyState icon="audio" testId={IDS.empty} title={scoreClips.length > 0 ? t('Pick a score clip') : t('No score yet')}
              body={scoreClips.length > 0 ? t('Select a score clip to write notes, or add one at the playhead.') : t('Add a score clip at the playhead to write notes.')}
              actionLabel={t('Add a score clip')} actionTestId={IDS.create}
              onAction={() => { const result = createPhoneScoreClip(); setError(result.error ?? null); }} />
            {scoreClips.length > 0 ? (
              <ul className="phone-audio-list">
                {scoreClips.map((clip) => (
                  <li key={clip.id}>
                    <button type="button" className="phone-score__pick" data-testid={IDS.pick} data-clip-id={clip.id}
                      onPointerUp={blurAfterPointer} onClick={() => useTimelineStore.getState().selectClip(clip.id, false)}>
                      <span className="phone-audio-list__name">{clip.name}</span>
                      <span className="phone-audio-list__meta">
                        {t('{track} · at {time} s', {
                          track: trackName(clip.trackId),
                          time: formatNumber(clip.startTime, { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false }),
                        })}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            {error ? <p className="phone-audio-sheet__error" role="alert">{error}</p> : null}
          </div>
        )}
      </div>
    </PhoneSheet>
  );
};
