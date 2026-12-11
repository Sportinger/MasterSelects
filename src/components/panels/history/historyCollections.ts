import type { HistoryCollection } from '../../../services/project/repository/history/RepositoryHistoryReader';
import { msg, plural, t } from '../../../i18n';

/** Labels are marked with msg() and shown with t(item.label). */
export const historyCollections: Array<{ id: HistoryCollection; label: string }> = [
  { id: 'revisions', label: msg('Changes') }, { id: 'branches', label: msg('Branches') }, { id: 'versions', label: msg('Versions') },
  { id: 'roots', label: msg('Starting points') }, { id: 'legacy', label: msg('Imported history') },
];

/** "12 changes", "3 branches" … for the heading of the history panel. */
export function historyCollectionCount(id: HistoryCollection, count: number): string {
  switch (id) {
    case 'branches': return plural(count, '{count} branch', '{count} branches');
    case 'versions': return plural(count, '{count} version', '{count} versions');
    case 'roots': return plural(count, '{count} starting point', '{count} starting points');
    case 'legacy': return t('{count} imported history', { count });
    default: return plural(count, '{count} change', '{count} changes');
  }
}
