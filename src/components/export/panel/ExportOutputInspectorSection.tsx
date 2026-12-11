import { ExportRenderDeviceRow } from './ExportRenderDeviceRow';
import type { ContainerFormat } from '../../../engine/export';
import type { FFmpegContainer } from '../../../engine/ffmpeg';
import type { BatchExportMediaType, ExportAudioFormat, ExportImageFormat } from '../../../stores/exportStore';
import { IMAGE_FORMATS } from '../exportSettingsState';
import type {
  ExportBasicsActions,
  ExportBasicsAudioState,
  ExportBasicsDisplayState,
  ExportBasicsImageState,
  ExportBasicsModeState,
} from './exportBasicsTypes';
import {
  InspectorSelect,
  type InspectorSelectGroup,
  type InspectorSelectOption,
} from '../../inspector/InspectorSelect';
import {
  ExportInspectorNote,
  ExportInspectorRow,
  ExportInspectorSection,
} from './ExportInspectorPrimitives';
import { t } from '../../../i18n';

interface ExportOutputInspectorSectionProps {
  audio: ExportBasicsAudioState;
  compositionSettingsMatch: boolean;
  display: ExportBasicsDisplayState;
  filename: string;
  filenameLocked?: boolean;
  image: ExportBasicsImageState;
  mode: ExportBasicsModeState;
  onCompositionSettingsMatchChange: (enabled: boolean) => void;
  showCompositionSync: boolean;
  sourceMediaType?: BatchExportMediaType;
  actions: ExportBasicsActions;
}

const VIDEO_CONTAINER_FORMATS = ['mp4', 'webm', 'mov', 'mkv', 'avi', 'mxf', 'gif'] as const;
const ALPHA_VIDEO_CONTAINERS = new Set<(typeof VIDEO_CONTAINER_FORMATS)[number]>([
  'mov', 'mkv', 'avi', 'gif',
]);

function selectedDeliverable(
  mode: ExportBasicsModeState,
  display: ExportBasicsDisplayState,
  image: ExportBasicsImageState,
  audio: ExportBasicsAudioState,
): string {
  if (mode.isXmlMode) return 'xml:fcpxml';
  if (mode.isImageMode) return `image:${image.imageFormat}`;
  if (mode.isAudioOnlyMode) return `audio:${audio.audioOnlyFormat}`;
  return `video:${display.currentContainerId}`;
}

