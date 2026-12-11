import { ExportImageControls } from './ExportImageControls';
import { ExportVideoControls } from './ExportVideoControls';
import type { BatchExportMediaType } from '../../../stores/exportStore';
import type {
  ExportBasicsActions,
  ExportBasicsDisplayState,
  ExportBasicsGifState,
  ExportBasicsImageState,
  ExportBasicsModeState,
  ExportBasicsOptionState,
  ExportBasicsTimeState,
  ExportBasicsVideoState,
} from './exportBasicsTypes';
import { t } from '../../../i18n';

interface ExportVisualChannelCardProps {
  mode: ExportBasicsModeState;
  display: ExportBasicsDisplayState;
  video: ExportBasicsVideoState;
  image: ExportBasicsImageState;
  gif: ExportBasicsGifState;
  options: ExportBasicsOptionState;
  time: ExportBasicsTimeState;
  useInOut: boolean;
  actions: ExportBasicsActions;
  sourceMediaType?: BatchExportMediaType;
}

export function ExportVisualChannelCard({
  mode,
  display,
  video,
  image,
  gif,
  options,
  time,
  useInOut,
  actions,
  sourceMediaType,
}: ExportVisualChannelCardProps) {
  return (
    <div className={`export-channel-card${!mode.isXmlMode && mode.videoEnabled ? '' : ' is-disabled'}`} data-export-target={mode.isImageMode ? 'image-section' : 'video-section'}>
      <div className="export-channel-head">
        <div className="export-channel-title">
          <span>{mode.isXmlMode ? t('XML') : mode.isImageMode ? t('Image') : t('Video')}</span>
          {mode.isXmlMode && <strong>{t('Timeline interchange')}</strong>}
        </div>
        {mode.isXmlMode ? (
          <span className="export-chip export-chip-static">{t('FCPXML')}</span>
        ) : (
          <button
            type="button"
            className={`export-toggle${mode.videoEnabled ? ' is-active' : ''}`}
            disabled={sourceMediaType !== undefined}
            title={sourceMediaType ? t('The visual channel is fixed by the source media type') : undefined}
            onClick={() => {
              if (mode.videoEnabled) {
                actions.setVideoEnabled(false);
                return;
              }
              actions.setSpecialContainer('none');
              actions.setVideoEnabled(true);
              actions.setVisualMode('video');
            }}
          >
            {mode.videoEnabled ? t('On') : t('Off')}
          </button>
        )}
      </div>

      {mode.isXmlMode ? (
        <div className="export-inline-note">
          {t('XML export uses the current timeline structure and clip references. Render-specific video settings do not apply here.')}
        </div>
      ) : mode.isImageMode ? (
        <ExportImageControls
          image={image}
          video={video}
          options={options}
          time={time}
          actions={actions}
          isImageSequenceMode={mode.isImageSequenceMode}
          imageSequenceOutputLabel={mode.imageSequenceOutputLabel}
          useInOut={useInOut}
          directSource={sourceMediaType !== undefined}
        />
      ) : mode.videoEnabled ? (
        <ExportVideoControls
          mode={mode}
          display={display}
          video={video}
          gif={gif}
          options={options}
          useInOut={useInOut}
          actions={actions}
        />
      ) : (
        <div className="export-inline-note">
          {t('Visual export is disabled. Switch to Video or Image, or use Audio-only export.')}
        </div>
      )}
    </div>
  );
}
