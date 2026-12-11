import type { EncoderType } from './useExportState';
import { t } from '../../i18n';

interface ExportAdvancedSummarySectionsProps {
  encoder: EncoderType;
  isGifMode: boolean;
  stackedAlpha: boolean;
  setStackedAlpha: (enabled: boolean) => void;
  actualWidth: number;
  actualHeight: number;
  outputHeight: number;
  useInOut: boolean;
  setUseInOut: (enabled: boolean) => void;
  startTime: number;
  endTime: number;
  frameCount: number;
  estimatedSizeLabel: string;
  error: string | null;
  formatTime: (seconds: number) => string;
  fixedSourceRange?: boolean;
}

export function ExportAdvancedSummarySections({
  encoder,
  isGifMode,
  stackedAlpha,
  setStackedAlpha,
  actualWidth,
  actualHeight,
  outputHeight,
  useInOut,
  setUseInOut,
  startTime,
  endTime,
  frameCount,
  estimatedSizeLabel,
  error,
  formatTime,
  fixedSourceRange = false,
}: ExportAdvancedSummarySectionsProps) {
  return (
    <>
      {!fixedSourceRange && (encoder === 'webcodecs' || encoder === 'htmlvideo') && !isGifMode && (
        <div className="export-section export-advanced-section">
          <div className="export-section-header">{t('Advanced Alpha')}</div>

          <div className="control-row">
            <label>
              <input
                type="checkbox"
                checked={stackedAlpha}
                onChange={(e) => setStackedAlpha(e.target.checked)}
              />
              {t('Stacked Alpha (transparent video)')}
            </label>
          </div>

          {stackedAlpha && (
            <div style={{
              padding: '8px 10px',
              background: 'rgba(255, 170, 0, 0.1)',
              border: '1px solid rgba(255, 170, 0, 0.3)',
              borderRadius: '4px',
              fontSize: '11px',
              color: 'var(--warning, #ffaa00)',
              lineHeight: 1.4,
            }}>
              {t('Output: {width}x{height}px (doubled height). Top half = RGB, bottom half = alpha as grayscale.', { width: actualWidth, height: actualHeight * 2 })}
            </div>
          )}
        </div>
      )}

      <div className="export-section export-advanced-section">
        <div className="export-section-header">{t('Range & Summary')}</div>

        {!fixedSourceRange && <div className="control-row">
          <label>
            <input
              type="checkbox"
              checked={useInOut}
              onChange={(e) => setUseInOut(e.target.checked)}
            />
            {t('Use In/Out Markers')}
          </label>
        </div>}

        <div className="export-summary">
          <div>{stackedAlpha && !isGifMode
            ? t('Output: {size} (stacked alpha)', { size: `${actualWidth}x${outputHeight}` })
            : t('Output: {size}', { size: `${actualWidth}x${outputHeight}` })}</div>
          <div>{t('Range: {range}', { range: fixedSourceRange ? t('Full source') : `${formatTime(startTime)} - ${formatTime(endTime)}` })}</div>
          <div>{t('Duration: {duration}', { duration: formatTime(endTime - startTime) })}</div>
          <div>{t('Frames: {count}', { count: frameCount })}</div>
          <div>{t('Est. Size: {size}', { size: estimatedSizeLabel })}</div>
        </div>
      </div>

      {error && <div className="export-error" role="alert">{error}</div>}
    </>
  );
}
