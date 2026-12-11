// 'adjust' sheet: colour controls on the editor's colour grade (phoneAdjustControls.ts). Tiles pick the
// visible slider, each value has Reset, and Reset all returns every control here to its default.
// All selected visual clips get the same values; the primary clip's values are shown. One cancellable
// session: Done = one undo step, Cancel = exact rollback (a grade the sheet created disappears again).
// With nothing selected everything stays visible but greyed, with the reason on tap.

import { useEffect, useRef, useState } from 'react';

import { isParameterNodeDriven } from '../../../services/parameterSources/parameterSourceTargets';
import { useTimelineStore } from '../../../stores/timeline';
import type { RuntimePrimaryColorParams } from '../../../types/colorCorrection';
import { interpolateKeyframes } from '../../../utils/keyframeInterpolation';
import { PHONE_FULL_EDITOR_HINT, type PhoneSheetComponent } from '../contracts';
import { PhoneSheet } from '../sheets/PhoneSheet';
import { usePhoneEditSession } from '../sheets/phoneEditSession';
import { usePhoneUiStore } from '../state/phoneUiStore';
import { PhoneChipRow } from '../transition/phoneSheetPrimitives';
import { openPhoneClipboard } from '../clipboard/phoneClipboardCommands';
import {
  formatPhoneAdjustValue, PHONE_ADJUST_CONTROLS, phoneAdjustDrivenSkips, phoneAdjustProperty, setPhoneAdjustValues,
  type PhoneAdjustControl, type PhoneAdjustSkip,
} from './phoneAdjustControls';
import { PHONE_EFFECTS_TEST_IDS as IDS } from './phoneEffectsTestIds';
import { readPhoneVisualSelection } from './phoneEffectTargets';
import { blurPointerButton, PhoneValueSlider } from './PhoneValueSlider';
import './PhoneEffects.css';
import { msg, plural, t } from '../../../i18n';

type Key = keyof RuntimePrimaryColorParams;

/** A sentence naming the node-driven controls a change left alone, or null. */
function describeSkips(skips: readonly PhoneAdjustSkip[]): string | null {
  if (skips.length === 0) return null;
  const labels = [...new Set(skips.map((skip) => {
    const label = PHONE_ADJUST_CONTROLS.find((control) => control.key === skip.key)?.label;
    return label ? t(label) : skip.key;
  }))];
  const clips = new Set(skips.map((skip) => skip.clipId)).size;
  const params = { controls: labels.join(', '), hint: t(PHONE_FULL_EDITOR_HINT) };
  return labels.length === 1
    ? plural(clips, '{controls} is driven by a node on {count} clip and stayed unchanged there. {hint}', '{controls} is driven by a node on {count} clips and stayed unchanged there. {hint}', params)
    : plural(clips, '{controls} are driven by a node on {count} clip and stayed unchanged there. {hint}', '{controls} are driven by a node on {count} clips and stayed unchanged there. {hint}', params);
}

/** The one status line with nothing selected; the tap-for-reason notice carries the full reason. */
const ROOT_LINE = t('Select a clip to adjust its colour');
const ROOT_REASON = t('Select a clip first: Adjust changes the colour of the selected clips. For the whole picture, use Effects with nothing selected: it adds an adjustment layer; select that layer and Adjust grades everything below it.');

/** The status line plus how many other clips a node keeps from following the active control. */
function withDrivenNote(status: string, control: string, driven: number): string {
  if (driven === 0) return status;
  return plural(driven, '{status} ({control} is node-driven on {count} other clip, unchanged)', '{status} ({control} is node-driven on {count} other clips, unchanged)', { status, control });
}

/** The values the primary clip shows at the playhead, keyframes included. */
function usePrimaryValues(clipId: string | null): Record<Key, number> {
  const signature = useTimelineStore((state) => {
    const clip = clipId ? state.clips.find((candidate) => candidate.id === clipId) : undefined;
    const keyframes = clip ? state.clipKeyframes.get(clip.id) ?? [] : [];
    const local = clip ? Math.max(0, Math.min(clip.duration, state.playheadPosition - clip.startTime)) : 0;
    return PHONE_ADJUST_CONTROLS.map((control) => {
      const property = clip ? phoneAdjustProperty(clip, control.key) : null;
      if (!clip || !property) return control.def.defaultValue;
      const [, versionId, nodeId] = property.split('.');
      const base = clip.colorCorrection?.versions.find((version) => version.id === versionId)
        ?.nodes.find((node) => node.id === nodeId)?.params[control.key];
      return interpolateKeyframes(keyframes, property, local, typeof base === 'number' ? base : control.def.defaultValue);
    }).join('|');
  });
  const values = signature.split('|').map(Number);
  return Object.fromEntries(PHONE_ADJUST_CONTROLS.map((control, index) => [control.key, values[index]])) as Record<Key, number>;
}

