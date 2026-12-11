// 'filters' sheet: the editor's Looks as filters. One active filter per clip, None, and a Strength
// slider (phoneLookFilters.ts). Picking a filter replaces the clip's previous filter effects with the
// Look's (applyLookToClip, the same stack the desktop builds); everything stays in one cancellable
// session: Done = one undo step, Cancel = exact rollback. With nothing selected the filters stay
// visible but greyed and point to Effects (which adds an adjustment layer); a selected adjustment
// layer takes a filter like a clip, applied to the picture below it.

import { useMemo, useRef, useState } from 'react';

import { getVisibleLooks, useLookStore } from '../../../effects/looks/lookStore';
import type { LookCategory, LookDefinition } from '../../../effects/looks/types';
import { useTimelineStore } from '../../../stores/timeline';
import type { PhoneSheetComponent } from '../contracts';
import { PhoneSheet } from '../sheets/PhoneSheet';
import { usePhoneEditSession } from '../sheets/phoneEditSession';
import { usePhoneUiStore } from '../state/phoneUiStore';
import { PhoneChipRow } from '../transition/phoneSheetPrimitives';
import { PHONE_ADJUSTMENT_SUPPORT_NOTE } from './phoneEffectCatalog';
import { PHONE_EFFECTS_TEST_IDS as IDS } from './phoneEffectsTestIds';
import { readPhoneVisualSelection } from './phoneEffectTargets';
import {
  applyPhoneFilter, detectPhoneFilter, phoneUnscaledEffectNames, removePhoneFilter, setPhoneFilterStrength,
  type PhoneAppliedFilter,
} from './phoneLookFilters';
import { PhoneEffectThumb } from './PhoneEffectThumb';
import { blurPointerButton, PhoneValueSlider } from './PhoneValueSlider';
import { usePhonePreviewSource } from './usePhonePreviewSource';
import './PhoneEffects.css';
import { msg, plural, t } from '../../../i18n';

const CATEGORIES: ReadonlyArray<{ id: LookCategory | 'all'; label: string }> = [
  { id: 'all', label: t('All') }, { id: 'editorial', label: t('Editorial') }, { id: 'print', label: t('Print') },
  { id: 'digital', label: t('Digital') }, { id: 'analog', label: t('Analog') }, { id: 'motion', label: t('Motion') },
  { id: 'custom', label: t('Saved') },
];

/** The None card shows the source picture itself: a Look without effects renders the unprocessed frame. */
const ORIGINAL_LOOK: LookDefinition = {
  id: 'phone-filter-none', name: 'None', category: 'custom', thumbnail: { kind: 'generated' }, stack: [], tags: [], builtIn: true,
};

/** The one status line with nothing selected; the tap-for-reason notice carries the full reason. */
const ROOT_LINE = t('Select a clip to apply a filter');
const ROOT_REASON = t('Select a clip first: a filter changes that clip. To change everything below a point, add an adjustment layer from Effects instead. {note}', { note: PHONE_ADJUSTMENT_SUPPORT_NOTE });

