// 'transition' sheet: the transition at one cut. Opened from a cut button on the timeline (which
// targets that cut) or from the Transition tool of a selected clip (the cut after it, else before
// it). The sheet moves the playhead to the cut so the preview shows the middle of the transition;
// every choice applies live inside one owned edit session (phoneEditSession): Done keeps it as ONE
// undo step, Cancel rolls everything back and returns the playhead. "Apply to all cuts" extends
// the same choice to every cut on the track, still one undo step. "Settings and offset" keeps the
// sheet's choice (one undo step) and opens the transition in the desktop Properties panel.
// "Edit transition content" keeps the choice too and enters the transition's own composition (the
// editor's openTransitionCompositionFromStores, the desktop double-click path); the top bar's back
// crumb leads to the parent cut. "Edit in Nodes" does the same and opens the landscape node editor.

import { useEffect, useMemo, useRef, useState } from 'react';

import { openTransitionCompositionFromStores } from '../../timeline/hooks/useTransitionCompositionOpen';
import { Logger } from '../../../services/logger';
import { useMediaStore } from '../../../stores/mediaStore';
import { useTimelineStore } from '../../../stores/timeline';
import { usePhoneCompositionTrail } from '../compositions/phoneCompositionTrail';
import type { TransitionCategory } from '../../../transitions';
import type { PhoneSheetComponent } from '../contracts';
import { PhoneSheet } from '../sheets/PhoneSheet';
import { usePhoneEditSession } from '../sheets/phoneEditSession';
import { usePhoneUiStore } from '../state/phoneUiStore';
import { openPhoneProperties } from '../panels/phonePanelNavigation';
import { PhoneProRow } from '../panels/PhoneProRows';
import { AnimatedTransitionPreview } from '../../panels/transitions/AnimatedTransitionPreview';
import '../../panels/TransitionsPanel.css';
import { PhoneChoice, blurAfterPointer } from './phoneChoiceControls';
import { PhoneChipRow } from './phoneSheetPrimitives';
import {
  applyPhoneTransition, phoneTransitionCatalog, phoneTransitionScopeCuts, phoneTransitionTiming,
  phoneTransitionUnavailableReason, type PhoneTransitionChoice, type PhoneTransitionDesired,
} from './phoneTransitionCommands';
import { phoneCutForClip, resolvePhoneCut, type PhoneCut, type PhoneCutTarget } from './phoneTransitionCuts';
import {
  PHONE_TRANSITION_TEST_IDS as IDS, phoneTransitionCategoryTestId, phoneTransitionChoiceTestId,
} from './phoneTransitionTestIds';
import { usePhoneTransitionTargetStore } from './phoneTransitionTargetStore';
import './PhoneTransitionSheet.css';
import { msg, t } from '../../../i18n';

export const PHONE_TRANSITION_MIN_DURATION = 0.1;
export const PHONE_TRANSITION_MAX_DURATION = 5;
const DEFAULT_DURATION = 1;
const log = Logger.create('PhoneTransitionSheet');
const CONTENT_NONE_REASON = t('Pick a transition first: its content is a composition of the two clips at this cut, which you can then edit layer by layer.');
const NO_CUT_REASON = t('This clip touches no other clip on its track. Move two clips together, or tap the square at a cut on the timeline, then pick a transition.');
const SETTINGS_NONE_REASON = t('Pick a transition first: direction, colour, softness and its offset belong to a transition at this cut.');

/** The cut this sheet edits: the remembered target, else the cut of the selected clip. */
function initialCut(): PhoneCut | null {
  const timeline = useTimelineStore.getState();
  const fromTarget = resolvePhoneCut(timeline.clips, usePhoneTransitionTargetStore.getState().target);
  if (fromTarget) return fromTarget;
  const primary = timeline.primarySelectedClipId && timeline.selectedClipIds.has(timeline.primarySelectedClipId)
    ? timeline.primarySelectedClipId
    : [...timeline.selectedClipIds][0];
  return primary ? phoneCutForClip(timeline.clips, primary) : null;
}

function formatSeconds(value: number): string {
  return t('{seconds} s', { seconds: value.toFixed(1) });
}

