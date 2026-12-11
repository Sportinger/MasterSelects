import { useMemo, useState } from 'react';
import { useMediaStore } from '../../../stores/mediaStore';
import { useTimelineStore } from '../../../stores/timeline';
import { applyLookToClip, stackFromClipEffects } from '../../../effects/looks/applyLook';
import { getVisibleLooks, useLookStore } from '../../../effects/looks/lookStore';
import type { LookCategory } from '../../../effects/looks/types';
import { LookTile } from './LookTile';
import './LooksPanel.css';
import { t } from '../../../i18n';

const CATEGORIES: Array<{ id: LookCategory | 'all'; label: string }> = [
  { id: 'all', label: t('All') },
  { id: 'editorial', label: t('Editorial') },
  { id: 'print', label: t('Print') },
  { id: 'digital', label: t('Digital') },
  { id: 'analog', label: t('Analog') },
  { id: 'motion', label: t('Motion') },
  { id: 'custom', label: t('Custom') },
];

export function LooksPanel() {
  const primarySelectedClipId = useTimelineStore((state) => state.primarySelectedClipId);
  const selectedClipIds = useTimelineStore((state) => state.selectedClipIds);
  const clips = useTimelineStore((state) => state.clips);
  const playhead = useTimelineStore((state) => state.playheadPosition);
  const activeCompositionId = useMediaStore((state) => state.activeCompositionId);
  const customLooks = useLookStore((state) => state.customLooks);
  const query = useLookStore((state) => state.query);
  const category = useLookStore((state) => state.category);
  const setQuery = useLookStore((state) => state.setQuery);
  const setCategory = useLookStore((state) => state.setCategory);
  const saveCustomLook = useLookStore((state) => state.saveCustomLook);
  const removeCustomLook = useLookStore((state) => state.removeCustomLook);
  const [newLookName, setNewLookName] = useState('');
  const [applyNotice, setApplyNotice] = useState<string | null>(null);

  const selectedClipId = primarySelectedClipId && selectedClipIds.has(primarySelectedClipId)
    ? primarySelectedClipId
    : [...selectedClipIds][0] ?? null;
  const selectedClip = clips.find((clip) => clip.id === selectedClipId) ?? null;
  const sourceFrameId = `${activeCompositionId ?? 'timeline'}:${Math.floor(playhead * 30)}`;
  const looks = useMemo(
    () => getVisibleLooks({ customLooks, query, category }),
    [category, customLooks, query],
  );

  const saveCurrent = () => {
    if (!selectedClip) return;
    const saved = saveCustomLook(newLookName, stackFromClipEffects(selectedClip.effects));
    if (saved) setNewLookName('');
  };

  return (
    <section className="looks-panel">
      <header className="looks-panel-tools">
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('Search looks')} aria-label={t('Search looks')} />
        <select value={category} onChange={(event) => setCategory(event.target.value as LookCategory | 'all')} aria-label={t('Look category')}>
          {CATEGORIES.map((entry) => <option value={entry.id} key={entry.id}>{entry.label}</option>)}
        </select>
      </header>
      <div className="looks-save-row">
        <input value={newLookName} onChange={(event) => setNewLookName(event.target.value)} placeholder={t('Name current stack')} />
        <button type="button" disabled={!selectedClip || !newLookName.trim() || selectedClip.effects.length === 0} onClick={saveCurrent}>{t('Save')}</button>
      </div>
      {!selectedClip && <p className="looks-panel-hint">{t('Select a visual clip to apply or save a look.')}</p>}
      {applyNotice && <p className="looks-panel-hint looks-panel-notice" role="status">{applyNotice}</p>}
      <div className="looks-grid">
        {looks.map((look) => (
          <LookTile
            key={look.id}
            look={look}
            sourceFrameId={sourceFrameId}
            onApply={() => {
              if (!selectedClipId) return;
              const problems = applyLookToClip(look, selectedClipId);
              setApplyNotice(problems.length ? problems.map(problem => t(problem)).join(' ') : null);
            }}
            onDelete={look.builtIn ? undefined : () => removeCustomLook(look.id)}
          />
        ))}
      </div>
    </section>
  );
}
