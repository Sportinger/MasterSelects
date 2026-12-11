// 'edits' sheet (clip): the pro trim modes for the selected clip. Ripple trims the start or end to
// the playhead and closes the gap; Roll moves a cut together with the neighbour; Slip shows other
// footage at the same place; Slide moves the clip between its neighbours keeping their outer cuts;
// Gaps closes every gap on the track; Link joins or separates audio and video. Steps are frames of
// the composition. Everything runs through the editor's own edit operations inside ONE owned edit
// session: Done keeps all of it as one undo step, Cancel rolls it back exactly.

import { useRef, useState } from 'react';

import { useTimelineStore } from '../../../stores/timeline';
import { getActiveCompositionFrameRate } from '../../../stores/timeline/editOperations/activeCompositionFrameRate';
import { PHONE_FULL_EDITOR_HINT, type PhoneActionResult, type PhoneSheetComponent } from '../contracts';
import { ProButton, ProEmptyState, ProMessage, ProStepper } from '../compositions/phoneProControls';
import { phoneClipAtPlayhead, PHONE_NO_CLIP_AT_PLAYHEAD, selectPhoneClipAtPlayhead } from '../timelineTools/phoneSelectAtPlayhead';
import { formatPhoneMarkerTime } from '../markers/phoneMarkerFormat';
import { PhoneSheet } from '../sheets/PhoneSheet';
import { usePhoneEditSession } from '../sheets/phoneEditSession';
import { usePhoneUiStore } from '../state/phoneUiStore';
import { PhoneChoice, PhoneGreyedOption, PhoneTabs } from '../transition/phoneChoiceControls';
import {
  phoneCloseTrackGaps, phoneLink, phoneRippleTrim, phoneRollTo, phoneSlideTo, phoneSlipTo, phoneUnlink, type PhoneOffsetResult,
} from './phoneTrimCommands';
import { PHONE_EDITS_TEST_IDS as IDS } from './phoneEditsTestIds';
import { formatPhoneFrames, phoneRippleTrimReason, phoneSlideRange, phoneSlipRange, phoneTrimNeighbours } from './phoneTrimPlans';
import './PhoneEditsSheet.css';
import { msg, t } from '../../../i18n';

type Bases = { rollStart?: number; rollEnd?: number; slip?: number; slide?: number };
type Mode = 'ripple' | 'roll' | 'slip' | 'slide' | 'gaps' | 'link';
const MODES: ReadonlyArray<{ id: Mode; label: string }> = [
  { id: 'ripple', label: t('Ripple') }, { id: 'roll', label: t('Roll') }, { id: 'slip', label: t('Slip') },
  { id: 'slide', label: t('Slide') }, { id: 'gaps', label: t('Gaps') }, { id: 'link', label: t('Link') },
];
const STEPS = [{ label: '−10', delta: -10 }, { label: '−1', delta: -1 }, { label: '+1', delta: 1 }, { label: '+10', delta: 10 }];
const SYNC_REASON = t('Lining clips up by their sound is not on the phone yet. {hint}', { hint: t(PHONE_FULL_EDITOR_HINT) });
const RANGE_REASON = t('Lift and extract an in/out range arrive with the range tools; until then use Split and Delete + close gap. {hint}', { hint: t(PHONE_FULL_EDITOR_HINT) });

function initialClipId(): string | null {
  const timeline = useTimelineStore.getState();
  const primary = timeline.primarySelectedClipId;
  if (primary && timeline.selectedClipIds.has(primary)) return primary;
  return timeline.clips.find((clip) => timeline.selectedClipIds.has(clip.id))?.id ?? null;
}

