import { useState } from 'react';
import './ExportRunActions.css';
import { t } from '../../i18n';

interface Props {
  onCancel: () => void;
  onFinishEarly?: () => void;
  canFinishEarly: boolean;
}

export function ExportRunActions({ onCancel, onFinishEarly, canFinishEarly }: Props) {
  const [finishing, setFinishing] = useState(false);
  return (
    <div className="export-run-actions">
      <button type="button" className="export-run-cancel" onClick={onCancel}>
        {t('Cancel')}
      </button>
      {onFinishEarly && (
        <button type="button" className="export-run-finish"
          disabled={!canFinishEarly || finishing}
          title={t('Finish the current frame and save the exported portion of the file')}
          onClick={() => { setFinishing(true); onFinishEarly(); }}>
          {finishing ? t('Finishing file…') : t('Finish File Early')}
        </button>
      )}
    </div>
  );
}