export const PhoneFiltersSheet: PhoneSheetComponent = () => {
  const closeSheet = usePhoneUiStore((state) => state.closeSheet);
  const showToast = usePhoneUiStore((state) => state.showToast);
  const showUnavailable = usePhoneUiStore((state) => state.showUnavailable);
  const session = usePhoneEditSession(msg('Filter'));
  const customLooks = useLookStore((state) => state.customLooks);
  const removeCustomLook = useLookStore((state) => state.removeCustomLook);
  const [category, setCategory] = useState<LookCategory | 'all'>('all');
  const allLooks = useMemo(() => getVisibleLooks({ customLooks, query: '', category: 'all' }), [customLooks]);
  const looks = useMemo(() => getVisibleLooks({ customLooks, query: '', category }), [customLooks, category]);

  // Selection and the filters found on the clips, captured once when the sheet opens.
  const initial = useRef<{ selection: ReturnType<typeof readPhoneVisualSelection>; filters: Map<string, PhoneAppliedFilter>; strength: number } | null>(null);
  if (!initial.current) {
    const selection = readPhoneVisualSelection();
    const filters = new Map<string, PhoneAppliedFilter>();
    let strength = 1;
    for (const clip of selection.clips) {
      const found = detectPhoneFilter(clip.id, clip.effects, allLooks);
      if (!found) continue;
      filters.set(clip.id, found.filter);
      if (clip.id === selection.primary?.id) strength = found.strength;
    }
    initial.current = { selection, filters, strength };
  }
  const { selection } = initial.current;
  const filtersRef = useRef(initial.current.filters);
  const primaryId = selection.primary?.id ?? null;
  const [activeLookId, setActiveLookId] = useState<string | null>(primaryId ? filtersRef.current.get(primaryId)?.lookId ?? null : null);
  const [strength, setStrength] = useState(initial.current.strength);
  const [strengthTouched, setStrengthTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const previewSource = usePhonePreviewSource();
  // Re-render when the store changes so the strength note follows removed effects.
  useTimelineStore((state) => (primaryId ? state.clips.find((clip) => clip.id === primaryId)?.effects.length ?? 0 : 0));

  const blocked = selection.clips.length === 0;
  const blockedReason = selection.nothingSelected ? ROOT_REASON : selection.note ?? t('Select a clip with a picture first.');
  const activeFilter = primaryId ? filtersRef.current.get(primaryId) ?? null : null;
  const unscaled = phoneUnscaledEffectNames(activeFilter);
  const scalable = Boolean(activeFilter?.effects.some((effect) => effect.control));

  const pick = (look: LookDefinition | null) => {
    if (blocked) { showUnavailable({ actionId: 'filters-pick', label: t('Filters'), reason: blockedReason }); return; }
    if ((look?.id ?? null) === activeLookId) return;
    setActiveLookId(look?.id ?? null);
    setStrength(1);
    setStrengthTouched(false);
    void session.apply(() => {
      const problems: string[] = [];
      for (const clip of selection.clips) {
        const previous = filtersRef.current.get(clip.id);
        if (previous) removePhoneFilter(previous);
        filtersRef.current.delete(clip.id);
        if (!look) continue;
        const applied = applyPhoneFilter(look, clip.id);
        filtersRef.current.set(clip.id, applied.filter);
        problems.push(...applied.problems);
      }
      if (problems.length) showToast([...new Set(problems)].join(' '), 'error');
    });
  };

  const changeStrength = (value: number) => {
    setStrength(value);
    setStrengthTouched(true);
    void session.apply(() => { for (const filter of filtersRef.current.values()) setPhoneFilterStrength(filter, value); });
  };

  const done = async () => {
    if (busy) return;
    setBusy(true);
    const final = strength;
    const result = await session.commit(strengthTouched
      ? () => { for (const filter of filtersRef.current.values()) setPhoneFilterStrength(filter, final); }
      : undefined);
    closeSheet();
    if (!result.ok) showToast(result.message, 'error');
  };

  const cancel = () => {
    if (busy) return;
    session.cancel();
    closeSheet();
  };

  const activeName = allLooks.find((look) => look.id === activeLookId)?.name;
  const status = blocked
    ? (selection.nothingSelected ? ROOT_LINE : blockedReason)
    : t('{filter} · {clips}', {
      filter: activeName ? t('Filter: {name}', { name: activeName }) : t('No filter'),
      clips: selection.clips.length > 1
        ? plural(selection.clips.length - 1, '{name} and {count} more', '{name} and {count} more', { name: selection.primary?.name ?? '' })
        : selection.primary?.name ?? '',
    });

  return (
    <PhoneSheet title={t('Filters')} height="half" onCancel={cancel} onDone={() => { void done(); }} doneDisabled={busy}>
      <div className="phone-fx" onPointerUp={blurPointerButton}>
        <p className="phone-fx__target" data-testid={IDS.filtersStatus} title={status}>{status}</p>
        {!blocked && selection.note && <p className="phone-fx__note">{selection.note}</p>}
        {activeFilter && (
          <PhoneValueSlider
            label={t('Strength')}
            value={strength}
            min={0}
            max={1}
            step={0.01}
            defaultValue={1}
            format={(value) => `${Math.round(value * 100)}%`}
            onChange={changeStrength}
            disabledReason={scalable ? null : activeName
              ? t('{name} has no mix control, so its strength cannot change. Its effects can be edited in Effects.', { name: activeName })
              : t('This filter has no mix control, so its strength cannot change. Its effects can be edited in Effects.')}
          />
        )}
        {activeFilter && unscaled.length > 0 && (
          <p className="phone-filters__strength-note" data-testid={IDS.filtersStrengthNote}>
            {plural(unscaled.length, 'Strength leaves {effects} as it is: no mix control.', 'Strength leaves {effects} as they are: no mix control.', { effects: unscaled.map((name) => t(name)).join(', ') })}
          </p>
        )}
        <PhoneChipRow label={t('Filter groups')} className="phone-fx__chips">
          {CATEGORIES.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className="phone-fx__chip"
              aria-pressed={category === entry.id}
              data-testid={IDS.filtersCategory}
              data-group={entry.id}
              onClick={() => setCategory(entry.id)}
            >
              {entry.label}
            </button>
          ))}
        </PhoneChipRow>
        <div className="phone-fx__grid" data-preview-source={previewSource.kind}>
          <button
            type="button"
            className="phone-fx__card"
            aria-pressed={!blocked && activeLookId === null}
            aria-disabled={blocked}
            data-testid={IDS.filtersNone}
            onClick={() => pick(null)}
          >
            <PhoneEffectThumb look={ORIGINAL_LOOK} sourceId={previewSource.id} original />
            <span className="phone-fx__card-name">{t('None')}</span>
          </button>
          {looks.map((look) => (
            <button
              key={look.id}
              type="button"
              className="phone-fx__card"
              aria-pressed={activeLookId === look.id}
              aria-disabled={blocked}
              data-testid={IDS.filtersCard}
              data-look-id={look.id}
              onClick={() => pick(look)}
            >
              <PhoneEffectThumb look={look} sourceId={previewSource.id} />
              <span className="phone-fx__card-name">{look.name}</span>
            </button>
          ))}
          {looks.length === 0 && <p className="phone-fx__note">{t("No saved filters yet. In Effects, name a clip's effect stack and tap Save as look.")}</p>}
        </div>
        {category === 'custom' && customLooks.length > 0 && (
          <ul className="phone-filters__saved" aria-label={t('Saved looks')}>
            {customLooks.map((look) => (
              <li key={look.id} className="phone-filters__saved-row">
                <span>{plural(look.stack.length, '{name} · {count} effect', '{name} · {count} effects', { name: look.name })}</span>
                <button
                  type="button"
                  className="phone-fx__chip"
                  data-testid={IDS.filtersDeleteLook}
                  data-look-id={look.id}
                  aria-label={t('Delete saved look {name}', { name: look.name })}
                  onClick={() => {
                    removeCustomLook(look.id);
                    showToast(t('Deleted “{name}”. Clips that use it keep their effects.', { name: look.name }), 'info');
                  }}
                >
                  {t('Delete')}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </PhoneSheet>
  );
};