export const PhoneEditsSheet: PhoneSheetComponent = () => {
  const closeSheet = usePhoneUiStore((state) => state.closeSheet);
  const showToast = usePhoneUiStore((state) => state.showToast);
  const session = usePhoneEditSession(msg('Trim modes'));
  const [clipId] = useState(initialClipId);
  const clips = useTimelineStore((state) => state.clips);
  const tracks = useTimelineStore((state) => state.tracks);
  const playhead = useTimelineStore((state) => state.playheadPosition);
  const selectedClipIds = useTimelineStore((state) => state.selectedClipIds);
  const [mode, setMode] = useState<Mode>('ripple');
  const [rollSide, setRollSide] = useState<'start' | 'end'>('end');
  const [message, setMessage] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);
  const [busy, setBusy] = useState(false);
  // Baselines (seconds) captured when a stepper is first used: the steppers set absolute offsets from them.
  const basesRef = useRef<Bases>({});
  const [bases, setBases] = useState<Bases>({});
  const fps = getActiveCompositionFrameRate();
  const clip = clipId ? clips.find((candidate) => candidate.id === clipId) ?? null : null;

  const report = (result: PhoneActionResult, success?: string) => {
    setMessage(result.ok ? (result.message || success ? { text: result.message ?? success!, tone: 'info' } : null) : { text: result.message, tone: 'error' });
  };

  const run = (edit: () => PhoneActionResult, success?: string) => {
    void session.apply(() => report(edit(), success));
  };

  const done = async () => {
    if (busy) return;
    setBusy(true);
    const result = await session.commit();
    closeSheet();
    if (!result.ok) showToast(result.message, 'error');
  };

  const cancel = () => {
    if (busy) return;
    session.cancel();
    closeSheet();
  };

  if (!clip) {
    return (
      <PhoneSheet title={t('Trim modes')} onCancel={cancel} onDone={() => undefined} doneDisabled>
        <ProEmptyState icon="film" testId={IDS.empty} title={t('No clip selected')} body={t('Trim modes ripple, roll, slip and slide the selected clip.')}
          action={{ label: t('Select clip at playhead'), testId: IDS.selectAtPlayhead, unavailableReason: phoneClipAtPlayhead() ? null : PHONE_NO_CLIP_AT_PLAYHEAD, onPress: selectPhoneClipAtPlayhead }} />
      </PhoneSheet>
    );
  }

  const track = tracks.find((candidate) => candidate.id === clip.trackId);
  const neighbours = phoneTrimNeighbours(clips, clip);
  const end = clip.startTime + clip.duration;
  const lockedReason = track?.locked ? t('The track is locked. Unlock it in Tracks first.') : null;

  /** One stepper press: read the current offset, add `deltaFrames`, set the new absolute offset. */
  const step = (key: 'rollStart' | 'rollEnd' | 'slip' | 'slide', deltaFrames: number | 'reset') => {
    void session.apply(() => {
      const live = useTimelineStore.getState().clips.find((candidate) => candidate.id === clip.id);
      if (!live) { report({ ok: false, message: t('The clip no longer exists.') }); return; }
      const current = key === 'slip' ? live.inPoint : key === 'slide' ? live.startTime : key === 'rollStart' ? live.startTime : live.startTime + live.duration;
      const base = basesRef.current[key] ?? current;
      if (basesRef.current[key] === undefined) {
        basesRef.current = { ...basesRef.current, [key]: base };
        setBases(basesRef.current);
      }
      const currentFrames = Math.round((current - base) * fps);
      const targetFrames = deltaFrames === 'reset' ? 0 : currentFrames + deltaFrames;
      const offset = targetFrames / fps;
      let outcome: PhoneOffsetResult;
      if (key === 'slip') outcome = phoneSlipTo(clip.id, base, offset);
      else if (key === 'slide') outcome = phoneSlideTo(clip.id, base, offset);
      else outcome = phoneRollTo(clip.id, key === 'rollStart' ? 'start' : 'end', base, offset);
      if (!outcome.result.ok) { report(outcome.result); return; }
      report(outcome.clamped ? { ok: true, message: t('No more room in that direction: the edit stops at the limit.') } : outcome.result);
    });
  };

  const offsetLabel = (key: 'rollStart' | 'rollEnd' | 'slip' | 'slide', current: number) => {
    const base = bases[key];
    return formatPhoneFrames(base === undefined ? 0 : Math.round((current - base) * fps));
  };

  const rippleReason = lockedReason ?? phoneRippleTrimReason(clip, playhead);
  const slipRange = phoneSlipRange(clip);
  const slipReason = lockedReason ?? (slipRange.max - slipRange.min < 1 / fps / 2 ? t('This clip shows all of its footage: trim it shorter first, then slip.') : null);
  const slideReason = lockedReason ?? (phoneSlideRange(neighbours) ? null : t('Slide needs a clip touching each side of this one.'));
  const rollNeighbour = rollSide === 'start' ? neighbours.previous : neighbours.next;
  const rollReason = lockedReason ?? (rollNeighbour ? null : rollSide === 'start'
    ? t('No clip touches this clip\'s start. Pick the other cut or move the clips together.')
    : t('No clip touches this clip\'s end. Pick the other cut or move the clips together.'));
  const linked = Boolean(clip.linkedClipId || clip.linkedGroupId);
  const selectedIds = clips.filter((candidate) => selectedClipIds.has(candidate.id)).map((candidate) => candidate.id);

  return (
    <PhoneSheet title={t('Trim modes')} onCancel={cancel} onDone={() => void done()} doneDisabled={busy}>
      <div className="phone-edits">
        <p className="phone-edits__status" data-testid={IDS.status}>
          {clip.name} · {formatPhoneMarkerTime(clip.startTime, fps)}–{formatPhoneMarkerTime(end, fps)}{track ? ` · ${track.name}` : ''}
        </p>
        <PhoneTabs
          label={t('Trim mode')}
          active={mode}
          tabs={MODES.map((entry) => ({ ...entry, testId: `${IDS.tab}-${entry.id}` }))}
          onSelect={(next) => { setMode(next); setMessage(null); }}
        />
        {mode === 'ripple' ? (
          <div className="phone-edits__panel">
            <p className="phone-edits__hint">{t('Cut the clip at the playhead; later clips move up to close the gap.')}</p>
            <div className="phone-edits__row">
              <ProButton label={t('Trim start here')} testId={IDS.rippleStart} unavailableReason={rippleReason} onPress={() => run(() => phoneRippleTrim(clip.id, 'start'), t('Start trimmed; the gap is closed.'))} />
              <ProButton label={t('Trim end here')} testId={IDS.rippleEnd} unavailableReason={rippleReason} onPress={() => run(() => phoneRippleTrim(clip.id, 'end'), t('End trimmed; the gap is closed.'))} />
            </div>
            {rippleReason ? <p className="phone-edits__reason" data-testid={IDS.rippleReason}>{rippleReason}</p> : null}
          </div>
        ) : null}
        {mode === 'roll' ? (
          <div className="phone-edits__panel">
            <p className="phone-edits__hint">{t('Move a cut: this clip and its neighbour change length together, nothing else moves.')}</p>
            <div className="phone-pro-chips" role="group" aria-label={t('Which cut')}>
              <PhoneChoice label={t('Cut at start')} selected={rollSide === 'start'} testId={`${IDS.rollSide}-start`} onSelect={() => setRollSide('start')} />
              <PhoneChoice label={t('Cut at end')} selected={rollSide === 'end'} testId={`${IDS.rollSide}-end`} onSelect={() => setRollSide('end')} />
            </div>
            <ProStepper
              label={t('Cut (frames)')}
              value={rollSide === 'start' ? offsetLabel('rollStart', clip.startTime) : offsetLabel('rollEnd', end)}
              steps={STEPS}
              testId={IDS.roll}
              unavailableReason={rollReason}
              onStep={(delta) => step(rollSide === 'start' ? 'rollStart' : 'rollEnd', delta)}
              onReset={() => step(rollSide === 'start' ? 'rollStart' : 'rollEnd', 'reset')}
            />
          </div>
        ) : null}
        {mode === 'slip' ? (
          <div className="phone-edits__panel">
            <p className="phone-edits__hint">{t('Show earlier or later footage; the clip keeps its place and length.')}</p>
            <ProStepper label={t('Footage (frames)')} value={offsetLabel('slip', clip.inPoint)} steps={STEPS} testId={IDS.slip} unavailableReason={slipReason} onStep={(delta) => step('slip', delta)} onReset={() => step('slip', 'reset')} />
            <p className="phone-edits__hint">{t('Room: {earlier} f earlier, {later} f later.', { earlier: Math.round(-slipRange.min * fps), later: Math.round(slipRange.max * fps) })}</p>
          </div>
        ) : null}
        {mode === 'slide' ? (
          <div className="phone-edits__panel">
            <p className="phone-edits__hint">{t('Move the clip between its neighbours; they shorten or lengthen to fill.')}</p>
            <ProStepper label={t('Position (frames)')} value={offsetLabel('slide', clip.startTime)} steps={STEPS} testId={IDS.slide} unavailableReason={slideReason} onStep={(delta) => step('slide', delta)} onReset={() => step('slide', 'reset')} />
          </div>
        ) : null}
        {mode === 'gaps' ? (
          <div className="phone-edits__panel">
            <p className="phone-edits__hint">{track ? t('Pull every clip on {track} together so no empty space is left.', { track: track.name }) : t('Pull every clip on this track together so no empty space is left.')}</p>
            <ProButton label={t('Close gaps on this track')} testId={IDS.closeGaps} unavailableReason={lockedReason} onPress={() => run(() => phoneCloseTrackGaps(clip.id), t('Gaps closed.'))} />
            <PhoneGreyedOption label={t('Lift / extract a range')} reason={RANGE_REASON} testId={IDS.rangeEdits} />
          </div>
        ) : null}
        {mode === 'link' ? (
          <div className="phone-edits__panel">
            <p className="phone-edits__hint">{linked ? t('This clip moves and trims together with its partner.') : t('Linked clips move and trim together (picture and its sound).')}</p>
            {linked ? (
              <ProButton label={t('Unlink audio and video')} testId={IDS.unlink} unavailableReason={lockedReason} onPress={() => run(() => phoneUnlink(clip.id), t('Unlinked.'))} />
            ) : (
              <ProButton label={selectedIds.length > 1 ? t('Link {count} selected clips', { count: selectedIds.length }) : t('Link with overlapping clip')} testId={IDS.link} unavailableReason={lockedReason} onPress={() => run(() => phoneLink(clip.id, selectedIds), t('Linked.'))} />
            )}
            <PhoneGreyedOption label={t('Sync by audio')} reason={SYNC_REASON} testId={IDS.audioSync} />
          </div>
        ) : null}
        <ProMessage text={message?.text ?? null} tone={message?.tone ?? 'info'} testId={IDS.message} />
      </div>
    </PhoneSheet>
  );
};
