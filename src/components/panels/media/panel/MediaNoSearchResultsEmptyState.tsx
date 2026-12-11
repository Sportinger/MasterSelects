import type { MouseEventHandler } from 'react';
import { t } from '../../../../i18n';

export interface MediaNoSearchResultsEmptyStateProps {
  query: string;
  onContextMenu: MouseEventHandler<HTMLDivElement>;
}

export function MediaNoSearchResultsEmptyState({
  query,
  onContextMenu,
}: MediaNoSearchResultsEmptyStateProps) {
  return (
    <div className="media-panel-empty" onContextMenu={onContextMenu}>
      <p>{t('No matching items')}</p>
      <p className="hint">{query}</p>
    </div>
  );
}