export const PhoneAdjustSheet: PhoneSheetComponent = () => {
  const closeSheet = usePhoneUiStore((state) => state.closeSheet);
  const showToast = usePhoneUiStore((state) => state.showToast);
  const showUnavailable = usePhoneUiStore((state) => state.showUnavailable);
  const openWorkspace = usePhoneUiStore((state) => state.openWorkspace);
  const session = usePhoneEditSession(msg('Adjust colour'));
  const selectionRef = useRef(readPhoneVisualSelection());
  const selection = selectionRef.current;
  const clipIds = selection.clips.map((clip) => clip.id);
  const primaryId = selection.primary?.id ?? null;
  const values = usePrimaryValues(primaryId);
  const touched = useRef<Partial<Record<Key, number>>>({});
  const [activeKey, setActiveKey] = useState<Key>(PHONE_ADJUST_CONTROLS[0].key);
  const [busy, setBusy] = useState(false);
  const [skipNote, setSkipNote] = useState<string | null>(null);
  // A keyframed control gets its key at the playhead, and Done writes the final values once more
  // (in case the platform ended the live transaction). Running playback would move the playhead in
  // between and leave a stray key at the Done time, so playback pauses while Adjust is open.
  useEffect(() => {
    const timeline = useTimelineStore.getState();
    if (timeline.isPlaying) timeline.pause();
  }, []);
  const primaryClip = useTimelineStore((state) => (primaryId ? state.clips.find((clip) => clip.id === primaryId) ?? null : null));
  const blocked = clipIds.length === 0;
  const blockedReason = selection.nothingSelected ? ROOT_REASON : selection.note ?? t('Select a clip with a picture first.');
  const active = PHONE_ADJUST_CONTROLS.find((control) => control.key === activeKey) ?? PHONE_ADJUST_CONTROLS[0];
  const activeProperty = primaryClip ? phoneAdjustProperty(primaryClip, active.key) : null;
  const driven = Boolean(primaryClip && activeProperty && isParameterNodeDriven(primaryClip, activeProperty));
  const keyframed = useTimelineStore((state) => Boolean(primaryId && activeProperty
    && (state.clipKeyframes.get(primaryId) ?? []).some((keyframe) => keyframe.property === activeProperty)));

  const set = (patch: Partial<Record<Key, number>>) => {
    Object.assign(touched.current, patch);
    setSkipNote(describeSkips(phoneAdjustDrivenSkips(clipIds, Object.keys(patch) as Key[])));
    void session.apply(() => { setPhoneAdjustValues(clipIds, patch); });
  };

  const selectTile = (control: PhoneAdjustControl) => {
    if (blocked) { showUnavailable({ actionId: `adjust-${control.key}`, label: t(control.label), reason: blockedReason }); return; }
    setActiveKey(control.key);
  };

  const resetAll = () => {
    if (blocked) { showUnavailable({ actionId: 'adjust-reset-all', label: t('Reset all'), reason: blockedReason }); return; }
    const changed = PHONE_ADJUST_CONTROLS.filter((control) => Math.abs(values[control.key] - control.def.defaultValue) > control.def.step / 2);
    // Node-driven controls on the primary cannot be reset here: leave them out and say so.
    const drivenKeys = new Set(primaryId ? phoneAdjustDrivenSkips([primaryId], changed.map((control) => control.key)).map((skip) => skip.key) : []);
    const resettable = changed.filter((control) => !drivenKeys.has(control.key));
    if (resettable.length > 0) set(Object.fromEntries(resettable.map((control) => [control.key, control.def.defaultValue])));
    if (drivenKeys.size > 0) setSkipNote(describeSkips(phoneAdjustDrivenSkips(clipIds, [...drivenKeys])));
  };

  const done = async () => {
    if (busy) return;
    setBusy(true);
    const final = { ...touched.current };
    const result = await session.commit(Object.keys(final).length ? () => { setPhoneAdjustValues(clipIds, final); } : undefined);
    closeSheet();
    if (!result.ok) showToast(result.message, 'error');
  };

  const cancel = () => {
    if (busy) return;
    session.cancel();
    closeSheet();
  };

  // Wheels: keep this sheet's changes as one undo step, then open the landscape Colour editor (M4:
  // lift/gamma/gain/offset wheels, curves, colour nodes and scopes) on the selected clip.
  const openWheels = async () => {
    if (busy) return;
    if (blocked || !primaryId) { showUnavailable({ actionId: 'adjust-wheels', label: t('Wheels'), reason: blockedReason }); return; }
    setBusy(true);
    const final = { ...touched.current };
    const result = await session.commit(Object.keys(final).length ? () => { setPhoneAdjustValues(clipIds, final); } : undefined);
    if (!result.ok) { closeSheet(); showToast(result.message, 'error'); return; }
    openWorkspace('color');
  };

  // Copy or paste colour: keep this sheet's changes (one undo step), then open Copy & paste on the grade.
  const openClipboard = async () => {
    if (busy) return;
    setBusy(true);
    const final = { ...touched.current };
    const result = await session.commit(Object.keys(final).length ? () => { setPhoneAdjustValues(clipIds, final); } : undefined);
    if (!result.ok) { closeSheet(); showToast(result.message, 'error'); return; }
    openPhoneClipboard('colour');
  };

  // Secondary clips whose active control a node drives do not follow the slider: count only the others.
  const drivenSecondaries = blocked ? 0 : phoneAdjustDrivenSkips(clipIds.filter((id) => id !== primaryId), [active.key]).length;
  const following = clipIds.length - 1 - drivenSecondaries;
  const status = blocked
    ? (selection.nothingSelected ? ROOT_LINE : blockedReason)
    : withDrivenNote(following > 0
      ? plural(following, '{name} and {count} more get the same values', '{name} and {count} more get the same values', { name: selection.primary?.name ?? '' })
      : selection.primary?.name ?? '', t(active.label), drivenSecondaries);

  return (
    <PhoneSheet title={t('Adjust')} height="half" onCancel={cancel} onDone={() => { void done(); }} doneDisabled={busy}>
      <div className="phone-fx" onPointerUp={blurPointerButton}>
        <p className="phone-fx__target" data-testid={IDS.adjustStatus} title={status}>{status}</p>
        {!blocked && selection.note && <p className="phone-fx__note">{selection.note}</p>}
        {!blocked && skipNote && <p className="phone-fx__note" role="status" data-testid={IDS.adjustSkipNote}>{skipNote}</p>}
        <PhoneValueSlider
          label={t(active.label)}
          value={values[active.key]}
          min={active.def.min}
          max={active.def.max}
          step={active.def.step}
          defaultValue={active.def.defaultValue}
          format={(value) => formatPhoneAdjustValue(active, value)}
          onChange={(value) => set({ [active.key]: value })}
          disabledReason={blocked ? blockedReason : driven ? t('{parameter} is driven by a node, so it cannot be set here. {hint}', { parameter: t(active.label), hint: t(PHONE_FULL_EDITOR_HINT) }) : null}
          note={keyframed ? t('Keyframed: a change sets a key at the playhead.') : null}
        />
        <PhoneChipRow label={t('Colour controls')} className="phone-adjust__tiles">
          {PHONE_ADJUST_CONTROLS.map((control) => (
            <button
              key={control.key}
              type="button"
              className="phone-adjust__tile"
              aria-pressed={!blocked && activeKey === control.key}
              aria-disabled={blocked}
              data-testid={IDS.adjustTile}
              data-adjust-key={control.key}
              data-changed={Math.abs(values[control.key] - control.def.defaultValue) > control.def.step / 2}
              onClick={() => selectTile(control)}
            >
              <span>{t(control.label)}</span>
              <span className="phone-adjust__tile-value">{formatPhoneAdjustValue(control, values[control.key])}</span>
            </button>
          ))}
          <button
            type="button"
            className="phone-adjust__tile"
            aria-disabled={blocked}
            data-testid={IDS.adjustWheels}
            data-pro-row="true"
            onClick={() => { void openWheels(); }}
          >
            <span>{t('Wheels')}</span>
            <span className="phone-adjust__tile-value">{t('Colour editor ›')}</span>
          </button>
        </PhoneChipRow>
        <div className="phone-adjust__actions">
          <button type="button" className="phone-adjust__action" aria-disabled={blocked} data-testid={IDS.adjustResetAll} onClick={resetAll}>
            {t('Reset all')}
          </button>
          <button type="button" className="phone-adjust__action" data-testid={IDS.adjustClipboard} onClick={() => { void openClipboard(); }}>
            {t('Copy or paste colour')}
          </button>
        </div>
      </div>
    </PhoneSheet>
  );
};
