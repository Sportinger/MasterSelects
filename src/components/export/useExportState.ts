// Export state management hook - uses the shared export store for undo/project persistence

import { useCallback, useEffect, useState } from 'react';
import { useExportScreenWakeLock } from '../../hooks/useExportScreenWakeLock';
import { useShallow } from 'zustand/react/shallow';
import { Logger } from '../../services/logger';
import { reportLinuxCodecSupport } from '../../services/codecNotices/linuxCodecNotices';
import { FrameExporter } from '../../engine/export';
import type { ExportProgress, VideoCodec, ContainerFormat } from '../../engine/export';
import { AudioEncoderWrapper, type AudioCodec } from '../../engine/audio';
import {
  getFFmpegBridge,
  FFmpegBridge,
  PLATFORM_PRESETS,
  getCodecInfo,
} from '../../engine/ffmpeg';
import type {
  FFmpegProgress,
  FFmpegVideoCodec,
  FFmpegContainer,
  ProResProfile,
  DnxhrProfile,
  HapFormat,
} from '../../engine/ffmpeg';
import type { Composition } from '../../stores/mediaStore';
import { t } from '../../i18n';
import {
  useExportStore,
  type ExportSettings,
  type ExportEncoderType,
  type ExportImageFormat,
  type ExportImageMode,
  type ExportAudioFormat,
  type ExportSpecialContainer,
  type ExportVisualMode,
} from '../../stores/exportStore';

const log = Logger.create('ExportState');

export type EncoderType = ExportEncoderType;

export interface UseExportStateOptions {
  settings?: ExportSettings;
  setSettings?: (patch: Partial<ExportSettings>) => void;
}

