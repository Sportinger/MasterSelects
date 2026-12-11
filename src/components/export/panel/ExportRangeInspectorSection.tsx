import type { BatchExportMediaType } from '../../../stores/exportStore';
import type {
  ExportBasicsActions,
  ExportBasicsDisplayState,
  ExportBasicsImageState,
  ExportBasicsModeState,
  ExportBasicsTimeState,
  ExportBasicsVideoState,
} from './exportBasicsTypes';
import { InspectorSelect } from '../../inspector/InspectorSelect';
import {
  ExportInspectorNote,
  ExportInspectorRow,
  ExportInspectorSection,
} from './ExportInspectorPrimitives';
import { t } from '../../../i18n';

interface ExportRangeInspectorSectionProps {
  actions: ExportBasicsActions;
  display: ExportBasicsDisplayState;
  image: ExportBasicsImageState;
  mode: ExportBasicsModeState;
  sourceMediaType?: BatchExportMediaType;
  time: ExportBasicsTimeState;
  useInOut: boolean;
  video: ExportBasicsVideoState;
}

export function ExportRangeInspectorSection({
  actions,
  display,
  image,
  mode,
  sourceMediaType,
  time,
  useInOut,
  video,
}: ExportRangeInspectorSectionProps) {
  const fixedSourceRange = sourceMediaType !== undefined;
  const currentFrameOnly = mode.isImageMode && !mode.isImageSequenceMode;
  const duration = Math.max(0, time.endTime - time.startTime);

  return (
    <ExportInspectorSection defaultOpen={false} target="range-section" title={t('Range & Summary')}>
      <ExportInspectorRow label={t('Range')}>
        {fixedSourceRange ? (
          <span className="export-inspector-static">{t('Full source')}</span>
        ) : currentFrameOnly ? (
          <span className="export-inspector-static">{t('Current frame · {time}', { time: time.formatTime(time.playheadPosition) })}</span>
        ) : (
          <InspectorSelect
            ariaLabel={t('Export range')}
            onChange={value => actions.setUseInOut(value === 'in-out')}
            options={[
              { label: t('Full timeline'), value: 'full' },
              { label: t('In / Out markers'), value: 'in-out' },
            ]}
            value={useInOut ? 'in-out' : 'full'}
          />
        )}
      </ExportInspectorRow>

      {!currentFrameOnly && (
        <ExportInspectorRow label={t('Timecode')}>
          <span className="export-inspector-static">{time.formatTime(time.startTime)} – {time.formatTime(time.endTime)}</span>
        </ExportInspectorRow>
      )}

      {!currentFrameOnly && (
        <ExportInspectorRow label={t('Duration')}>
          <span className="export-inspector-static">{time.formatTime(duration)}</span>
        </ExportInspectorRow>
      )}

      {(mode.isVideoMode || mode.isImageSequenceMode) && (
        <ExportInspectorRow label={t('Frames')}>
          <span className="export-inspector-static">
            {mode.isImageSequenceMode ? image.imageSequenceFrameCount : video.frameCount}
          </span>
        </ExportInspectorRow>
      )}

      {(mode.isVideoMode || mode.isImageMode) && (
        <ExportInspectorRow label={t('Output')}>
          <span className="export-inspector-static">{video.actualWidth} × {video.outputHeight}</span>
        </ExportInspectorRow>
      )}

      {!mode.isXmlMode && (
        <ExportInspectorRow label={display.sizeStatLabel}>
          <span className="export-inspector-static">{display.estimatedSizeLabel}</span>
        </ExportInspectorRow>
      )}

      {mode.isImageSequenceMode && (
        <ExportInspectorNote>
          {mode.imageSequenceFolderSupported
            ? t('Numbered frames will be written to a selected {output}.', { output: mode.imageSequenceOutputLabel })
            : t('The browser will create a ZIP because direct folder writes are unavailable.')}
        </ExportInspectorNote>
      )}
    </ExportInspectorSection>
  );
}
