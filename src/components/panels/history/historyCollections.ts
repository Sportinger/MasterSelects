import type { HistoryCollection } from '../../../services/project/repository/history/RepositoryHistoryReader';

export const historyCollections: Array<{ id: HistoryCollection; label: string }> = [
  { id: 'revisions', label: 'Changes' }, { id: 'branches', label: 'Branches' }, { id: 'versions', label: 'Versions' },
  { id: 'roots', label: 'Starting points' }, { id: 'legacy', label: 'Imported history' },
];
