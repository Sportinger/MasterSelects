import type { TimelineClip } from '../../types/timeline';
import type { MediaFile } from '../../stores/mediaStore';
import type { ClipContextMenuCommandDescriptor } from './utils/clipContextMenu';
import { handleSubmenuHover, handleSubmenuLeave } from '../panels/media/submenuPosition';
import { t } from '../../i18n';

type RunCommand = (command: ClipContextMenuCommandDescriptor) => void;

interface ClipRegenerateContextMenuItemsProps {
  runCommand: RunCommand;
  isVideoMedia: boolean;
  hasSourceAudio: boolean;
  mediaFile: MediaFile | null;
  isGenerating: boolean;
  hasProxy: boolean;
  thumbnailStatus: string;
  hasThumbnailRegenerationSource: boolean;
  isAudioProxyGenerating: boolean;
  hasAudioProxy: boolean;
  audibleAudioClip: TimelineClip | null;
  isAudioAnalysisGenerating: boolean;
  audioAnalysisProgress: number;
  hasSpectrogram: boolean;
}

export function ClipRegenerateContextMenuItems({
  runCommand,
  isVideoMedia,
  hasSourceAudio,
  mediaFile,
  isGenerating,
  hasProxy,
  thumbnailStatus,
  hasThumbnailRegenerationSource,
  isAudioProxyGenerating,
  hasAudioProxy,
  audibleAudioClip,
  isAudioAnalysisGenerating,
  audioAnalysisProgress,
  hasSpectrogram,
}: ClipRegenerateContextMenuItemsProps) {
  if (!isVideoMedia && !hasSourceAudio && !audibleAudioClip) return null;

  return (
    <>
      <div className="context-menu-separator" />
      <div className="context-menu-item has-submenu" onMouseEnter={handleSubmenuHover} onMouseLeave={handleSubmenuLeave}>
        <span>{t('Regenerate')}</span>
        <span className="submenu-arrow">{'▶'}</span>
        <div className="context-submenu">
          {isVideoMedia && (
            <div
              className={`context-menu-item ${!mediaFile || (!isGenerating && !mediaFile.file) || mediaFile.sceneCutStatus === 'analyzing' ? 'disabled' : ''}`}
              onClick={() => runCommand({
                kind: 'proxy-generation',
                action: isGenerating ? 'stop' : 'start',
                options: { force: hasProxy },
                canExecute: Boolean(
                  mediaFile &&
                  (isGenerating || mediaFile.file) &&
                  mediaFile.sceneCutStatus !== 'analyzing'
                ),
              })}
            >
              {isGenerating
                ? t('Stop Proxy Generation ({percent}%)', { percent: mediaFile?.proxyProgress || 0 })
                : hasProxy ? t('Proxy (ready)') : t('Proxy')}
            </div>
          )}
          {isVideoMedia && (
            <div
              className={`context-menu-item ${!mediaFile?.file || isGenerating ? 'disabled' : ''}`}
              onClick={() => runCommand(mediaFile?.sceneCutStatus === 'analyzing'
                ? {
                    kind: 'proxy-generation',
                    action: 'stop',
                    canExecute: Boolean(mediaFile?.file && !isGenerating),
                  }
                : {
                    kind: 'scene-cut-analysis',
                    force: true,
                    canExecute: Boolean(mediaFile?.file && !isGenerating),
                  })}
            >
              {mediaFile?.sceneCutStatus === 'analyzing'
                ? t('Stop Scene Cuts ({percent}%)', { percent: Math.round(mediaFile.sceneCutProgress || 0) })
                : mediaFile?.sceneCutStatus === 'ready'
                  ? t('Scene Cuts ({count} found)', { count: mediaFile.sceneCutAnalysis?.cuts.length ?? 0 })
                  : mediaFile?.sceneCutStatus === 'error'
                    ? t('Scene Cuts (error)')
                    : t('Scene Cuts')}
            </div>
          )}
          {isVideoMedia && (
            <div
              className={`context-menu-item ${thumbnailStatus === 'generating' || !hasThumbnailRegenerationSource ? 'disabled' : ''}`}
              onClick={() => runCommand({
                kind: 'regenerate-thumbnails',
                canExecute: thumbnailStatus !== 'generating' && hasThumbnailRegenerationSource,
              })}
            >
              {thumbnailStatus === 'ready'
                ? t('Thumbnails (ready)')
                : thumbnailStatus === 'generating'
                  ? t('Thumbnails (generating)')
                  : t('Thumbnails')}
            </div>
          )}
          {hasSourceAudio && (
            <div
              className={`context-menu-item ${!mediaFile || isAudioProxyGenerating ? 'disabled' : ''}`}
              onClick={() => runCommand({
                kind: 'audio-proxy-regeneration',
                force: hasAudioProxy,
                canExecute: Boolean(mediaFile && !isAudioProxyGenerating),
              })}
            >
              {isAudioProxyGenerating
                ? t('WAV Audio Proxy ({percent}%)', { percent: mediaFile?.audioProxyProgress || 0 })
                : hasAudioProxy
                  ? t('WAV Audio Proxy (ready)')
                  : t('WAV Audio Proxy')}
            </div>
          )}
          {audibleAudioClip && (
            <div
              className={`context-menu-item ${isAudioAnalysisGenerating ? 'disabled' : ''}`}
              onClick={() => runCommand({
                kind: 'audio-analysis-regeneration',
                analysisKind: 'waveform',
                canExecute: !isAudioAnalysisGenerating,
              })}
            >
              {isAudioAnalysisGenerating
                ? t('Waveform ({percent}%)', { percent: audioAnalysisProgress })
                : audibleAudioClip.waveform?.length
                  ? t('Waveform (ready)')
                  : t('Waveform')}
            </div>
          )}
          {audibleAudioClip && (
            <div
              className={`context-menu-item ${isAudioAnalysisGenerating ? 'disabled' : ''}`}
              onClick={() => runCommand({
                kind: 'audio-analysis-regeneration',
                analysisKind: 'spectral',
                canExecute: !isAudioAnalysisGenerating,
              })}
            >
              {isAudioAnalysisGenerating
                ? t('Spectral ({percent}%)', { percent: audioAnalysisProgress })
                : hasSpectrogram
                  ? t('Spectral (ready)')
                  : t('Spectral')}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

interface ClipAudioAIContextMenuItemsProps {
  runCommand: RunCommand;
  audibleAudioClip: TimelineClip | null;
  canModifyTargets: boolean;
  isStemSeparationActive: boolean;
  stemProgressPercent: number;
  hasStemSeparation: boolean;
  showTranscription: boolean;
  transcriptStatus?: string;
  transcriptProgress?: number;
  transcriptionProviderLabel: string;
  openTranscriptionSettings: () => void;
}

export function ClipAudioAIContextMenuItems({
  runCommand,
  audibleAudioClip,
  canModifyTargets,
  isStemSeparationActive,
  stemProgressPercent,
  hasStemSeparation,
  showTranscription,
  transcriptStatus,
  transcriptProgress,
  transcriptionProviderLabel,
  openTranscriptionSettings,
}: ClipAudioAIContextMenuItemsProps) {
  return (
    <>
      {audibleAudioClip && (
        <>
          <div className="context-menu-separator" />
          <div
            className={`context-menu-item ${isStemSeparationActive || !canModifyTargets ? 'disabled' : ''}`}
            onClick={() => runCommand({
              kind: 'stem-separation',
              force: hasStemSeparation,
              canExecute: canModifyTargets && !isStemSeparationActive,
            })}
          >
            {isStemSeparationActive
              ? t('Separating Stems... {percent}%', { percent: stemProgressPercent })
              : hasStemSeparation
                ? t('Regenerate Stems...')
                : t('Stem Separation...')}
          </div>
          <div
            className={`context-menu-item ${!canModifyTargets ? 'disabled' : ''}`}
            onClick={() => runCommand({ kind: 'music-to-midi', canExecute: canModifyTargets })}
          >
            {t('Music to MIDI...')}
          </div>
        </>
      )}

      {showTranscription && (
        <>
          <div className="context-menu-separator" />
          <div
            className={`context-menu-item ${transcriptStatus === 'transcribing' ? 'disabled' : ''}`}
            onClick={() => runCommand({
              kind: 'transcription',
              transcriptStatus,
              canExecute: transcriptStatus !== 'transcribing',
            })}
          >
            {transcriptStatus === 'transcribing'
              ? t('Transcribing... {percent}%', { percent: transcriptProgress || 0 })
              : transcriptStatus === 'ready'
                ? t('Re-transcribe ({provider})', { provider: t(transcriptionProviderLabel) })
                : t('Transcribe ({provider})', { provider: t(transcriptionProviderLabel) })}
          </div>
          <div className="context-menu-item" onClick={openTranscriptionSettings}>
            {t('Transcription Settings...')}
          </div>
        </>
      )}
    </>
  );
}
