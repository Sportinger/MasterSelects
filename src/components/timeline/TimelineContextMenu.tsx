import { useEffect, useCallback, useRef, useState } from 'react';
import { withShortcutHint } from '../../services/shortcutRegistry';
import { handleSubmenuHover, handleSubmenuLeave } from '../panels/media/submenuPosition';
import type { TimelineClip } from '../../types';
import type { MediaFile } from '../../stores/mediaStore';
import { useContextMenuPosition } from '../../hooks/useContextMenuPosition';
import { useMediaStore } from '../../stores/mediaStore';
import { useTimelineStore } from '../../stores/timeline';
import { useSettingsStore, type TranscriptionProvider } from '../../stores/settingsStore';
import { useAccountStore } from '../../stores/accountStore';
import { projectFileService } from '../../services/project/ProjectFileService';
import { thumbnailCacheService } from '../../services/thumbnailCacheService';
import { Logger } from '../../services/logger';
import { downloadBlob } from '../../engine/export';
import { flashBoardMediaBridge } from '../../services/flashboard/FlashBoardMediaBridge';
import { LABEL_COLORS, getLabelHex } from '../panels/media/labelColors';
import { startBatch, endBatch } from '../../stores/historyStore';
import { resolveAudibleAudioClip, resolveAudibleAudioClipId } from '../../services/audio/audioClipResolution';
import { isManualLinkedGroupId } from '../../stores/timeline/helpers/idGenerator';
import { isActiveStemJobPhase } from '../../stores/timeline/helpers/stemSeparationJobPhases';
import {
  type ClipContextMenuCommandDescriptor,
  type ClipContextMenuCommandExecutionContext,
  createClipContextMenuModel,
  downloadClipContextMenuRawFile,
  executeClipContextMenuCommand,
  findMediaFileForClip,
  resolveClipContextMenuLabelTarget,
} from './utils/clipContextMenu';
import {
  createPrimaryMediaObjectUrl,
  getPrimaryMediaObjectUrlKey,
  mediaObjectUrlManager,
} from '../../services/project/mediaObjectUrlManager';
import {
  ClipAudioAIContextMenuItems,
  ClipRegenerateContextMenuItems,
} from './ClipAudioAIContextMenuItems';
import { openMuscriptorDialog } from '../common/muscriptorSetup/dialogController';
import type { TimelineContextMenuProps } from './timelineContextMenuTypes';
import { ClipMarkRegionContextMenuItem } from './ClipMarkRegionContextMenuItem';
import { ClipOriginContextMenuItem } from './ClipOriginContextMenuItem';
import { ClipColorReferenceContextMenuItem } from './ClipColorReferenceContextMenuItem';
import { TimelineRetimeContextMenuItems } from './TimelineRetimeContextMenuItems';

const log = Logger.create('TimelineContextMenu');
const COPY_PROMPT_TOAST_MS = 900;
const TRANSCRIPTION_PROVIDER_LABELS: Record<TranscriptionProvider, string> = {
  local: 'Local Whisper Base',
  openai: 'OpenAI Whisper API',
  deepgram: 'Deepgram',
  hybrid: 'Best Quality: Deepgram + OpenAI',
};

async function copyTextToClipboard(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    try {
      textarea.select();
      document.execCommand('copy');
    } finally {
      document.body.removeChild(textarea);
    }
  }
}

