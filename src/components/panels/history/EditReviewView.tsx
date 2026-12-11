import { useState } from 'react';
import { useEditReviewStore } from '../../../stores/editReviewStore';
import { HistoryViewSelect } from './HistoryViewSelect';
import { t, getLanguage } from '../../../i18n';

const timeFormatter = new Intl.DateTimeFormat(getLanguage(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const collab = () => import('../../../services/collab/editorCollab');

/** Own edits in a shared project that did not end up as made, to go through one by one. */
export function EditReviewView() {
  const items = useEditReviewStore(state => state.items), remove = useEditReviewStore(state => state.remove), clear = useEditReviewStore(state => state.clear);
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <div className="history-panel" onPointerUpCapture={event => (event.target as HTMLElement).closest<HTMLButtonElement>('button')?.blur()}>
      <div className="history-panel-toolbar">
        <div className="history-panel-heading"><h2>{t('Not applied')}</h2><span>{t('Your edits that others changed or replaced')}</span></div>
        <div className="history-panel-actions"><button type="button" disabled={!items.length} onClick={clear}>{t('Clear list')}</button></div>
      </div>
      <div className="history-query"><HistoryViewSelect /></div>
      {items.length === 0 ? <div className="history-panel-empty"><strong>{t('Nothing to go through')}</strong><span>{t('All your edits are in the project.')}</span></div> : (
        <ul className="history-list">
          {items.toReversed().map(item => (
            <li key={item.id}>
              <button type="button" className="history-list-main" title={t('Show in the timeline')} disabled={!item.entities.length} onClick={() => void import('../../../services/collab/presence').then(({ showEntity }) => showEntity(item.entities[0]!))}>
                <span>{t(item.text)}</span><small>{[item.detail ? t(item.detail) : undefined, timeFormatter.format(item.at)].filter(Boolean).join(' · ')}</small>
                {failed === item.id && <small role="alert">{t('Still not possible: something else is in this place.')}</small>}
              </button>
              {item.restore && <button type="button" onClick={() => void collab().then(({ restoreOwnValues }) => { restoreOwnValues(item.restore!); remove(item.id); })}>{t('Use mine')}</button>}
              {item.again && <button type="button" onClick={() => void collab().then(({ repeatEdit }) => { if (repeatEdit(item.again!)) remove(item.id); else setFailed(item.id); })}>{t('Try again')}</button>}
              <button type="button" aria-label={t('Remove from list')} title={t('Remove from list')} onClick={() => remove(item.id)}>×</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
