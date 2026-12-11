import type { Composition } from '../../stores/mediaStore';
import type { ExportAudioFormat } from '../../stores/exportStore';
import type { GifLoopMode } from '../../engine/gif/gifOptions';
import type { EncoderType } from './useExportState';
import { plural, t, tx } from '../../i18n';

export type ExportSummaryTarget =
  | 'command-bar'
  | 'basic-output'
  | 'basic-container'
  | 'basic-workflow'
  | 'video-section'
  | 'video-resolution'
  | 'video-fps'
  | 'video-rate'
  | 'video-codec'
  | 'video-alpha'
  | 'gif-palette'
  | 'image-section'
  | 'image-mode'
  | 'image-resolution'
  | 'image-fps'
  | 'image-quality'
  | 'image-range'
  | 'audio-section'
  | 'audio-format'
  | 'audio-quality'
  | 'audio-processing'
  | 'range-section'
  | 'batch-section';

export type ExportSummaryBadge = {
  label: string;
  target: ExportSummaryTarget;
  warning?: boolean;
};

export interface ExportSummaryStateInput {
  composition: Composition | undefined;
  includeAudio: boolean;
  normalizeAudio: boolean;
  audioOnlyFormat: ExportAudioFormat;
  audioSampleRate: number;
  audioBitrate: number;
  playheadPosition: number;
  imageQuality: number;
  gifColors: number;
  gifLoop: GifLoopMode;
  gifLoopCount: number;
  gifTransparency: boolean;
  ffmpegQuality: number;
  bitrate: number;
  encoder: EncoderType;
  stackedAlpha: boolean;
  durationStartTime: number;
  durationEndTime: number;
}

export interface ExportSummaryStateArgs {
  input: ExportSummaryStateInput;
  isXmlMode: boolean;
  isImageMode: boolean;
  isImageSequenceMode: boolean;
  isVideoMode: boolean;
  isGifMode: boolean;
  isAudioOnlyMode: boolean;
  effectiveIncludeAudio: boolean;
  exportModeLabel: string;
  currentContainerLabel: string;
  selectedImageFormat: {
    label: string;
    supportsAlpha: boolean;
    lossless: boolean;
  };
  actualWidth: number;
  actualHeight: number;
  actualFps: number;
  imageSequenceFrameCount: number;
  imageSequenceOutputLabel: string;
  currentAudioCodecLabel: string;
  methodTitle: string;
  currentCodecLabel: string;
  outputHeight: number;
  showFFmpegQualityControl: boolean;
}