export function TimelineContextMenu({
  contextMenu,
  setContextMenu,
  clipMap,
  selectedClipIds,
  isClipLocked,
  thumbnailsEnabled,
  waveformsEnabled,
  audioDisplayMode,
  clipStemSeparationJobs,
  selectClip: _selectClip,
  removeClip,
  splitClipAtPlayhead,
  rippleDeleteSelection,
  deleteClipSelection,
  deleteGapAtTime,
  toggleClipReverse,
  unlinkGroup,
  linkClips,
  unlinkClips,
  syncClipsViaAudio,
  generateWaveformForClip,
  generateSpectrogramForClip,
  startClipStemSeparation,
  toggleThumbnailsEnabled,
  toggleWaveformsEnabled,
  setAudioDisplayMode,
  convertSolidToMotionShape,
  createSubcompositionFromSelection,
  copyClipEffects,
  pasteClipEffects,
  hasClipboardEffects,
  copyClipColor,
  pasteClipColor,
  hasClipboardColor,
  setMulticamDialogOpen,
  showInExplorer,
}: TimelineContextMenuProps) {
  const { menuRef: contextMenuRef, adjustedPosition: contextMenuPosition } = useContextMenuPosition(contextMenu);
  const playheadPosition = useTimelineStore((state) => state.playheadPosition);
  const showFaceRanges = useTimelineStore((state) => state.showFaceRanges);
  const toggleFaceRanges = useTimelineStore((state) => state.toggleFaceRanges);
  const setClipRenameId = useTimelineStore((state) => state.setClipRenameId);
  const updateClip = useTimelineStore((state) => state.updateClip);
  const [showCopiedPromptToast, setShowCopiedPromptToast] = useState(false);
  const copiedPromptTimeoutRef = useRef<number | null>(null);
  const confirmPromptCopied = useCallback(() => {
    setShowCopiedPromptToast(true);
    if (copiedPromptTimeoutRef.current !== null) {
      window.clearTimeout(copiedPromptTimeoutRef.current);
    }
    copiedPromptTimeoutRef.current = window.setTimeout(() => {
      setShowCopiedPromptToast(false);
      copiedPromptTimeoutRef.current = null;
    }, COPY_PROMPT_TOAST_MS);
  }, []);

  useEffect(() => () => {
    if (copiedPromptTimeoutRef.current !== null) {
      window.clearTimeout(copiedPromptTimeoutRef.current);
    }
  }, []);

  // Get the media file for a clip
  const getMediaFileForClip = useCallback(
    (clipId: string): MediaFile | null => {
      const clip = clipMap.get(clipId);
      return findMediaFileForClip(clip, useMediaStore.getState().files) as MediaFile | null;
    },
    [clipMap]
  );

  // Close context menu when clicking outside or pressing Escape
  useEffect(() => {
    if (!contextMenu) return;

    const handleClickOutside = () => {
      setContextMenu(null);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setContextMenu(null);
      }
    };

    const timeoutId = setTimeout(() => {
      window.addEventListener('click', handleClickOutside);
    }, 0);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      clearTimeout(timeoutId);
      window.removeEventListener('click', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [contextMenu, setContextMenu]);

  const copiedPromptToast = showCopiedPromptToast ? (
    <div className="timeline-copy-prompt-toast" role="status" aria-live="polite">Copied</div>
  ) : null;
  const transcriptionProvider = useSettingsStore((state) => state.transcriptionProvider);
  const openSettings = useSettingsStore((state) => state.openSettings);
  const isSignedIn = useAccountStore((state) => Boolean(state.session?.authenticated));
  const activeTranscriptionProviderLabel = isSignedIn
    ? transcriptionProvider === 'deepgram'
      ? 'Deepgram Cloud'
      : transcriptionProvider === 'hybrid'
        ? 'Best Quality: Deepgram + OpenAI'
        : 'OpenAI Whisper Cloud'
    : TRANSCRIPTION_PROVIDER_LABELS[transcriptionProvider];

  if (!contextMenu) return copiedPromptToast;

  const mediaFile = getMediaFileForClip(contextMenu.clipId);
  const clip = clipMap.get(contextMenu.clipId);
  const generationPrompt = mediaFile ? (flashBoardMediaBridge.getMetadata(mediaFile.id)?.prompt.trim() ?? '') : '';
  const canCopyGenerationPrompt = generationPrompt.length > 0;
  const canPasteEffects = hasClipboardEffects();
  const canPasteColor = hasClipboardColor();
  const menuModel = createClipContextMenuModel({
    clipId: contextMenu.clipId,
    clip,
    clipMap,
    selectedClipIds,
    isClipLocked,
    canPasteEffects,
    canPasteColor,
  });
  const {
    isVideo,
    isAudio,
    isMidi,
    isSolid,
    targetClipIds,
    hasClipLinkTarget,
    canModifyTargets,
    canLinkClips,
    canUnlinkClips,
    effectCopyLabel,
    effectPasteLabel,
    showColorClipboardInEffects,
    showColorClipboardTopLevel,
  } = menuModel;
  const isStoryboard = clip?.source?.type === 'storyboard';
  const isVideoMedia = mediaFile?.type === 'video' || isVideo;
  const hasFaceRanges = Boolean(clip?.analysis?.faceAnalysis?.people.some((person) =>
    person.appearances.some((appearance) => appearance.end >= appearance.start),
  )) || Boolean(clip?.analysis?.frames.some((frame) => (frame.faceCount ?? 0) > 0));
  const canExportCurrentFrame = Boolean(clip && !isAudio && !isMidi);
  const allClips = [...clipMap.values()];
  const syncAudioClipIds = new Set(targetClipIds
    .map((targetClipId) => resolveAudibleAudioClip(allClips, targetClipId)?.audioClip.id)
    .filter((id): id is string => Boolean(id)));
  const canSyncViaAudio = canModifyTargets && syncAudioClipIds.size >= 2;
  const audibleAudioResolution = resolveAudibleAudioClip(allClips, contextMenu.clipId);
  const audibleAudioClip = audibleAudioResolution?.audioClip ?? null;
  const stemSeparationJob = audibleAudioClip ? clipStemSeparationJobs[audibleAudioClip.id] : undefined;
  const isStemSeparationActive = isActiveStemJobPhase(stemSeparationJob?.phase);
  const stemProgressPercent = Math.round(Math.max(0, Math.min(1, stemSeparationJob?.progress ?? 0)) * 100);
  const hasStemSeparation = Boolean(audibleAudioClip?.audioState?.stemSeparation);
  const isGenerating = mediaFile?.proxyStatus === 'generating';
  const hasProxy = mediaFile?.proxyStatus === 'ready';
  const thumbnailStatus = mediaFile ? thumbnailCacheService.getStatus(mediaFile.id) : 'none';
  const hasSourceAudio = Boolean(
    audibleAudioClip ||
    mediaFile?.type === 'audio' ||
    (mediaFile?.type === 'video' && (mediaFile.hasAudio !== false || Boolean(mediaFile.audioCodec)))
  );
  const isAudioProxyGenerating = mediaFile?.audioProxyStatus === 'generating';
  const hasAudioProxy = mediaFile?.audioProxyStatus === 'ready' || mediaFile?.hasProxyAudio === true;
  const audioAnalysisJob = audibleAudioClip?.audioAnalysisJob;
  const isAudioAnalysisGenerating = Boolean(audibleAudioClip?.waveformGenerating || audioAnalysisJob);
  const audioAnalysisProgress = Math.round(Math.max(0, Math.min(100,
    audioAnalysisJob?.progress ?? audibleAudioClip?.waveformProgress ?? 0
  )));
  const hasSpectrogram = Boolean(
    audibleAudioClip?.audioState?.processedAnalysisRefs?.spectrogramTileSetIds?.[0] ||
    audibleAudioClip?.audioState?.sourceAnalysisRefs?.spectrogramTileSetIds?.[0]
  );
  const hasThumbnailRegenerationSource = Boolean(mediaFile && (
    mediaFile.url ||
    mediaFile.file ||
    mediaObjectUrlManager.get(mediaFile.id, getPrimaryMediaObjectUrlKey())
  ));

  const { mediaItemId, currentColor: mediaLabelColor } = resolveClipContextMenuLabelTarget(clip, useMediaStore.getState());
  // Every clip can carry its own label color; the media file's color only shows until it has one.
  const currentColor = clip?.labelColor ?? mediaLabelColor;
  const canSetLabelColor = Boolean(clip);
  const clipboardActions = {
    copyClips: () => useTimelineStore.getState().copyClips(),
    copyClipEffects,
    pasteClipEffects,
    copyClipColor,
    pasteClipColor,
  };
  const timelineActions = {
    splitClipAtPlayhead,
    rippleDeleteSelection,
    deleteClipSelection,
    deleteGapAtTime,
    linkClips,
    unlinkClips,
    syncClipsViaAudio,
    convertSolidToMotionShape,
    setMulticamDialogOpen,
    unlinkGroup,
    toggleClipReverse,
    createSubcompositionFromSelection,
    removeClip,
  };
  const commandContext: ClipContextMenuCommandExecutionContext = {
    clipId: contextMenu.clipId,
    clip,
    clips: allClips,
    targetClipIds,
    mediaFile,
    mediaItemId,
    thumbnailCache: thumbnailCacheService,
    getManagedPrimarySourceUrl: (mediaFileId: string) => mediaObjectUrlManager.get(mediaFileId, getPrimaryMediaObjectUrlKey()),
    createPrimarySourceUrl: (mediaFileId: string, file: File | Blob) => createPrimaryMediaObjectUrl(mediaFileId, file, {
      revokeExisting: false,
    }),
    proxyStore: useMediaStore.getState(),
    labelStore: useMediaStore.getState(),
    setClipLabelColor: (clipIds, color) => {
      const batch = startBatch('Clip label color');
      try {
        for (const id of clipIds) updateClip(id, { labelColor: color === 'none' ? undefined : color });
      } finally {
        if (batch.opened) endBatch();
      }
    },
    clipboardActions,
    timelineActions,
    resolveAudioClipId: (clips, clipId) => resolveAudibleAudioClipId(clips as TimelineClip[], clipId),
    generateWaveformForClip,
    generateSpectrogramForClip,
    startClipStemSeparation,
    openMusicToMidi: openMuscriptorDialog,
    toggleThumbnailsEnabled,
    toggleWaveformsEnabled,
    setAudioDisplayMode,
    loadTranscriber: () => import('../../services/clipTranscriber'),
    exportCurrentFrame: async () => {
      try {
        const { captureCompositionFrameJpegBlob, getCompositionFrameFilename } = await import('../export/captureCompositionFrame');
        const blob = await captureCompositionFrameJpegBlob(playheadPosition);
        if (!blob) throw new Error('Could not export current frame.');
        downloadBlob(blob, getCompositionFrameFilename(clip?.name, playheadPosition));
        return true;
      } catch (error) {
        log.warn('Current frame export failed', error);
        alert(error instanceof Error ? error.message : 'Could not export current frame.');
        return false;
      }
    },
    writeClipboardText: copyTextToClipboard,
    onCopyPromptComplete: confirmPromptCopied,
    showInExplorer,
    notify: (message: string) => alert(message),
    downloadRawFile: downloadClipContextMenuRawFile,
    logDebug: (message: string, value?: unknown) => log.debug(message, value),
    logWarning: (message: string, value?: unknown) => log.warn(message, value),
  };
  const runCommand = (command: ClipContextMenuCommandDescriptor) => {
    void executeClipContextMenuCommand(command, commandContext)
      .then((handled) => {
        if (handled) setContextMenu(null);
      })
      .catch((error) => {
        log.warn('Clip context menu command failed', { command: command.kind, error });
      });
  };

  return (
    <>
      {copiedPromptToast}
      <div
        ref={contextMenuRef}
        className="timeline-context-menu"
        style={{
          position: 'fixed',
          left: contextMenuPosition?.x ?? contextMenu.x,
          top: contextMenuPosition?.y ?? contextMenu.y,
          zIndex: 10000,
        }}
        onClick={(e) => e.stopPropagation()}
      >
      {(isMidi || isStoryboard) && clip && (
        <>
          <div
            className="context-menu-item"
            onClick={() => {
              setClipRenameId(clip.id);
              setContextMenu(null);
            }}
          >
            Rename
          </div>
          <div className="context-menu-separator" />
        </>
      )}
      {isVideo && (
        <div className="context-menu-item has-submenu" onMouseEnter={handleSubmenuHover} onMouseLeave={handleSubmenuLeave}>
          <span>Show in Explorer</span>
          <span className="submenu-arrow">{'\u25B6'}</span>
          <div className="context-submenu">
            <div
              className="context-menu-item"
              onClick={() => runCommand({ kind: 'show-in-explorer', explorerType: 'raw', canExecute: Boolean(mediaFile) })}
            >
              Raw {mediaFile?.hasFileHandle && '(has path)'}
            </div>
            <div
              className={`context-menu-item ${!hasProxy ? 'disabled' : ''}`}
              onClick={() => runCommand({ kind: 'show-in-explorer', explorerType: 'proxy', canExecute: Boolean(mediaFile && hasProxy) })}
            >
              Proxy{' '}
              {!hasProxy
                ? '(not available)'
                : projectFileService.isProjectOpen()
                ? `(${projectFileService.getProjectData()?.name}/Proxy)`
                : '(IndexedDB)'}
            </div>
          </div>
        </div>
      )}

      <ClipRegenerateContextMenuItems
        runCommand={runCommand}
        isVideoMedia={isVideoMedia}
        hasSourceAudio={hasSourceAudio}
        mediaFile={mediaFile}
        isGenerating={isGenerating}
        hasProxy={hasProxy}
        thumbnailStatus={thumbnailStatus}
        hasThumbnailRegenerationSource={hasThumbnailRegenerationSource}
        isAudioProxyGenerating={isAudioProxyGenerating}
        hasAudioProxy={hasAudioProxy}
        audibleAudioClip={audibleAudioClip}
        isAudioAnalysisGenerating={isAudioAnalysisGenerating}
        audioAnalysisProgress={audioAnalysisProgress}
        hasSpectrogram={hasSpectrogram}
      />

      {(isVideo || isAudio) && (
        <>
          <div className="context-menu-separator" />
          {isVideo && (
            <>
              <div
                className={`context-menu-item ${thumbnailsEnabled ? 'checked' : ''}`}
                onClick={() => runCommand({ kind: 'toggle-thumbnails', canExecute: true })}
              >
                {thumbnailsEnabled ? '\u2713 ' : ''}Show Thumbnail
              </div>
              {hasFaceRanges && (
                <div
                  className={`context-menu-item ${showFaceRanges ? 'checked' : ''}`}
                  onClick={() => {
                    toggleFaceRanges();
                    setContextMenu(null);
                  }}
                >
                  {showFaceRanges ? '\u2713 ' : ''}Face Ranges
                </div>
              )}
            </>
          )}
          {isAudio && (
            <>
              <div
                className={`context-menu-item ${waveformsEnabled ? 'checked' : ''}`}
                onClick={() => runCommand({ kind: 'toggle-waveforms', canExecute: true })}
              >
                {waveformsEnabled ? '\u2713 ' : ''}Waveforms
              </div>
              <div className="context-menu-item has-submenu" onMouseEnter={handleSubmenuHover} onMouseLeave={handleSubmenuLeave}>
                <span>Audio Display</span>
                <span className="submenu-arrow">{'\u25B6'}</span>
                <div className="context-submenu">
                  {([
                    ['compact', 'Compact Audio'],
                    ['detailed', 'Detailed Audio'],
                    ['spectral', 'Spectral Audio'],
                  ] as const).map(([mode, label]) => (
                    <div
                      key={mode}
                      className={`context-menu-item ${audioDisplayMode === mode ? 'checked' : ''}`}
                      onClick={() => runCommand({ kind: 'set-audio-display-mode', mode, canExecute: true })}
                    >
                      {audioDisplayMode === mode ? '\u2713 ' : ''}{label}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </>
      )}

      {canExportCurrentFrame && (
        <>
          <div className="context-menu-separator" />
          <div
            className="context-menu-item"
            onClick={() => runCommand({ kind: 'export-current-frame', canExecute: true })}
          >
            Export Current Frame
          </div>
        </>
      )}

      <div className="context-menu-separator" />
      <div
        className={`context-menu-item ${!canCopyGenerationPrompt ? 'disabled' : ''}`}
        onClick={() => runCommand({
          kind: 'copy-generation-prompt',
          prompt: generationPrompt,
          canExecute: canCopyGenerationPrompt,
        })}
      >
        Copy Prompt
      </div>

      <div className="context-menu-separator" />
      <div className="context-menu-item has-submenu" onMouseEnter={handleSubmenuHover} onMouseLeave={handleSubmenuLeave}>
        <span>Effects</span>
        <span className="submenu-arrow">{'\u25B6'}</span>
        <div className="context-submenu">
          <div
            className="context-menu-item"
            onClick={() => runCommand({ kind: 'clipboard', command: 'copy-effects', canExecute: Boolean(clip) })}
          >
            {effectCopyLabel}
          </div>
          <div
            className={`context-menu-item ${!canPasteEffects || !canModifyTargets ? 'disabled' : ''}`}
            onClick={() => runCommand({ kind: 'clipboard', command: 'paste-effects', canExecute: canPasteEffects && canModifyTargets })}
          >
            {effectPasteLabel}
          </div>
          {showColorClipboardInEffects && (
            <>
              <div className="context-menu-separator" />
              <div
                className="context-menu-item"
                onClick={() => runCommand({ kind: 'clipboard', command: 'copy-color', canExecute: Boolean(clip) })}
              >
                Copy Color
              </div>
              <div
                className={`context-menu-item ${!canPasteColor || !canModifyTargets ? 'disabled' : ''}`}
                onClick={() => runCommand({ kind: 'clipboard', command: 'paste-color', canExecute: canPasteColor && canModifyTargets })}
              >
                Paste Color
              </div>
            </>
          )}
        </div>
      </div>
      {showColorClipboardTopLevel && (
        <>
          <div
            className="context-menu-item"
            onClick={() => runCommand({ kind: 'clipboard', command: 'copy-color', canExecute: Boolean(clip) })}
          >
            Copy Color
          </div>
          <div
            className={`context-menu-item ${!canPasteColor || !canModifyTargets ? 'disabled' : ''}`}
            onClick={() => runCommand({ kind: 'clipboard', command: 'paste-color', canExecute: canPasteColor && canModifyTargets })}
          >
            Paste Color
          </div>
        </>
      )}

      <div className="context-menu-separator" />
      <div
        className={`context-menu-item ${!clip ? 'disabled' : ''}`}
        onClick={() => runCommand({ kind: 'clipboard', command: 'copy-clips', canExecute: Boolean(clip) })}
      >
        Copy
      </div>
      <div
        className={`context-menu-item ${!canModifyTargets ? 'disabled' : ''}`}
        onClick={() => runCommand({ kind: 'timeline', command: 'split-at-playhead', canExecute: canModifyTargets })}
      >
        {withShortcutHint('Split at Playhead', 'edit.splitAtPlayhead')}
      </div>
      <div
        className={`context-menu-item ${!canModifyTargets ? 'disabled' : ''}`}
        onClick={() => runCommand({ kind: 'timeline', command: 'ripple-delete', canExecute: canModifyTargets })}
      >
        Ripple Delete
      </div>
      <div
        className={`context-menu-item ${!canModifyTargets || !clip ? 'disabled' : ''}`}
        onClick={() => runCommand({ kind: 'timeline', command: 'delete-gap-at-clip-start', canExecute: canModifyTargets && Boolean(clip) })}
      >
        Delete Gap at Clip Start
      </div>

      {(targetClipIds.length >= 2 || hasClipLinkTarget || syncAudioClipIds.size >= 2) && (
        <>
          <div className="context-menu-separator" />
          {syncAudioClipIds.size >= 2 && (
            <div
              className={`context-menu-item ${!canSyncViaAudio ? 'disabled' : ''}`}
              onClick={() => runCommand({ kind: 'timeline', command: 'sync-via-audio', canExecute: canSyncViaAudio })}
            >
              Sync via Audio
            </div>
          )}
          {targetClipIds.length >= 2 && (
            <div
              className={`context-menu-item ${!canLinkClips ? 'disabled' : ''}`}
              onClick={() => runCommand({ kind: 'timeline', command: 'link-clips', canExecute: canLinkClips })}
            >
              Link Clips
            </div>
          )}
          {hasClipLinkTarget && (
            <div
              className={`context-menu-item ${!canUnlinkClips ? 'disabled' : ''}`}
              onClick={() => runCommand({ kind: 'timeline', command: 'unlink-clips', canExecute: canUnlinkClips })}
            >
              Unlink Clips
            </div>
          )}
        </>
      )}

      {isSolid && (
        <>
          <div className="context-menu-separator" />
          <div
            className={`context-menu-item ${!canModifyTargets ? 'disabled' : ''}`}
            onClick={() => runCommand({ kind: 'timeline', command: 'convert-solid-to-motion-shape', canExecute: canModifyTargets })}
          >
            Convert Solid to Motion Shape
          </div>
        </>
      )}

      {clip?.linkedGroupId && !isManualLinkedGroupId(clip.linkedGroupId) && (
        <div
          className={`context-menu-item ${!canModifyTargets ? 'disabled' : ''}`}
          onClick={() => runCommand({ kind: 'timeline', command: 'unlink-multicam-group', canExecute: canModifyTargets })}
        >
          Unlink from Multicam
        </div>
      )}

      {clip && (isVideo || isAudio || clip.isComposition) && <TimelineRetimeContextMenuItems
        clip={clip} canModify={canModifyTargets} showReverse={isVideo || isAudio}
        onReverse={() => runCommand({ kind: 'timeline', command: 'toggle-reverse', canExecute: canModifyTargets })}
        onDone={() => setContextMenu(null)}
      />}
      <ClipMarkRegionContextMenuItem clip={clip} onDone={() => setContextMenu(null)} />
      <ClipOriginContextMenuItem clip={clip} canModify={canModifyTargets} onDone={() => setContextMenu(null)} />
      <ClipColorReferenceContextMenuItem clip={clip} onDone={() => setContextMenu(null)} />
      <div
        className={`context-menu-item ${!canModifyTargets ? 'disabled' : ''}`}
        onClick={() => runCommand({ kind: 'timeline', command: 'create-subcomposition', canExecute: canModifyTargets })}
      >
        Create Subcomposition
      </div>

      <ClipAudioAIContextMenuItems
        runCommand={runCommand}
        audibleAudioClip={audibleAudioClip}
        canModifyTargets={canModifyTargets}
        isStemSeparationActive={isStemSeparationActive}
        stemProgressPercent={stemProgressPercent}
        hasStemSeparation={hasStemSeparation}
        showTranscription={isVideo || isAudio}
        transcriptStatus={clip?.transcriptStatus}
        transcriptProgress={clip?.transcriptProgress}
        transcriptionProviderLabel={activeTranscriptionProviderLabel}
        openTranscriptionSettings={() => {
          openSettings('transcription');
          setContextMenu(null);
        }}
      />

      {/* Clip color picker — colors the clip(s) themselves, independent of the media file */}
      <div className="context-menu-separator" />
      <div className={`context-menu-item has-submenu ${!canSetLabelColor ? 'disabled' : ''}`} onMouseEnter={handleSubmenuHover} onMouseLeave={handleSubmenuLeave}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span
            className="clip-color-indicator"
            style={{
              background: currentColor !== 'none' ? getLabelHex(currentColor) : 'var(--bg-tertiary)',
              width: 10,
              height: 10,
              borderRadius: 2,
              border: '1px solid rgba(255,255,255,0.2)',
              flexShrink: 0,
            }}
          />
          Label Color
        </span>
        <span className="submenu-arrow">{'\u25B6'}</span>
        <div className="context-submenu clip-color-submenu">
          <div className="clip-color-grid">
            {LABEL_COLORS.map(c => (
              <span
                key={c.key}
                className={`label-picker-swatch ${c.key === 'none' ? 'none' : ''} ${currentColor === c.key ? 'active' : ''}`}
                title={c.name}
                style={{ background: c.key === 'none' ? 'var(--bg-tertiary)' : c.hex }}
                onClick={() => runCommand({ kind: 'label-color', color: c.key, canExecute: canSetLabelColor })}
              >
                {c.key === 'none' && <span className="label-picker-x">&times;</span>}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="context-menu-separator" />
      <div
        className={`context-menu-item danger ${!canModifyTargets ? 'disabled' : ''}`}
        onClick={() => runCommand({ kind: 'timeline', command: 'delete-clip', canExecute: canModifyTargets })}
      >
        Delete Clip From Timeline
      </div>
      </div>
    </>
  );
}
