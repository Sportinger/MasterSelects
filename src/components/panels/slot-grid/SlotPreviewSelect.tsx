import { useMemo } from 'react';
import { clipsContainSlotOutput } from '../../../services/layerPlayback/slotOutput';
import { useMediaStore } from '../../../stores/mediaStore';
import { resolveSlotPreviewSource, useSlotGridPanelStore } from '../../../stores/slotGridPanelStore';
import { useTimelineStore } from '../../../stores/timeline';
import { t } from '../../../i18n';

const PROGRAM = '__slot-program__';

/**
 * "Preview" in the Slot Grid bar (docs/Features/Slot-Grid.md, "Preview in the slot view"):
 * the slot view's preview shows the flat slot program or one of the open compositions.
 * Picking a composition makes it the active one, as a click on its tab does; live layers
 * keep playing. Slot clicks never change the choice.
 */
export function SlotPreviewSelect() {
  const compositions = useMediaStore(state => state.compositions);
  const openCompositionIds = useMediaStore(state => state.openCompositionIds);
  const activeCompositionId = useMediaStore(state => state.activeCompositionId);
  const setActiveComposition = useMediaStore(state => state.setActiveComposition);
  const activeClips = useTimelineStore(state => state.clips);
  const source = useSlotGridPanelStore(state => state.slotPreviewSource);
  const setSource = useSlotGridPanelStore(state => state.setSlotPreviewSource);

  const compositionById = useMemo(() => new Map(compositions.map(comp => [comp.id, comp])), [compositions]);
  const showsSlotOutput = useMemo(
    () => clipsContainSlotOutput(activeClips ?? [], compositionById),
    [activeClips, compositionById],
  );
  const choices = useMemo(() => {
    const ids = [...(openCompositionIds ?? [])];
    if (activeCompositionId && !ids.includes(activeCompositionId)) ids.unshift(activeCompositionId);
    return ids.flatMap(id => compositionById.get(id) ?? []);
  }, [activeCompositionId, compositionById, openCompositionIds]);

  const showsComposition = resolveSlotPreviewSource(source, showsSlotOutput) === 'composition' && activeCompositionId;
  const value = showsComposition ? activeCompositionId : PROGRAM;

  return (
    <label
      className="slot-preview-select"
      title={t('What the preview shows in the slot view. Slot clicks do not change it.')}
    >
      <span className="slot-preview-select-label">{t('Preview')}</span>
      <select
        aria-label={t('Preview in the slot view')}
        value={value}
        onChange={(event) => {
          const next = event.target.value;
          if (next === PROGRAM) {
            setSource('program');
            return;
          }
          setSource('composition');
          if (next !== activeCompositionId) setActiveComposition(next);
        }}
      >
        <option value={PROGRAM}>{t('Slot program')}</option>
        {choices.map(comp => (
          <option key={comp.id} value={comp.id}>{comp.name}</option>
        ))}
      </select>
    </label>
  );
}
