import type { MediaFile } from '../../../../stores/mediaStore';
import { useSettingsStore } from '../../../../stores/settingsStore';

import { TRANSCRIPTION_PROVIDER_LABELS as TRANSCRIPT_PROVIDER_LABELS } from '../../../../services/transcription/effectiveTranscriptionProvider';
import { handleSubmenuHover, handleSubmenuLeave } from '../submenuPosition';
import { t } from '../../../../i18n';

export interface MediaContextRegenerateSubmenuProps {
  mediaFile: MediaFile;
  isVideoFile: boolean;
  isImageFile: boolean;
  hasAudio: boolean;
  isGenerating: boolean;
  hasProxy: boolean;
  isAudioProxyGenerating: boolean;
  hasAudioProxy: boolean;
  isSourceAudioAnalysisGenerating: boolean;
  hasSourceWaveform: boolean;
  hasSourceSpectrogram: boolean;
  onCancelProxyGeneration: (mediaFileId: string) => void;
  onGenerateProxy: (
    mediaFileId: string,
    options: { force?: boolean },
  ) => void;
  onAnalyzeSceneCuts: (mediaFileId: string, options: { force?: boolean }) => void;
  onRegenerateThumbnails: (mediaFile: MediaFile) => void;
  onRegenerateAudioProxy: (mediaFile: MediaFile, force: boolean) => void;
  onRegenerateWaveform: (mediaFile: MediaFile) => void;
  onRegenerateSpectrogram: (mediaFile: MediaFile) => void;
  onTranscribeMedia: (mediaFile: MediaFile) => void;
  onAnalyzeMedia: (mediaFile: MediaFile) => void;
  onClose: () => void;
}

type ArtifactState = { percent: number } | { found: number } | 'ready' | 'error' | null;

/** A regenerate item: its name, followed by the state of the artifact when there is one. */
function withState(name: string, state: ArtifactState): string {
  if (state === null) return name;
  if (state === 'ready') return t('{name} (ready)', { name });
  if (state === 'error') return t('{name} (error)', { name });
  if ('found' in state) return t('{name} ({count} found)', { name, count: state.found });
  return t('{name} ({percent}%)', { name, percent: state.percent });
}