export function ExportOutputInspectorSection({
  audio,
  compositionSettingsMatch,
  display,
  filename,
  filenameLocked = false,
  image,
  mode,
  onCompositionSettingsMatchChange,
  showCompositionSync,
  sourceMediaType,
  actions,
}: ExportOutputInspectorSectionProps) {
  const deliverable = selectedDeliverable(mode, display, image, audio);
  const deliverableGroups: InspectorSelectGroup[] = [];
  if (!sourceMediaType || sourceMediaType === 'video') {
    deliverableGroups.push({
      label: t('Video'),
      options: VIDEO_CONTAINER_FORMATS.map(format => ({
        label: `.${format}`,
        supportsAlpha: ALPHA_VIDEO_CONTAINERS.has(format),
        value: `video:${format}`,
      })),
    });
  }
  if (!sourceMediaType || sourceMediaType === 'image') {
    deliverableGroups.push({
      label: t('Image'),
      options: IMAGE_FORMATS.map(format => ({
        label: `.${format.id}`,
        supportsAlpha: format.supportsAlpha,
        value: `image:${format.id}`,
      })),
    });
  }
  if (!sourceMediaType || sourceMediaType === 'audio') {
    deliverableGroups.push({
      label: t('Audio'),
      options: [
        { label: t('.wav'), value: 'audio:wav' },
        { label: t('.mp3'), value: 'audio:mp3' },
        {
          disabled: !mode.isAudioSupported,
          label: `.${display.browserAudioExtension}`,
          value: 'audio:browser',
        },
      ],
    });
  }
  if (!sourceMediaType) {
    deliverableGroups.push({
      label: t('Timeline'),
      options: [{ label: t('.fcpxml'), value: 'xml:fcpxml' }],
    });
  }
  const methodOptions: InspectorSelectOption<ExportBasicsModeState['encoder']>[] = [
    ...(mode.webCodecsAvailable
      ? [
          { label: t('WebCodecs Fast'), value: 'webcodecs' as const },
          { label: t('HTMLVideo Precise'), value: 'htmlvideo' as const },
        ]
      : []),
    ...(mode.ffmpegAvailable ? [{ label: t('FFmpeg CPU'), value: 'ffmpeg' as const }] : []),
    { label: t('HAP GPU'), value: 'hap' },
    { label: t('DXV GPU'), value: 'dxv' },
  ];
  const handleDeliverableChange = (value: string) => {
    const [kind, format] = value.split(':');
    actions.setSpecialContainer('none');

    if (kind === 'video') {
      actions.setVideoEnabled(true);
      if (format === 'gif') {
        if (mode.webCodecsAvailable) {
          actions.setEncoder('webcodecs');
        } else {
          actions.setEncoder('ffmpeg');
          actions.handleFFmpegContainerChange('gif');
        }
        actions.setVisualMode('gif');
        actions.setIncludeAudio(false);
        return;
      }

      actions.setVisualMode('video');
      if (format === 'mp4' || format === 'webm') {
        actions.setEncoder('webcodecs');
        actions.setContainerFormat(format as ContainerFormat);
      } else {
        actions.setEncoder('ffmpeg');
        actions.handleFFmpegContainerChange(format as FFmpegContainer);
      }
      return;
    }

    if (kind === 'image') {
      actions.setVideoEnabled(true);
      actions.setVisualMode('image');
      actions.setImageFormat(format as ExportImageFormat);
      return;
    }

    if (kind === 'audio') {
      actions.setVideoEnabled(false);
      actions.setVisualMode('video');
      actions.setIncludeAudio(true);
      actions.setAudioOnlyFormat(format as ExportAudioFormat);
      return;
    }

    actions.setSpecialContainer('xml');
    actions.setVideoEnabled(true);
  };

  return (
    <ExportInspectorSection
      headerActions={showCompositionSync ? (
        <label
          className={`export-composition-sync${compositionSettingsMatch ? ' is-active' : ''}`}
          title={t('Match composition resolution and frame rate')}
        >
          <input
            checked={compositionSettingsMatch}
            onChange={event => onCompositionSettingsMatchChange(event.target.checked)}
            type="checkbox"
          />
          <span aria-hidden="true" className="export-composition-checkmark" />
          <span>{t('Same as composition')}</span>
        </label>
      ) : undefined}
      target="basic-container"
      title={t('Output')}
    >
      <ExportInspectorRow label={t('Name')} target="basic-output">
        <input
          aria-label={t('Output name')}
          disabled={filenameLocked}
          onChange={event => actions.setFilename(event.target.value)}
          placeholder={t('export')}
          title={filenameLocked ? t('File names stay individual while shared batch settings are active') : undefined}
          type="text"
          value={filename}
        />
      </ExportInspectorRow>

      <ExportInspectorRow label={t('Container')}>
        <InspectorSelect
          ariaLabel={t('Export container')}
          groups={deliverableGroups}
          onChange={handleDeliverableChange}
          value={deliverable}
        />
      </ExportInspectorRow>

      {!sourceMediaType && mode.isVideoMode && (
        <ExportInspectorRow label={t('Method')} target="basic-workflow">
          <InspectorSelect
            ariaLabel={t('Export method')}
            onChange={actions.setEncoder}
            options={methodOptions}
            value={mode.encoder}
          />
        </ExportInspectorRow>
      )}

      {!sourceMediaType && mode.isVideoMode && (mode.encoder === 'webcodecs' || mode.encoder === 'htmlvideo') && <ExportRenderDeviceRow />}

      {mode.encoder === 'ffmpeg' && mode.isVideoMode && !mode.isFFmpegReady && (
        <ExportInspectorRow label={t('Runtime')}>
          <button
            className="export-inspector-action-button"
            disabled={mode.isFFmpegLoading}
            onClick={actions.loadFFmpeg}
            type="button"
          >
            {mode.isFFmpegLoading ? t('Loading FFmpeg…') : t('Load FFmpeg Runtime')}
          </button>
        </ExportInspectorRow>
      )}

      {mode.ffmpegLoadError && mode.encoder === 'ffmpeg' && (
        <ExportInspectorNote tone="warning">{mode.ffmpegLoadError}</ExportInspectorNote>
      )}

      {sourceMediaType && (
        <ExportInspectorNote>
          {t('Direct source encoding uses the complete media file. Timeline-only outputs and markers are bypassed.')}
        </ExportInspectorNote>
      )}
      {mode.isXmlMode && (
        <ExportInspectorNote>
          {t('FCPXML writes the current timeline structure and source references without rendering media.')}
        </ExportInspectorNote>
      )}
    </ExportInspectorSection>
  );
}
