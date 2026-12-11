import type { HistoryCollection } from '../../../services/project/repository/history/RepositoryHistoryReader';
import { useCollabStore } from '../../../stores/collabStore';
import { useEditReviewStore, type HistoryView } from '../../../stores/editReviewStore';
import { historyCollections } from './historyCollections';
import { t } from '../../../i18n';

interface HistoryViewSelectProps { collection?: HistoryCollection; onCollection?: (collection: HistoryCollection) => void }
/** Chooses what the History panel shows. */
export function HistoryViewSelect({ collection = 'revisions', onCollection }: HistoryViewSelectProps) {
  const view = useEditReviewStore(state => state.view), open = useEditReviewStore(state => state.items.length), variants = useCollabStore(state => state.features.includes('variants'));
  return (
    <select aria-label={t('History collection')} value={view === 'history' ? collection : view} onChange={event => {
      const { value } = event.target, special = value === 'story' || value === 'variants' || value === 'review';
      useEditReviewStore.setState({ view: special ? value as HistoryView : 'history' });
      if (!special) onCollection?.(value as HistoryCollection);
    }}>
      {historyCollections.map(item => <option key={item.id} value={item.id}>{t(item.label)}</option>)}
      <option value="story">{t('Replay')}</option>
      {variants && <option value="variants">{t('Variants')}</option>}
      <option value="review">{open ? t('Not applied ({count})', { count: open }) : t('Not applied')}</option>
    </select>
  );
}
