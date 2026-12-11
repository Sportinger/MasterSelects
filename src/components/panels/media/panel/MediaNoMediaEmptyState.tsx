import type { MouseEventHandler } from 'react';
import { t } from '../../../../i18n';

export interface MediaNoMediaEmptyStateProps {
  onContextMenu: MouseEventHandler<HTMLDivElement>;
}

export function MediaNoMediaEmptyState({ onContextMenu }: MediaNoMediaEmptyStateProps) {
  return (
    <div className="media-panel-empty" onContextMenu={onContextMenu}>
      <div className="drop-icon">
        <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="17 8 12 3 7 8" />
          <line x1="12" y1="3" x2="12" y2="15" />
        </svg>
      </div>
      <p>{t('No media imported')}</p>
      {/* The header Import button shows only on touch screens (MediaPanel.css), so point at the menu every input has (M16). */}
      <p className="hint">{t('Drag & drop files or folders here, or right-click for Import Media…')}</p>
    </div>
  );
}
