// 'effects' sheet: the editor's whole effect catalog by group (search, chips, cards), tap a card to
// add it to the selected clips; the applied stack of the primary clip with on/off, move and remove;
// one main slider for the focused effect. With nothing selected the first effect adds an adjustment
// layer at the playhead (only the effects the editor renders on adjustment layers are offered there).
// Layout: one status line, the applied stack (only when there is one), sticky search and group chips,
// then the preview grid right away; longer notes sit behind an info toggle, Copy & paste below the grid.
// Live changes stay in one cancellable session: Done = one undo step, Cancel = exact rollback.

import { useMemo, useState } from 'react';

import { effectExperimentalNote, getEffect, getEffectDisplayName } from '../../../effects';
import { inspectAdjustmentLayerProperties } from '../../../services/motionDesign/adjustment/adjustmentLayerRenderAdmission';
import { useTimelineStore } from '../../../stores/timeline';
import type { PhoneSheetComponent } from '../contracts';
import { PhoneSheet } from '../sheets/PhoneSheet';
import { usePhoneUiStore } from '../state/phoneUiStore';
import { openPhoneClipboard } from '../clipboard/phoneClipboardCommands';
import { PhoneProRow } from '../panels/PhoneProRows';
import { PhoneChipRow } from '../transition/phoneSheetPrimitives';
import { PhoneEffectStack } from './PhoneEffectStack';
import { PhoneLookSaveRow } from './PhoneLookSaveRow';
import {
  filterPhoneEffects, PHONE_ADJUSTMENT_SUPPORT_NOTE, phoneEffectAvailability, phoneEffectGroups, phoneEffectPreviewLook,
} from './phoneEffectCatalog';
import { PhoneEffectThumb } from './PhoneEffectThumb';
import { PHONE_EFFECTS_TEST_IDS as IDS } from './phoneEffectsTestIds';
import { isAdjustmentClip, PHONE_ADJUSTMENT_DURATION } from './phoneEffectTargets';
import { blurPointerButton } from './PhoneValueSlider';
import { usePhonePreviewSource } from './usePhonePreviewSource';
import { phoneVisibleEffects, usePhoneEffectsCommands } from './usePhoneEffectsCommands';
import './PhoneEffects.css';
import { msg, t } from '../../../i18n';