export function useExportState(
  _composition: Composition | undefined,
  options: UseExportStateOptions = {},
) {
  const {
    settings: storeSettings,
    setSettings: setStoreSettings,
  } = useExportStore(useShallow((state) => ({
    settings: state.settings,
    setSettings: state.setSettings,
  })));
  const settings = options.settings ?? storeSettings;
  const setSettings = options.setSettings ?? setStoreSettings;

  const {
    encoder,
    width,
    height,
    customWidth,
    customHeight,
    useCustomResolution,
    fps,
    customFps,
    useCustomFps,
    matchCompositionResolution,
    matchCompositionFrameRate,
    useInOut,
    filename,
    bitrate,
    containerFormat,
    videoCodec,
    rateControl,
    ffmpegCodec,
    ffmpegContainer,
    ffmpegPreset,
    proresProfile,
    dnxhrProfile,
    hapFormat,
    ffmpegQuality,
    ffmpegBitrate,
    ffmpegRateControl,
    gifColors,
    gifDither,
    gifLoop,
    gifLoopCount,
    gifPaletteMode,
    gifOptimize,
    gifTransparency,
    gifAlphaThreshold,
    gifBayerScale,
    includeAlpha,
    stackedAlpha,
    includeAudio,
    audioOnlyFormat,
    audioSampleRate,
    audioBitrate,
    normalizeAudio,
    videoEnabled,
    visualMode,
    imageFormat,
    imageExportMode,
    imageQuality,
    specialContainer,
  } = settings;

  const [codecSupport, setCodecSupport] = useState<Record<VideoCodec, boolean>>({
    h264: true,
    h265: false,
    vp9: false,
    av1: false,
  });
  const [codecSupportReady, setCodecSupportReady] = useState(false);
  const [isFFmpegLoading, setIsFFmpegLoading] = useState(false);
  const [isFFmpegReady, setIsFFmpegReady] = useState(false);
  const [ffmpegLoadError, setFfmpegLoadError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  useExportScreenWakeLock(isExporting);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [ffmpegProgress, setFfmpegProgress] = useState<FFmpegProgress | null>(null);
  const [exportPhase, setExportPhase] = useState<'idle' | 'rendering' | 'audio' | 'encoding'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [exporter, setExporter] = useState<FrameExporter | null>(null);
  const [isSupported, setIsSupported] = useState(true);
  const [isAudioSupported, setIsAudioSupported] = useState(true);
  const [audioCodec, setAudioCodec] = useState<AudioCodec | null>(null);

  const isFFmpegSupported = FFmpegBridge.isSupported();
  const isFFmpegMultiThreaded = FFmpegBridge.isMultiThreaded();

  useEffect(() => {
    setIsSupported(FrameExporter.isSupported());
    AudioEncoderWrapper.detectSupportedCodec().then(result => {
      if (result) {
        setIsAudioSupported(true);
        setAudioCodec(result.codec);
        log.info(`Audio codec detected: ${result.codec.toUpperCase()}`);
      } else {
        setIsAudioSupported(false);
        const currentSettings = useExportStore.getState().settings;
        if (currentSettings.videoEnabled || currentSettings.audioOnlyFormat === 'browser') {
          setSettings({ includeAudio: false });
        }
        log.warn('No browser audio encoding supported in this browser');
      }
    });
  }, [setSettings]);

  useEffect(() => {
    const checkSupport = async () => {
      const actualWidth = useCustomResolution ? customWidth : width;
      const actualHeight = useCustomResolution ? customHeight : height;
      const actualFps = useCustomFps ? customFps : fps;
      const support: Record<VideoCodec, boolean> = {
        h264: await FrameExporter.checkCodecSupport('h264', actualWidth, actualHeight, actualFps),
        h265: await FrameExporter.checkCodecSupport('h265', actualWidth, actualHeight, actualFps),
        vp9: await FrameExporter.checkCodecSupport('vp9', actualWidth, actualHeight, actualFps),
        av1: await FrameExporter.checkCodecSupport('av1', actualWidth, actualHeight, actualFps),
      };
      setCodecSupport(support);
      setCodecSupportReady(true);

      const availableCodecs = FrameExporter.getVideoCodecs(containerFormat);
      if (!support[videoCodec]) {
        const firstSupported = availableCodecs.find(c => support[c.id]);
        if (firstSupported) {
          // A saved setting or preset asked for H.265: say so instead of switching silently.
          if (videoCodec === 'h265') {
            reportLinuxCodecSupport('h265-encode', false, { fallbackCodec: firstSupported.label });
          }
          setSettings({ videoCodec: firstSupported.id });
        }
      }
    };

    void checkSupport();
  }, [containerFormat, customFps, customHeight, customWidth, fps, setSettings, useCustomFps, useCustomResolution, videoCodec, width, height]);

  useEffect(() => {
    const availableCodecs = FrameExporter.getVideoCodecs(containerFormat);
    if (!availableCodecs.find(c => c.id === videoCodec)) {
      setSettings({ videoCodec: availableCodecs[0].id });
    }
  }, [containerFormat, setSettings, videoCodec]);

  const setCompositionMatch = useCallback((next: { resolution?: boolean; frameRate?: boolean }) => {
    setSettings({
      ...(next.resolution === undefined ? {} : { matchCompositionResolution: next.resolution }),
      ...(next.frameRate === undefined ? {} : { matchCompositionFrameRate: next.frameRate }),
    });
  }, [setSettings]);

  const handleResolutionChange = useCallback((value: string) => {
    const [nextWidth, nextHeight] = value.split('x').map(Number);
    setSettings({ width: nextWidth, height: nextHeight });
  }, [setSettings]);

  const loadFFmpeg = useCallback(async () => {
    if (isFFmpegReady) return;

    setIsFFmpegLoading(true);
    setFfmpegLoadError(null);

    try {
      const ffmpeg = getFFmpegBridge();
      await ffmpeg.load();
      setIsFFmpegReady(true);
    } catch (e) {
      const msg = e instanceof Error ? e.message : t('Failed to load FFmpeg');
      setFfmpegLoadError(msg);
      log.error('FFmpeg load error', e);
    } finally {
      setIsFFmpegLoading(false);
    }
  }, [isFFmpegReady]);

  const applyFFmpegPreset = useCallback((presetId: string) => {
    const presetConfig = PLATFORM_PRESETS[presetId];
    if (!presetConfig) {
      setSettings({ ffmpegPreset: '' });
      return;
    }

    const patch: Partial<typeof settings> = {
      ffmpegCodec: presetConfig.codec,
      ffmpegContainer: presetConfig.container,
      ffmpegPreset: presetId,
    };

    if (presetConfig.quality !== undefined) {
      patch.ffmpegRateControl = 'crf';
      patch.ffmpegQuality = presetConfig.quality;
    }
    if (presetConfig.bitrate !== undefined) {
      patch.ffmpegRateControl = 'vbr';
      patch.ffmpegBitrate = presetConfig.bitrate;
    }
    if (presetConfig.proresProfile) {
      patch.proresProfile = presetConfig.proresProfile;
    }
    if (presetConfig.dnxhrProfile) {
      patch.dnxhrProfile = presetConfig.dnxhrProfile;
    }

    setSettings(patch);
  }, [setSettings]);

  const handleFFmpegContainerChange = useCallback((newContainer: FFmpegContainer) => {
    const patch: Partial<typeof settings> = {
      ffmpegContainer: newContainer,
      ffmpegPreset: '',
    };

    if (newContainer === 'gif') {
      patch.ffmpegCodec = 'gif';
      patch.visualMode = 'gif';
      patch.includeAudio = false;
      setSettings(patch);
      return;
    }

    const codecInfo = getCodecInfo(ffmpegCodec);
    if (codecInfo && !codecInfo.containers.includes(newContainer)) {
      if (newContainer === 'mxf') {
        patch.ffmpegCodec = 'dnxhd';
      } else if (newContainer === 'mov') {
        patch.ffmpegCodec = 'prores';
      } else if (newContainer === 'mkv' || newContainer === 'avi') {
        patch.ffmpegCodec = 'mjpeg';
      }
    }

    if (ffmpegCodec === 'gif') {
      patch.ffmpegCodec = newContainer === 'mxf' ? 'dnxhd' : newContainer === 'mov' ? 'prores' : 'mjpeg';
    }
    if (visualMode === 'gif') {
      patch.visualMode = 'video';
    }

    setSettings(patch);
  }, [ffmpegCodec, setSettings, visualMode]);

  const handleFFmpegCodecChange = useCallback((newCodec: FFmpegVideoCodec) => {
    const patch: Partial<typeof settings> = {
      ffmpegCodec: newCodec,
      ffmpegPreset: '',
    };

    if (newCodec === 'gif') {
      patch.ffmpegContainer = 'gif';
      patch.visualMode = 'gif';
      patch.includeAudio = false;
      setSettings(patch);
      return;
    }

    const codecInfo = getCodecInfo(newCodec);
    if (codecInfo && !codecInfo.containers.includes(ffmpegContainer)) {
      patch.ffmpegContainer = codecInfo.containers[0];
    }
    if (visualMode === 'gif') {
      patch.visualMode = 'video';
    }

    setSettings(patch);
  }, [ffmpegContainer, setSettings, visualMode]);

  return {
    encoder,
    setEncoder: (value: EncoderType) => setSettings({ encoder: value }),
    width,
    setWidth: (value: number) => setSettings({ width: value }),
    height,
    setHeight: (value: number) => setSettings({ height: value }),
    customWidth,
    setCustomWidth: (value: number) => setSettings({ customWidth: value }),
    customHeight,
    setCustomHeight: (value: number) => setSettings({ customHeight: value }),
    useCustomResolution,
    setUseCustomResolution: (value: boolean) => setSettings({ useCustomResolution: value }),
    fps,
    setFps: (value: number) => setSettings({ fps: value }),
    customFps,
    setCustomFps: (value: number) => setSettings({ customFps: value }),
    useCustomFps,
    setUseCustomFps: (value: boolean) => setSettings({ useCustomFps: value }),
    /** Stored choice; undefined for settings saved before it existed. */
    matchCompositionResolution,
    matchCompositionFrameRate,
    /** One write for either or both choices, so "Same as composition" is a single undo step. */
    setCompositionMatch,
    useInOut,
    setUseInOut: (value: boolean) => setSettings({ useInOut: value }),
    filename,
    setFilename: (value: string) => setSettings({ filename: value }),
    bitrate,
    setBitrate: (value: number) => setSettings({ bitrate: value }),
    containerFormat,
    setContainerFormat: (value: ContainerFormat) => setSettings({ containerFormat: value }),
    videoCodec,
    setVideoCodec: (value: VideoCodec) => setSettings({ videoCodec: value }),
    codecSupport,
    codecSupportReady,
    rateControl,
    setRateControl: (value: 'vbr' | 'cbr') => setSettings({ rateControl: value }),
    ffmpegCodec,
    setFfmpegCodec: (value: FFmpegVideoCodec) => setSettings({ ffmpegCodec: value }),
    ffmpegContainer,
    setFfmpegContainer: (value: FFmpegContainer) => setSettings({ ffmpegContainer: value }),
    ffmpegPreset,
    proresProfile,
    setProresProfile: (value: ProResProfile) => setSettings({ proresProfile: value }),
    dnxhrProfile,
    setDnxhrProfile: (value: DnxhrProfile) => setSettings({ dnxhrProfile: value }),
    hapFormat,
    setHapFormat: (value: HapFormat) => setSettings({ hapFormat: value }),
    ffmpegQuality,
    setFfmpegQuality: (value: number) => setSettings({ ffmpegQuality: value }),
    ffmpegBitrate,
    setFfmpegBitrate: (value: number) => setSettings({ ffmpegBitrate: value }),
    ffmpegRateControl,
    setFfmpegRateControl: (value: 'crf' | 'cbr' | 'vbr') => setSettings({ ffmpegRateControl: value }),
    gifColors,
    setGifColors: (value: number) => setSettings({ gifColors: value }),
    gifDither,
    setGifDither: (value: typeof gifDither) => setSettings({ gifDither: value }),
    gifLoop,
    setGifLoop: (value: typeof gifLoop) => setSettings({ gifLoop: value }),
    gifLoopCount,
    setGifLoopCount: (value: number) => setSettings({ gifLoopCount: value }),
    gifPaletteMode,
    setGifPaletteMode: (value: typeof gifPaletteMode) => setSettings({ gifPaletteMode: value }),
    gifOptimize,
    setGifOptimize: (value: boolean) => setSettings({ gifOptimize: value }),
    gifTransparency,
    setGifTransparency: (value: boolean) => setSettings({ gifTransparency: value }),
    gifAlphaThreshold,
    setGifAlphaThreshold: (value: number) => setSettings({ gifAlphaThreshold: value }),
    gifBayerScale,
    setGifBayerScale: (value: number) => setSettings({ gifBayerScale: value }),
    isFFmpegLoading,
    isFFmpegReady,
    ffmpegLoadError,
    includeAlpha,
    setIncludeAlpha: (value: boolean) => setSettings({ includeAlpha: value }),
    stackedAlpha,
    setStackedAlpha: (value: boolean) => setSettings({ stackedAlpha: value }),
    includeAudio,
    setIncludeAudio: (value: boolean) => setSettings({ includeAudio: value }),
    audioOnlyFormat,
    setAudioOnlyFormat: (value: ExportAudioFormat) => setSettings({ audioOnlyFormat: value }),
    audioSampleRate,
    setAudioSampleRate: (value: 44100 | 48000) => setSettings({ audioSampleRate: value }),
    audioBitrate,
    setAudioBitrate: (value: number) => setSettings({ audioBitrate: value }),
    normalizeAudio,
    setNormalizeAudio: (value: boolean) => setSettings({ normalizeAudio: value }),
    videoEnabled,
    setVideoEnabled: (value: boolean) => setSettings({ videoEnabled: value }),
    visualMode,
    setVisualMode: (value: ExportVisualMode) => setSettings({ visualMode: value }),
    imageFormat,
    setImageFormat: (value: ExportImageFormat) => setSettings({ imageFormat: value }),
    imageExportMode,
    setImageExportMode: (value: ExportImageMode) => setSettings({ imageExportMode: value }),
    imageQuality,
    setImageQuality: (value: number) => setSettings({ imageQuality: value }),
    specialContainer,
    setSpecialContainer: (value: ExportSpecialContainer) => setSettings({ specialContainer: value }),
    isExporting,
    setIsExporting,
    progress,
    setProgress,
    ffmpegProgress,
    setFfmpegProgress,
    exportPhase,
    setExportPhase,
    error,
    setError,
    exporter,
    setExporter,
    isSupported,
    isAudioSupported,
    audioCodec,
    isFFmpegSupported,
    isFFmpegMultiThreaded,
    handleResolutionChange,
    loadFFmpeg,
    applyFFmpegPreset,
    handleFFmpegContainerChange,
    handleFFmpegCodecChange,
  };
}
