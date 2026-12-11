import { IMAGE_QUALITY_PRESETS } from '../exportSettingsState';
import type {
  ExportBasicsActions,
  ExportBasicsImageState,
  ExportBasicsOptionState,
  ExportBasicsTimeState,
  ExportBasicsVideoState,
} from './exportBasicsTypes';
import { plural, t } from '../../../i18n';

interface ExportImageControlsProps {
  image: ExportBasicsImageState;
  video: ExportBasicsVideoState;
  options: ExportBasicsOptionState;
  time: ExportBasicsTimeState;
  actions: ExportBasicsActions;
  isImageSequenceMode: boolean;
  imageSequenceOutputLabel: string;
  useInOut: boolean;
  directSource?: boolean;
}

export function ExportImageControls({
  image,
  video,
  options,
  time,
  actions,
  isImageSequenceMode,
  imageSequenceOutputLabel,
  useInOut,
  directSource = false,
}: ExportImageControlsProps) {
  return (
    <>
      <div className="export-quick-grid export-quick-grid-stack">
        {!directSource && <div className="export-field-card export-subcard" data-export-target="image-mode">
          <div className="export-field-head">
            <span>{t('Mode')}</span>
            <strong>{isImageSequenceMode ? t('Sequence {output}', { output: imageSequenceOutputLabel }) : t('Single frame')}</strong>
          </div>
          <div className="export-chip-row">
            <button
              type="button"
              className={`export-chip${image.imageExportMode === 'frame' ? ' is-active' : ''}`}
              onClick={() => actions.setImageExportMode('frame')}
            >
              {t('Frame')}
            </button>
            <button
              type="button"
              className={`export-chip${image.imageExportMode === 'sequence' ? ' is-active' : ''}`}
              onClick={() => actions.setImageExportMode('sequence')}
            >
              {t('Sequence')}
            </button>
          </div>
        </div>}

        <div className="export-field-card export-subcard" data-export-target="image-resolution">
          <div className="export-field-head">
            <span>{t('Resolution')}</span>
            <strong>{video.actualWidth}x{video.actualHeight}</strong>
          </div>
          <div className="export-chip-row">
            {options.quickResolutionPresets.map(({ label, width: presetWidth, height: presetHeight }) => (
              <button
                key={`${presetWidth}x${presetHeight}`}
                type="button"
                className={`export-chip${!video.useCustomResolution && video.width === presetWidth && video.height === presetHeight ? ' is-active' : ''}`}
                onClick={() => actions.handleQuickResolutionPreset(`${presetWidth}x${presetHeight}`)}
              >
                {label.split(' ')[0]}
              </button>
            ))}
            <button
              type="button"
              className={`export-chip${video.useCustomResolution ? ' is-active' : ''}`}
              onClick={() => actions.setUseCustomResolution(true)}
            >
              {t('Custom')}
            </button>
          </div>
          {video.useCustomResolution && (
            <div className="export-inline-inputs">
              <input
                type="number"
                value={video.customWidth}
                onChange={(e) => actions.setCustomWidth(Math.max(1, parseInt(e.target.value) || 1920))}
                placeholder={t('Width')}
                min="1"
                max="7680"
              />
              <span>x</span>
              <input
                type="number"
                value={video.customHeight}
                onChange={(e) => actions.setCustomHeight(Math.max(1, parseInt(e.target.value) || 1080))}
                placeholder={t('Height')}
                min="1"
                max="4320"
              />
            </div>
          )}
        </div>

        <div className="export-field-card export-subcard" data-export-target="image-quality">
          <div className="export-field-head">
            <span>{t('Quality')}</span>
            <strong>{image.selectedImageFormat.lossless ? t('Lossless') : `${Math.round(image.imageQuality * 100)}%`}</strong>
          </div>
          <div className="export-chip-row">
            <span className="export-chip export-chip-static">
              {image.selectedImageFormat.supportsAlpha ? t('Alpha kept') : t('Opaque')}
            </span>
            {!image.selectedImageFormat.lossless && IMAGE_QUALITY_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`export-chip${Math.abs(image.imageQuality - preset.value) < 0.001 ? ' is-active' : ''}`}
                onClick={() => actions.setImageQuality(preset.value)}
              >
                {t(preset.label)}
              </button>
            ))}
          </div>
          {!image.selectedImageFormat.lossless && (
            <div className="export-slider-control">
              <div className="export-slider-head">
                <label>{t('Fine Tune')}</label>
                <span className="export-slider-value">{Math.round(image.imageQuality * 100)}%</span>
              </div>
              <input
                className="export-slider-input"
                type="range"
                min={0.4}
                max={1}
                step={0.01}
                value={image.imageQuality}
                onChange={(e) => actions.setImageQuality(Number(e.target.value))}
              />
            </div>
          )}
        </div>
      </div>

      {isImageSequenceMode ? (
        <>
          <div className="export-field-card export-subcard" data-export-target="image-fps">
            <div className="export-field-head">
              <span>{t('Frame Rate')}</span>
              <strong>{video.actualFps} fps</strong>
            </div>
            <div className="export-chip-row">
              {[24, 25, 30, 60].map((presetFps) => (
                <button
                  key={`image-sequence-fps-${presetFps}`}
                  type="button"
                  className={`export-chip${!video.useCustomFps && video.fps === presetFps ? ' is-active' : ''}`}
                  onClick={() => {
                    actions.setUseCustomFps(false);
                    actions.setFps(presetFps);
                  }}
                >
                  {presetFps}
                </button>
              ))}
              <button
                type="button"
                className={`export-chip${video.useCustomFps ? ' is-active' : ''}`}
                onClick={() => actions.setUseCustomFps(true)}
              >
                {t('Custom')}
              </button>
            </div>
            {video.useCustomFps && (
              <div className="export-inline-inputs">
                <input
                  type="number"
                  value={video.customFps}
                  onChange={(e) => actions.setCustomFps(Math.max(1, Math.min(240, parseFloat(e.target.value) || 30)))}
                  min={1}
                  max={240}
                  step={0.001}
                />
                <span>fps</span>
              </div>
            )}
          </div>

          <div className="export-field-card export-subcard" data-export-target="image-range">
            <div className="export-field-head">
              <span>{t('Sequence')}</span>
              <strong>{plural(image.imageSequenceFrameCount, '{count} frames', '{count} frames')}</strong>
            </div>
            <div className="export-chip-row">
              <button
                type="button"
                className={`export-chip${useInOut ? ' is-active' : ''}`}
                onClick={() => actions.setUseInOut(!useInOut)}
              >
                {t('Use In/Out')}
              </button>
              <span className="export-chip export-chip-static">{imageSequenceOutputLabel}</span>
            </div>
            <div className="export-inline-note">
              {t('Range {start} - {end} saved as numbered .{format} files.', {
                start: time.formatTime(time.startTime),
                end: time.formatTime(time.endTime),
                format: image.imageFormat,
              })}
            </div>
          </div>
        </>
      ) : (
        <div className="export-field-card export-subcard" data-export-target="image-range">
          <div className="export-field-head">
            <span>{t('Frame')}</span>
            <strong>{directSource ? t('Full source') : time.formatTime(time.playheadPosition)}</strong>
          </div>
          <div className="export-inline-note">
            {directSource
              ? t('Encodes the complete source image at the selected output resolution.')
              : t('Exports the exact composited frame currently under the playhead.')}
          </div>
        </div>
      )}
    </>
  );
}