export function buildSummaryBadges(args: ExportSummaryStateArgs): ExportSummaryBadge[] {
  const { input } = args;
  const audioSummaryBadges = (args.effectiveIncludeAudio || args.isAudioOnlyMode && input.includeAudio)
    ? [
        { label: args.currentAudioCodecLabel, target: 'audio-format' as const },
        { label: t('{value} kHz', { value: input.audioSampleRate / 1000 }), target: 'audio-format' as const },
        {
          label: args.isAudioOnlyMode && input.audioOnlyFormat === 'wav'
            ? t('16-bit PCM')
            : t('{value} kbps', { value: Math.round(input.audioBitrate / 1000) }),
          target: 'audio-quality' as const,
        },
        { label: input.normalizeAudio ? t('Normalized') : t('Unprocessed'), target: 'audio-processing' as const },
      ]
    : [];

  if (args.isXmlMode) {
    return [
      { label: args.exportModeLabel, target: 'basic-container' },
      { label: args.currentContainerLabel, target: 'basic-container' },
      { label: input.includeAudio ? t('With audio refs') : t('No audio refs'), target: 'audio-section' },
    ];
  }

  if (args.isImageMode) {
    return [
      { label: args.exportModeLabel, target: 'image-section' },
      { label: args.isImageSequenceMode ? t('Sequence {output}', { output: args.imageSequenceOutputLabel }) : t('Single frame'), target: 'image-mode' },
      { label: args.selectedImageFormat.label, target: 'basic-container' },
      { label: `${args.actualWidth}x${args.actualHeight}`, target: 'image-resolution' },
      {
        label: args.isImageSequenceMode
          ? plural(args.imageSequenceFrameCount, '{count} frames', '{count} frames')
          : t('Frame {time}', { time: formatExportTime(input.playheadPosition) }),
        target: 'image-range',
      },
      ...(args.isImageSequenceMode ? [{
        label: t('{value} fps', { value: args.actualFps }),
        target: 'image-fps' as const,
      }] : []),
      {
        label: args.selectedImageFormat.lossless ? t('Lossless') : t('{percent}% quality', { percent: Math.round(input.imageQuality * 100) }),
        target: 'image-quality',
      },
      {
        label: args.selectedImageFormat.supportsAlpha ? t('Alpha kept') : t('Opaque export'),
        target: 'image-quality',
        warning: !args.selectedImageFormat.supportsAlpha,
      },
    ];
  }

  if (args.isAudioOnlyMode && !input.includeAudio) {
    return [{ label: args.exportModeLabel, target: 'audio-section' }];
  }

  return [
    ...(args.isVideoMode && args.effectiveIncludeAudio ? [] : [{
      label: args.exportModeLabel,
      target: args.isVideoMode ? 'video-section' as const : 'basic-container' as const,
    }]),
    {
      label: args.isVideoMode ? args.methodTitle : t('Audio {codec}', { codec: args.currentAudioCodecLabel }),
      target: args.isVideoMode ? 'basic-workflow' : 'audio-format',
    },
    ...(args.isVideoMode ? [
      { label: args.currentContainerLabel, target: 'basic-container' as const },
      { label: args.currentCodecLabel, target: 'video-codec' as const },
      { label: `${args.actualWidth}x${args.outputHeight}`, target: 'video-resolution' as const },
      { label: t('{value} fps', { value: args.actualFps }), target: 'video-fps' as const },
      ...(args.isGifMode
        ? [{ label: plural(input.gifColors, '{count} colors', '{count} colors'), target: 'gif-palette' as const }]
        : input.encoder === 'ffmpeg' || input.encoder === 'hap' || input.encoder === 'dxv'
          ? (args.showFFmpegQualityControl
              ? [{ label: `MJPEG Q${input.ffmpegQuality}`, target: 'video-rate' as const }]
              : [])
          : [{ label: t('{value} Mbps', { value: (input.bitrate / 1_000_000).toFixed(1) }), target: 'video-rate' as const }]),
      ...(args.isGifMode ? [{
        label: input.gifLoop === 'count'
          ? plural(input.gifLoopCount, '{count} loops', '{count} loops')
          : input.gifLoop === 'once' ? tx('gif loop', 'once') : tx('gif loop', 'forever'),
        target: 'gif-palette' as const,
      }, {
        label: input.gifTransparency ? t('Transparent') : t('Opaque'),
        target: 'gif-palette' as const,
      }] : []),
    ] : []),
    ...audioSummaryBadges,
    {
      label: t('Range {start} - {end}', { start: formatExportTime(input.durationStartTime), end: formatExportTime(input.durationEndTime) }),
      target: args.isVideoMode ? 'video-alpha' : 'audio-processing',
    },
    {
      label: t('Duration {duration}', { duration: formatExportTime(input.durationEndTime - input.durationStartTime) }),
      target: args.isVideoMode ? 'video-alpha' : 'audio-processing',
    },
    ...(input.stackedAlpha && args.isVideoMode && !args.isGifMode ? [{
      label: t('Stacked alpha'),
      target: 'video-alpha' as const,
      warning: true,
    }] : []),
  ];
}

function formatExportTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = (seconds % 60).toFixed(2);
  return `${m}:${s.padStart(5, '0')}`;
}