export const PhoneTransitionSheet: PhoneSheetComponent = () => {
  const closeSheet = usePhoneUiStore((state) => state.closeSheet);
  const showToast = usePhoneUiStore((state) => state.showToast);
  const session = usePhoneEditSession(msg('Transition'));
  const [cut] = useState<PhoneCut | null>(initialCut);
  const target = useMemo<PhoneCutTarget | null>(() => (cut ? { trackId: cut.trackId, clipAId: cut.clipAId, clipBId: cut.clipBId } : null), [cut]);
  const clips = useTimelineStore((state) => state.clips);
  const catalog = useMemo(() => phoneTransitionCatalog(), []);
  const original = cut?.transition ?? null;
  const [choice, setChoice] = useState<PhoneTransitionChoice>(original?.type ?? 'none');
  const [duration, setDuration] = useState(original?.duration ?? DEFAULT_DURATION);
  const [scope, setScope] = useState<'cut' | 'track'>('cut');
  const [category, setCategory] = useState<TransitionCategory>(
    () => catalog.find((group) => group.transitions.some((definition) => definition.id === original?.type))?.category ?? catalog[0]?.category ?? 'dissolve',
  );
  const [problems, setProblems] = useState<string[]>([]);
  const [timingNote, setTimingNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const originalPlayhead = useRef(useTimelineStore.getState().playheadPosition);

  // Remember the cut for the button highlight, show the transition's middle, and forget it on close.
  useEffect(() => {
    const timeline = useTimelineStore.getState();
    if (target) usePhoneTransitionTargetStore.getState().setTarget(target);
    if (cut) {
      if (timeline.isPlaying) timeline.pause();
      timeline.setPlayheadPosition(cut.time);
    }
    return () => usePhoneTransitionTargetStore.getState().setTarget(null);
  }, [cut, target]);

  const trackCutCount = useMemo(() => (target ? phoneTransitionScopeCuts(clips, target, 'track').length : 0), [clips, target]);
  const liveCut = useMemo(() => resolvePhoneCut(clips, target), [clips, target]);
  const clipName = (id: string | undefined) => clips.find((clip) => clip.id === id)?.name ?? t('clip');

  const refreshNotes = (desired: PhoneTransitionDesired) => {
    if (!target || desired.type === 'none') { setTimingNote(null); return; }
    const timing = phoneTransitionTiming(target);
    const parts: string[] = [];
    if (timing && Math.abs(timing.resolvedDuration - desired.duration) > 1e-3) {
      const seconds = formatSeconds(timing.resolvedDuration);
      parts.push(timing.resolvedDuration < desired.duration
        ? t('The editor set {seconds} (its maximum for this look).', { seconds })
        : t('The editor set {seconds} (its minimum for this look).', { seconds }));
    }
    if (timing && timing.holdSeconds > 1e-3) parts.push(t('A clip runs out of footage here: its edge frame holds for {seconds}.', { seconds: formatSeconds(timing.holdSeconds) }));
    setTimingNote(parts.length > 0 ? parts.join(' ') : null);
  };

  const apply = (desired: PhoneTransitionDesired, nextScope: 'cut' | 'track') => {
    if (!target) return;
    let report: ReturnType<typeof applyPhoneTransition> | null = null;
    void session.apply(() => { report = applyPhoneTransition(target, nextScope, desired); }).then(() => {
      setProblems(report?.problems ?? []);
      refreshNotes(desired);
    });
  };

  const pick = (type: PhoneTransitionChoice) => {
    setChoice(type);
    apply({ type, duration }, scope);
  };

  const changeDuration = (value: number) => {
    const next = Math.min(PHONE_TRANSITION_MAX_DURATION, Math.max(PHONE_TRANSITION_MIN_DURATION, Math.round(value * 10) / 10));
    setDuration(next);
    if (choice !== 'none') apply({ type: choice, duration: next }, scope);
  };

  const applyToAll = () => {
    if (scope === 'track') {
      showToast(t('Every cut on this track already follows this sheet. Cancel keeps the other cuts as they were.'), 'info');
      return;
    }
    if (trackCutCount <= 1) {
      usePhoneUiStore.getState().showUnavailable({ actionId: IDS.applyAll, label: t('Apply to all cuts'), reason: t('This track has only this one cut.') });
      return;
    }
    setScope('track');
    apply({ type: choice, duration }, 'track');
  };

  const done = async () => {
    if (busy || !target) return;
    setBusy(true);
    const desired = { type: choice, duration };
    const result = await session.commit(session.changed ? () => { applyPhoneTransition(target, scope, desired); } : undefined);
    closeSheet();
    if (!result.ok) showToast(result.message, 'error');
  };

  const cancel = () => {
    if (busy) return;
    session.cancel();
    if (cut) useTimelineStore.getState().setPlayheadPosition(originalPlayhead.current);
    closeSheet();
  };

  // Settings and offset: keep the choice as one undo step, then edit the transition in Properties.
  const openSettings = async () => {
    if (busy || !target) return;
    if (choice === 'none') {
      usePhoneUiStore.getState().showUnavailable({ actionId: IDS.settings, label: t('Settings and offset'), reason: SETTINGS_NONE_REASON });
      return;
    }
    setBusy(true);
    const desired = { type: choice, duration };
    const result = await session.commit(session.changed ? () => { applyPhoneTransition(target, scope, desired); } : undefined);
    if (!result.ok) { closeSheet(); showToast(result.message, 'error'); return; }
    const opened = openPhoneProperties({ kind: 'transition', clipId: target.clipAId, edge: 'out' });
    if (!opened.ok) { closeSheet(); showToast(opened.message, 'error'); }
  };

  // Edit transition content: keep the choice (one undo step), then enter the transition's composition.
  const openContent = async (nodes: boolean) => {
    if (busy || !target) return;
    if (choice === 'none') {
      usePhoneUiStore.getState().showUnavailable({ actionId: nodes ? IDS.contentNodes : IDS.content, label: t('Edit transition content'), reason: CONTENT_NONE_REASON });
      return;
    }
    setBusy(true);
    const desired = { type: choice, duration };
    const result = await session.commit(session.changed ? () => { applyPhoneTransition(target, scope, desired); } : undefined);
    if (!result.ok) { closeSheet(); showToast(result.message, 'error'); return; }
    const transition = useTimelineStore.getState().clips.find((clip) => clip.id === target.clipAId)?.transitionOut;
    const parentId = useMediaStore.getState().activeCompositionId;
    if (!transition || !parentId) { closeSheet(); showToast(t('There is no transition at this cut any more.'), 'error'); return; }
    try {
      openTransitionCompositionFromStores(target.clipAId, transition.id);
    } catch (error) {
      log.error('Opening the transition composition failed', error);
    }
    const childId = useTimelineStore.getState().clips.find((clip) => clip.id === target.clipAId)?.transitionOut?.compositionId
      ?? useMediaStore.getState().compositions.find((composition) => composition.transitionComp?.parentTransitionId === transition.id)?.id;
    closeSheet();
    if (!childId) {
      showToast(t('The editor could not build this transition’s content: one of the clips has no known media length yet.'), 'error');
      return;
    }
    if (childId !== parentId) usePhoneCompositionTrail.getState().enter(parentId, childId);
    if (nodes) usePhoneUiStore.getState().openWorkspace('nodes');
  };

  if (!cut || !target) {
    // Grey out, never hide: the looks stay visible (45 %) under the one-line reason, and a tap explains.
    const preview = catalog.find((entry) => entry.category === category) ?? catalog[0];
    return (
      <PhoneSheet title={t('Transition')} onCancel={cancel} onDone={() => undefined} doneDisabled>
        <div className="phone-transition-sheet">
          <p className="phone-transition-sheet__empty" data-testid={IDS.empty}>
            {t('Pick a cut first: a transition goes between two clips that meet on a track.')}
          </p>
          <PhoneChipRow label={t('Transition families')}>
            {catalog.map((entry) => (
              <PhoneChoice key={entry.category} label={entry.label} selected={entry.category === category}
                testId={phoneTransitionCategoryTestId(entry.category)} onSelect={() => setCategory(entry.category)} />
            ))}
          </PhoneChipRow>
          <div className="phone-transition-sheet__grid" role="group" aria-label={t('{family} transitions', { family: preview?.label ?? '' })}>
            {preview?.transitions.map((definition) => (
              <PhoneChoice key={definition.id} variant="tile" label={t(definition.name)}
                media={<AnimatedTransitionPreview type={definition.id} />} selected={false}
                testId={phoneTransitionChoiceTestId(definition.id)} unavailableReason={NO_CUT_REASON} onSelect={() => undefined} />
            ))}
          </div>
        </div>
      </PhoneSheet>
    );
  }

  const group = catalog.find((entry) => entry.category === category) ?? catalog[0];
  const status = t('Between {first} and {second}', { first: clipName(cut.clipAId), second: clipName(cut.clipBId) });
  const applyAllLabel = scope === 'track' ? t('Applied to all {count} cuts', { count: trackCutCount }) : t('Apply to all cuts ({count})', { count: trackCutCount });

  return (
    <PhoneSheet title={t('Transition')} onCancel={cancel} onDone={() => { void done(); }} doneDisabled={busy}>
      <div className="phone-transition-sheet">
        <p className="phone-transition-sheet__status" data-testid={IDS.status}>
          {liveCut?.transition
            ? t('{status} · {type}, {duration}', { status, type: liveCut.transition.type, duration: formatSeconds(liveCut.transition.duration) })
            : t('{status} · no transition', { status })}
        </p>
        <PhoneChipRow label={t('Transition families')}>
          {catalog.map((entry) => (
            <PhoneChoice
              key={entry.category}
              label={entry.label}
              selected={entry.category === category}
              testId={phoneTransitionCategoryTestId(entry.category)}
              onSelect={() => setCategory(entry.category)}
            />
          ))}
        </PhoneChipRow>
        <div className="phone-transition-sheet__grid" role="group" aria-label={t('{family} transitions', { family: group?.label ?? '' })}>
          <PhoneChoice
            variant="tile"
            label={t('None')}
            media={<span className="phone-transition-sheet__none" />}
            selected={choice === 'none'}
            testId={phoneTransitionChoiceTestId('none')}
            onSelect={() => pick('none')}
          />
          {group?.transitions.map((definition) => (
            <PhoneChoice
              key={definition.id}
              variant="tile"
              label={t(definition.name)}
              media={<AnimatedTransitionPreview type={definition.id} />}
              selected={choice === definition.id}
              testId={phoneTransitionChoiceTestId(definition.id)}
              unavailableReason={phoneTransitionUnavailableReason(clips, cut, definition.id)}
              onSelect={() => pick(definition.id)}
            />
          ))}
        </div>
        <label className="phone-transition-sheet__duration">
          <span className="phone-transition-sheet__duration-head">
            <span>{t('Duration')}</span>
            <span data-testid={IDS.durationValue}>{formatSeconds(duration)}</span>
          </span>
          <input
            type="range"
            className="phone-range"
            aria-label={t('Transition duration in seconds')}
            min={PHONE_TRANSITION_MIN_DURATION}
            max={PHONE_TRANSITION_MAX_DURATION}
            step={0.1}
            value={duration}
            data-testid={IDS.duration}
            onPointerUp={blurAfterPointer}
            onChange={(event) => changeDuration(Number(event.target.value))}
          />
        </label>
        {(problems.length > 0 || timingNote) && (
          <p className={`phone-transition-sheet__message${problems.length > 0 ? ' phone-transition-sheet__message--error' : ''}`} role="status" data-testid={IDS.message}>
            {[...problems, ...(timingNote ? [timingNote] : [])].join(' ')}
          </p>
        )}
        <button
          type="button"
          className="phone-transition-sheet__apply-all"
          aria-pressed={scope === 'track'}
          aria-disabled={trackCutCount <= 1 || undefined}
          data-testid={IDS.applyAll}
          onPointerUp={blurAfterPointer}
          onClick={applyToAll}
        >
          {applyAllLabel}
        </button>
        <PhoneProRow
          label={t('Settings and offset')}
          detail={t('Opens Properties')}
          testId={IDS.settings}
          disabled={choice === 'none'}
          onOpen={() => { void openSettings(); }}
        />
        <PhoneProRow
          label={t('Edit transition content')}
          detail={t('Its layers, masks, effects and keys')}
          testId={IDS.content}
          disabled={choice === 'none'}
          onOpen={() => { void openContent(false); }}
        />
        <PhoneProRow
          label={t('Edit in Nodes')}
          detail={t("The content's graph, landscape")}
          testId={IDS.contentNodes}
          disabled={choice === 'none'}
          onOpen={() => { void openContent(true); }}
        />
      </div>
    </PhoneSheet>
  );
};
