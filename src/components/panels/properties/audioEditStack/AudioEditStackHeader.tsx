import type { EditPreviewUiState } from './audioEditStackTypes';
import { getPreviewButtonLabel } from './audioEditStackHelpers';
import { plural, t } from '../../../../i18n';

interface AudioEditStackHeaderProps {
  activeOperationCount: number;
  activeSpectralLayerCount: number;
  baking: boolean;
  canUnbake: boolean;
  editPreview: EditPreviewUiState | null;
  editStackLength: number;
  spectralLayerCount: number;
  onBake: () => void;
  onClearEditStack: () => void;
  onPreviewEditStack: () => void;
  onPreviewSourceAudio: () => void;
  onUnbake: () => void;
}

export function AudioEditStackHeader({
  activeOperationCount,
  activeSpectralLayerCount,
  baking,
  canUnbake,
  editPreview,
  editStackLength,
  spectralLayerCount,
  onBake,
  onClearEditStack,
  onPreviewEditStack,
  onPreviewSourceAudio,
  onUnbake,
}: AudioEditStackHeaderProps) {
  return (
    <>
      <div className="audio-edit-stack-header">
        <div className="audio-edit-stack-title">
          <span>{t('{count} active', { count: activeOperationCount })}</span>
          <span>{t('{count} total', { count: editStackLength })}</span>
          <span>{plural(spectralLayerCount, '{active}/{count} image layers', '{active}/{count} image layers', { active: activeSpectralLayerCount })}</span>
        </div>
        <div className="audio-edit-stack-actions">
          <button className="btn btn-sm" onClick={onPreviewSourceAudio}>
            {getPreviewButtonLabel(editPreview?.previewId === 'source', editPreview?.phase, t('Preview Source'))}
          </button>
          <button
            className="btn btn-sm"
            onClick={onPreviewEditStack}
            disabled={activeOperationCount === 0}
          >
            {getPreviewButtonLabel(editPreview?.previewId === 'stack', editPreview?.phase, t('Preview Stack'))}
          </button>
          <button className="btn btn-sm" onClick={onBake} disabled={baking || activeOperationCount === 0}>
            {baking ? t('Baking...') : t('Bake')}
          </button>
          <button className="btn btn-sm" onClick={onUnbake} disabled={baking || !canUnbake}>
            {t('Unbake')}
          </button>
          <button className="btn btn-sm" onClick={onClearEditStack} disabled={editStackLength === 0}>
            {t('Clear')}
          </button>
        </div>
      </div>
      {editPreview?.previewId === 'stack' && editPreview.message && (
        <span className={`audio-edit-preview-status phase-${editPreview.phase}`}>
          {t(editPreview.message)}
        </span>
      )}
      {editPreview?.previewId === 'source' && editPreview.message && (
        <span className={`audio-edit-preview-status phase-${editPreview.phase}`}>
          {t(editPreview.message)}
        </span>
      )}
    </>
  );
}