export const PhoneEffectsSheet: PhoneSheetComponent = () => {
  const closeSheet = usePhoneUiStore((state) => state.closeSheet);
  const showToast = usePhoneUiStore((state) => state.showToast);
  const showUnavailable = usePhoneUiStore((state) => state.showUnavailable);
  const commands = usePhoneEffectsCommands();
  const { selection } = commands;
  const [targetId, setTargetId] = useState<string | null>(commands.targetClipId());
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [groupId, setGroupId] = useState('all');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const clip = useTimelineStore((state) => (targetId ? state.clips.find((candidate) => candidate.id === targetId) ?? null : null));
  const groups = useMemo(() => phoneEffectGroups(), []);
  const cards = useMemo(() => filterPhoneEffects(groups, groupId, query).map((effect) => ({ effect, look: phoneEffectPreviewLook(effect) })), [groups, groupId, query]);
  const previewSource = usePhonePreviewSource();
  const stack = phoneVisibleEffects(clip?.effects);
  const focused = stack.find((effect) => effect.id === focusedId) ?? stack.at(-1) ?? null;
  // Any adjustment layer among the targets limits the catalog to what adjustment layers render.
  const adjustment = selection.nothingSelected || isAdjustmentClip(clip) || selection.clips.some(isAdjustmentClip);
  const blocked = !selection.nothingSelected && selection.clips.length === 0;
  const skippedOnLayer = useMemo(() => (clip && isAdjustmentClip(clip) ? inspectAdjustmentLayerProperties(clip) : []), [clip]);

  const add = async (effectType: string) => {
    if (blocked) {
      showUnavailable({ actionId: 'effects-add', label: t('Effects'), reason: selection.note ?? t('Select a clip with a picture first.') });
      return;
    }
    const availability = phoneEffectAvailability(effectType, adjustment ? 'adjustment' : 'clip');
    if (availability.kind === 'unavailable') {
      showUnavailable({ actionId: `effects-card-${effectType}`, label: t(getEffect(effectType)?.name ?? effectType), reason: availability.reason });
      return;
    }
    const id = await commands.add(effectType);
    setTargetId(commands.targetClipId());
    if (id) setFocusedId(id);
    else showToast(t('{effect} could not be added.', { effect: t(getEffect(effectType)?.name ?? effectType) }), 'error');
    const note = effectExperimentalNote(getEffect(effectType));
    if (id && note) showToast(t('{effect} is experimental: {note}', { effect: t(getEffect(effectType)!.name), note }), 'info');
  };

  const done = async () => {
    if (busy) return;
    setBusy(true);
    const result = await commands.commit();
    closeSheet();
    if (!result.ok) showToast(result.message, 'error');
  };

  const cancel = () => {
    if (busy) return;
    commands.cancel();
    closeSheet();
  };

  // Copy or paste effects: keep this sheet's changes (one undo step), then open Copy & paste on effects.
  const openClipboard = async () => {
    if (busy) return;
    setBusy(true);
    const result = await commands.commit();
    if (!result.ok) { closeSheet(); showToast(result.message, 'error'); return; }
    openPhoneClipboard('effects');
  };

  const targetText = blocked
    ? selection.note
    : clip
      ? selection.clips.length > 1
        ? t('{target} · new effects go to all {count} selected clips', { target: isAdjustmentClip(clip) ? t('Adjustment layer') : clip.name, count: selection.clips.length })
        : isAdjustmentClip(clip) ? t('Adjustment layer') : clip.name
      : t('Nothing selected: adds an adjustment layer at the playhead');
  const adjustmentInfo = selection.nothingSelected
    ? t('The first effect adds a {seconds} s adjustment layer that changes everything below it. {note}', { seconds: PHONE_ADJUSTMENT_DURATION, note: PHONE_ADJUSTMENT_SUPPORT_NOTE })
    : PHONE_ADJUSTMENT_SUPPORT_NOTE;

  return (
    <PhoneSheet title={t('Effects')} height="half" onCancel={cancel} onDone={() => { void done(); }} doneDisabled={busy}>
      <div className="phone-fx" onPointerUp={blurPointerButton}>
        <p className="phone-fx__target" data-testid={IDS.effectsTarget} title={targetText ?? undefined}>{targetText}</p>
        {!blocked && selection.note && <p className="phone-fx__note">{selection.note}</p>}
        {skippedOnLayer.length > 0 && (
          <p className="phone-fx__note" role="status" data-testid={IDS.effectsAdjustmentNotice}>
            {t('Skipped on this adjustment layer, the rest renders: {reasons}', { reasons: skippedOnLayer.map((item) => t(item.reason)).join(' ') })}
          </p>
        )}

        {clip && stack.length > 0 && (
          <PhoneEffectStack
            clip={clip}
            stack={stack}
            focused={focused}
            onFocus={setFocusedId}
            commands={commands}
          />
        )}
        <section className="phone-fx__browser" aria-label={t('Add an effect')}>
          <div className="phone-fx__browser-head">
            <input
              className="phone-fx__search"
              type="search"
              inputMode="search"
              placeholder={t('Search effects')}
              aria-label={t('Search effects')}
              data-testid={IDS.effectsSearch}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <PhoneChipRow label={t('Effect groups')} className="phone-fx__chips">
              {[{ id: 'all', label: msg('All') }, ...groups].map((group) => (
                <button
                  key={group.id}
                  type="button"
                  className="phone-fx__chip"
                  aria-pressed={groupId === group.id}
                  data-testid={IDS.effectsCategory}
                  data-group={group.id}
                  onClick={() => setGroupId(group.id)}
                >
                  {t(group.label)}
                </button>
              ))}
            </PhoneChipRow>
          </div>
          <div className="phone-fx__grid" data-preview-source={previewSource.kind}>
            {cards.map(({ effect, look }) => {
              const unavailable = blocked || phoneEffectAvailability(effect.id, adjustment ? 'adjustment' : 'clip').kind === 'unavailable';
              return (
                <button
                  key={effect.id}
                  type="button"
                  className="phone-fx__card"
                  aria-disabled={unavailable}
                  data-testid={IDS.effectsCard}
                  data-effect-type={effect.id}
                  onClick={() => { void add(effect.id); }}
                >
                  <PhoneEffectThumb look={look} sourceId={previewSource.id} demo={look.id.endsWith('-demo')} />
                  <span className="phone-fx__card-name">{t(getEffectDisplayName({ name: effect.name, type: effect.id }))}</span>
                  {effectExperimentalNote(effect) && <span className="phone-fx__card-tag">{t('Experimental')}</span>}
                </button>
              );
            })}
            {cards.length === 0 && <p className="phone-fx__note">{t('No effect matches “{query}”.', { query })}</p>}
          </div>
          {adjustment && (
            <details className="phone-fx__info">
              <summary>{t('What adjustment layers render')}</summary>
              <p className="phone-fx__note">{adjustmentInfo}</p>
            </details>
          )}
        </section>
        {clip && <PhoneLookSaveRow clip={clip} />}
        <PhoneProRow
          label={t('Copy or paste effects')}
          detail={t('With their animation, onto several clips')}
          testId={IDS.effectsClipboard}
          onOpen={() => { void openClipboard(); }}
        />
      </div>
    </PhoneSheet>
  );
};
