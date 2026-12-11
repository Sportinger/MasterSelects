import { memo } from 'react';
import type { ClipVideoBakeRegionOverlay } from '../utils/activeRegionOverlays';
import { t } from '../../../i18n';

interface ClipVideoBakeRegionOverlaysProps {
  overlays: readonly ClipVideoBakeRegionOverlay[];
  onBakeRegion: (regionId: string) => void | Promise<void>;
  onUnbakeRegion: (regionId: string) => void;
  onRemoveRegion: (regionId: string) => void;
}

export const ClipVideoBakeRegionOverlays = memo(function ClipVideoBakeRegionOverlays({
  overlays,
  onBakeRegion,
  onUnbakeRegion,
  onRemoveRegion,
}: ClipVideoBakeRegionOverlaysProps) {
  return (
    <>
      {overlays.map((overlay) => (
        <div
          key={overlay.id}
          className={`clip-video-bake-region ${overlay.selection ? 'selection' : ''} status-${overlay.status ?? 'marked'}`}
          style={{
            left: overlay.left,
            width: overlay.width,
          }}
          title={overlay.selection ? t('Video bake selection') : t('Video bake region')}
        >
          {!overlay.selection && (
            <div className="clip-video-bake-region-controls">
              <button
                type="button"
                className="clip-video-bake-btn"
                disabled={overlay.status === 'baking'}
                onMouseDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (overlay.status === 'baked') {
                    onUnbakeRegion(overlay.id);
                    return;
                  }
                  void onBakeRegion(overlay.id);
                }}
                title={overlay.status === 'baked' ? t('Unbake video region') : t('Bake video region')}
              >
                {overlay.status === 'baked' ? t('Unbake') : overlay.status === 'baking' ? '...' : t('Bake')}
              </button>
              <button
                type="button"
                className="clip-video-bake-btn remove"
                onMouseDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onRemoveRegion(overlay.id);
                }}
                title={t('Remove video bake region')}
              >
                x
              </button>
            </div>
          )}
        </div>
      ))}
    </>
  );
});