export function MediaContextRegenerateSubmenu({
  mediaFile,
  isVideoFile,
  isImageFile,
  hasAudio,
  isGenerating,
  hasProxy,
  isAudioProxyGenerating,
  hasAudioProxy,
  isSourceAudioAnalysisGenerating,
  hasSourceWaveform,
  hasSourceSpectrogram,
  onCancelProxyGeneration,
  onGenerateProxy,
  onAnalyzeSceneCuts,
  onRegenerateThumbnails,
  onRegenerateAudioProxy,
  onRegenerateWaveform,
  onRegenerateSpectrogram,
  onTranscribeMedia,
  onAnalyzeMedia,
  onClose,
}: MediaContextRegenerateSubmenuProps) {
  const transcriptionProvider = useSettingsStore((state) => state.transcriptionProvider);
  return (
    <>
      <div className="context-menu-separator" />
      <div className="context-menu-item has-submenu" onMouseEnter={handleSubmenuHover} onMouseLeave={handleSubmenuLeave}>
        <span>{t('Regenerate')}</span>
        <span className="submenu-arrow">&#9654;</span>
        <div className="context-submenu">
          {isVideoFile && (
            <div
              className={`context-menu-item ${(!mediaFile.file && !isGenerating) || mediaFile.sceneCutStatus === 'analyzing' ? 'disabled' : ''}`}
              onClick={() => {
                if ((!mediaFile.file && !isGenerating) || mediaFile.sceneCutStatus === 'analyzing') return;
                if (isGenerating) {
                  onCancelProxyGeneration(mediaFile.id);
                } else {
                  onGenerateProxy(mediaFile.id, { force: hasProxy });
                }
                onClose();
              }}
            >
              {isGenerating
                ? t('Stop Proxy Generation ({percent}%)', { percent: mediaFile.proxyProgress || 0 })
                : withState(t('Proxy'), hasProxy ? 'ready' : null)}
            </div>
          )}
          {isVideoFile && (
            <div
              className={`context-menu-item ${!mediaFile.file || isGenerating ? 'disabled' : ''}`}
              onClick={() => {
                if (!mediaFile.file || isGenerating) return;
                if (mediaFile.sceneCutStatus === 'analyzing') {
                  onCancelProxyGeneration(mediaFile.id);
                } else {
                  onAnalyzeSceneCuts(mediaFile.id, { force: true });
                }
                onClose();
              }}
            >
              {mediaFile.sceneCutStatus === 'analyzing'
                ? withState(t('Stop Scene Cuts'), { percent: Math.round(mediaFile.sceneCutProgress || 0) })
                : withState(t('Scene Cuts'), mediaFile.sceneCutStatus === 'ready'
                  ? { found: mediaFile.sceneCutAnalysis?.cuts.length ?? 0 }
                  : mediaFile.sceneCutStatus === 'error'
                    ? 'error'
                    : null)}
            </div>
          )}
          {(isVideoFile || isImageFile) && (
            <div
              className="context-menu-item"
              onClick={() => onRegenerateThumbnails(mediaFile)}
            >
              {withState(t('Thumbnails'), mediaFile.thumbnailUrl ? 'ready' : null)}
            </div>
          )}
          {hasAudio && (
            <div
              className={`context-menu-item ${!mediaFile.file || mediaFile.transcriptStatus === 'transcribing' ? 'disabled' : ''}`}
              onClick={() => {
                if (!mediaFile.file || mediaFile.transcriptStatus === 'transcribing') return;
                onTranscribeMedia(mediaFile);
              }}
            >
              {withState(
                t('Transcript ({provider})', { provider: t(TRANSCRIPT_PROVIDER_LABELS[transcriptionProvider]) }),
                mediaFile.transcriptStatus === 'transcribing'
                  ? { percent: mediaFile.transcriptFusionProgress?.providerProgress?.deepgram.percent ?? Math.round((mediaFile.transcriptCoverage ?? 0) * 100) }
                  : mediaFile.transcriptStatus === 'ready'
                    ? 'ready'
                    : mediaFile.transcriptStatus === 'error'
                      ? 'error'
                      : null,
              )}
            </div>
          )}
          {isVideoFile && (
            <div
              className={`context-menu-item ${!mediaFile.file || mediaFile.analysisStatus === 'analyzing' || mediaFile.faceAnalysisStatus === 'analyzing' ? 'disabled' : ''}`}
              onClick={() => {
                if (!mediaFile.file || mediaFile.analysisStatus === 'analyzing' || mediaFile.faceAnalysisStatus === 'analyzing') return;
                onAnalyzeMedia(mediaFile);
              }}
            >
              {withState(
                t('Video Analysis'),
                mediaFile.analysisStatus === 'analyzing' || mediaFile.faceAnalysisStatus === 'analyzing'
                  ? { percent: Math.round(Math.max(mediaFile.analysisProgress ?? 0, mediaFile.faceAnalysisProgress ?? 0)) }
                  : mediaFile.analysisStatus === 'ready'
                    ? 'ready'
                    : mediaFile.analysisStatus === 'error' || mediaFile.faceAnalysisStatus === 'error'
                      ? 'error'
                      : null,
              )}
            </div>
          )}
          {hasAudio && (
            <div
              className={`context-menu-item ${isAudioProxyGenerating ? 'disabled' : ''}`}
              onClick={() => {
                if (isAudioProxyGenerating) return;
                onRegenerateAudioProxy(mediaFile, hasAudioProxy);
              }}
            >
              {withState(
                t('WAV Audio Proxy'),
                isAudioProxyGenerating ? { percent: mediaFile.audioProxyProgress || 0 } : hasAudioProxy ? 'ready' : null,
              )}
            </div>
          )}
          {hasAudio && (
            <div
              className={`context-menu-item ${isSourceAudioAnalysisGenerating ? 'disabled' : ''}`}
              onClick={() => {
                if (isSourceAudioAnalysisGenerating) return;
                onRegenerateWaveform(mediaFile);
              }}
            >
              {withState(
                t('Waveform'),
                isSourceAudioAnalysisGenerating
                  ? { percent: Math.round(mediaFile.waveformProgress || 0) }
                  : hasSourceWaveform ? 'ready' : null,
              )}
            </div>
          )}
          {hasAudio && (
            <div
              className={`context-menu-item ${isSourceAudioAnalysisGenerating ? 'disabled' : ''}`}
              onClick={() => {
                if (isSourceAudioAnalysisGenerating) return;
                onRegenerateSpectrogram(mediaFile);
              }}
            >
              {withState(t('Spectral'), hasSourceSpectrogram ? 'ready' : null)}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
