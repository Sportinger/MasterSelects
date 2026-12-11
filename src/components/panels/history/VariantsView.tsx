import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { VariantChange } from '../../../collab/variants/compositionVariant';
import { adoptVariantClips, createVariant, readVariantChanges, showVariantBesideOriginal } from '../../../services/collab/variants';
import { getEditorRepositorySession, subscribeEditorRepositorySession } from '../../../services/project/repository/transaction/editorRepositorySession';
import { useMediaStore } from '../../../stores/mediaStore';
import { HistoryViewSelect } from './HistoryViewSelect';
import { t } from '../../../i18n';

const describe = ({ kind, content, timing, conflict }: VariantChange): string => [
  kind === 'added' ? t('New clip') : kind === 'removed' ? t('Deleted') : content && timing ? t('Changed and moved') : content ? t('Changed') : t('Moved or trimmed'),
  ...(conflict ? [t('also changed in the original')] : []),
].join(' · ');

/** Compares a variant with the composition it was made from and takes its clips over, one by one. */
export function VariantsView() {
  const compositions = useMediaStore(state => state.compositions), activeId = useMediaStore(state => state.activeCompositionId);
  const session = useSyncExternalStore(subscribeEditorRepositorySession, getEditorRepositorySession, () => null);
  const [chosen, setChosen] = useState<string | null>(null), [note, setNote] = useState<string | null>(null), [version, setVersion] = useState(0);
  useEffect(() => session?.coordinator.subscribe(() => setVersion(current => current + 1)), [session]);
  const active = compositions.find(comp => comp.id === activeId), originalId = active?.variant?.of ?? activeId;
  const variants = compositions.filter(comp => comp.variant?.of === originalId), original = compositions.find(comp => comp.id === originalId);
  const variant = variants.find(comp => comp.id === (active?.variant ? activeId : chosen)) ?? variants[0];
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` counts the edits the comparison reads
  const changes = useMemo(() => variant ? readVariantChanges(variant.id) : [], [variant?.id, version, session]);
  const adopt = (clips: string[]) => {
    try {
      const { clips: taken, blocked } = adoptVariantClips(variant!.id, clips);
      setNote(blocked.length ? t('Not taken over: {clips} is in the way in {composition}.', { clips: blocked.join(', '), composition: original!.name }) : taken.length > clips.length ? t('{count} clips were taken over together, because they need each other\'s place or are linked.', { count: taken.length }) : null);
    } catch (error) { setNote(error instanceof Error ? error.message : String(error)); }
  };
  return (
    <div className="history-panel" onPointerUpCapture={event => (event.target as HTMLElement).closest<HTMLButtonElement>('button')?.blur()}>
      <div className="history-panel-toolbar">
        <div className="history-panel-heading"><h2>{t('Variants')}</h2><span>{original ? t('of {name}', { name: original.name }) : t('Open a composition')}</span></div>
        <div className="history-panel-actions"><button type="button" disabled={!original} onClick={() => void createVariant(original!.id)}>{t('New variant')}</button></div>
      </div>
      <div className="history-query">
        <HistoryViewSelect />
        {variant && <select aria-label={t('Variant')} value={variant.id} onChange={event => { setChosen(event.target.value); setNote(null); if (active?.variant) void useMediaStore.getState().openCompositionTab(event.target.value); }}>
          {variants.map(comp => <option key={comp.id} value={comp.id}>{comp.name}</option>)}
        </select>}
      </div>
      {note && <div className="history-status" role="status">{note}</div>}
      {!variant || !original ? <div className="history-panel-empty"><strong>{t('No variant yet')}</strong><span>{t('A variant is a copy to try things in. You can take its clips over one by one.')}</span></div> : (
        <>
          {changes.length === 0 ? <div className="history-panel-empty"><strong>{t('No differences')}</strong><span>{t('Edit {name} to see them here.', { name: variant.name })}</span></div> : (
            <ul className="history-list">
              {changes.map(change => (
                <li key={change.clipId}>
                  <div className="history-list-main"><span>{change.name}</span><small data-conflict={change.conflict}>{describe(change)}</small></div>
                  <button type="button" onClick={() => adopt([change.clipId])}>{t('Take over')}</button>
                </li>
              ))}
            </ul>
          )}
          <div className="history-list-footer">
            <button type="button" onClick={() => showVariantBesideOriginal(variant.id, original.id)}>{t('Show side by side')}</button>
            <button type="button" disabled={!changes.length} onClick={() => adopt(changes.map(change => change.clipId))}>{t('Take over all')}</button>
          </div>
        </>
      )}
    </div>
  );
}
