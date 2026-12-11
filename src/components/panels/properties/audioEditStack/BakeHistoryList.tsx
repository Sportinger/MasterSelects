import type { AudioDerivedAssetRef } from '../../../../types/audio';
import { plural, t } from '../../../../i18n';

interface BakeHistoryListProps {
  bakeHistory: AudioDerivedAssetRef[];
}

export function BakeHistoryList({ bakeHistory }: BakeHistoryListProps) {
  if (bakeHistory.length === 0) return null;

  return (
    <div className="audio-edit-bake-history">
      <h4>{t('Bakes')}</h4>
      {bakeHistory.slice().reverse().map((entry) => (
        <div key={entry.id} className="audio-edit-bake-row">
          <span>{new Date(entry.createdAt).toLocaleString()}</span>
          <strong>{plural(entry.operationIds.length, '{count} ops', '{count} ops')}</strong>
        </div>
      ))}
    </div>
  );
}
