import { memo } from 'react';
import type {
  AudioRegionGainControlOverlay,
  TimelineRegionOverlay,
} from '../utils/activeRegionOverlays';
import { formatAudioRegionGainLabel } from '../utils/audioRegionDisplay';
import { t } from '../../../i18n';

export type AudioRegionGainHandleMode = 'gain' | 'fade-in' | 'fade-out';

interface ClipAudioRegionSelectionOverlayProps {
  overlay: TimelineRegionOverlay;
  snappedToZeroCrossing: boolean;
  moving: boolean;
  resizing: boolean;
  gainControl: AudioRegionGainControlOverlay | null;
  onSelectionPointerDown?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  onEdgePointerDown?: (edge: 'left' | 'right') => (e: React.PointerEvent<HTMLSpanElement>) => void;
  onGainPointerDown?: (mode: AudioRegionGainHandleMode) => (e: React.PointerEvent<HTMLButtonElement | HTMLDivElement>) => void;
  onResetGain?: () => void;
  interactive?: boolean;
}

export const ClipAudioRegionSelectionOverlay = memo(function ClipAudioRegionSelectionOverlay({
  overlay,
  snappedToZeroCrossing,
  moving,
  resizing,
  gainControl,
  onSelectionPointerDown,
  onContextMenu,
  onKeyDown,
  onEdgePointerDown,
  onGainPointerDown,
  onResetGain,
  interactive = true,
}: ClipAudioRegionSelectionOverlayProps) {
  return (
    <div
      className={`clip-audio-region-selection ${snappedToZeroCrossing ? 'snapped' : ''} ${moving ? 'moving' : ''} ${resizing ? 'resizing' : ''} ${interactive ? '' : 'read-only'}`}
      style={{
        left: overlay.left,
        width: overlay.width,
      }}
      onPointerDown={interactive ? onSelectionPointerDown : undefined}
      onMouseDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onContextMenu={interactive ? onContextMenu : undefined}
      onKeyDown={interactive ? onKeyDown : undefined}
      role="group"
      tabIndex={0}
      aria-label={t('Marked audio region')}
      title={t('Drag to move the selected audio region; drag edges to resize')}
    >
      <span
        className="clip-audio-region-edge left"
        onPointerDown={interactive ? onEdgePointerDown?.('left') : undefined}
        title={t('Drag to resize the selected audio region start')}
      />
      <span
        className="clip-audio-region-edge right"
        onPointerDown={interactive ? onEdgePointerDown?.('right') : undefined}
        title={t('Drag to resize the selected audio region end')}
      />
      {gainControl && (
        <div
          className="clip-audio-region-gain-control"
          style={{ top: `${gainControl.yPercent}%` }}
        >
          <div
            className="clip-audio-region-gain-line"
            onPointerDown={interactive ? onGainPointerDown?.('gain') : undefined}
            onDoubleClick={interactive ? (e) => {
                e.preventDefault();
                e.stopPropagation();
                onResetGain?.();
              } : undefined}
            title={t('Drag to set region gain; double-click to reset')}
          />
          <button
            type="button"
            className="clip-audio-region-fade-handle fade-in"
            style={{ left: gainControl.fadeInPx }}
            onPointerDown={interactive ? onGainPointerDown?.('fade-in') : undefined}
            title={t('Fade in gain change: {seconds}s', { seconds: gainControl.fadeInSeconds.toFixed(2) })}
          />
          <button
            type="button"
            className="clip-audio-region-fade-handle fade-out"
            style={{ right: gainControl.fadeOutPx }}
            onPointerDown={interactive ? onGainPointerDown?.('fade-out') : undefined}
            title={t('Fade out gain change: {seconds}s', { seconds: gainControl.fadeOutSeconds.toFixed(2) })}
          />
          <span className="clip-audio-region-gain-value">
            {formatAudioRegionGainLabel(gainControl.gainDb)}
          </span>
        </div>
      )}
    </div>
  );
});
