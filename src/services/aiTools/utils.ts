// AI Tools Utilities

import { useTimelineStore } from '../../stores/timeline';
import { useSettingsStore } from '../../stores/settingsStore';
import { useMediaStore } from '../../stores/mediaStore';
import { NativeHelperClient } from '../nativeHelper';
import { renderHostPort } from '../render/renderHostPort';
import type { TimelineClip, TimelineTrack } from '../../stores/timeline/types';
import { clipHasTranscript } from '../transcription/clipTranscriptResolver';
import type { ToolResult } from './types';
import type { PropertyAuthoringContext } from '../../types/propertyRegistry';
import { propertyRegistry } from '../properties';
import { propertyValueFromStorage } from '../properties/propertyAuthoring';
import {
  captureRenderHostFrame,
  type PreviewCaptureMode,
} from './previewCapture';
import { HIDDEN_TAB_NOT_RENDERING, nextPreviewFrame } from './hiddenTabRender';

function waitForTimeout(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}


async function drawDataUrlToCanvas(
  ctx: CanvasRenderingContext2D,
  dataUrl: string,
  dx: number,
  dy: number,
  dw: number,
  dh: number
): Promise<void> {
  const image = new Image();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error('Failed to decode captured preview frame'));
    image.src = dataUrl;
  });
  ctx.drawImage(image, dx, dy, dw, dh);
}

// Helper to capture frames at multiple times and combine into a grid image
export async function captureFrameGrid(
  times: number[],
  columns: number,
  timelineStore: ReturnType<typeof useTimelineStore.getState>,
  options: {
    settleMs?: number;
    mode?: PreviewCaptureMode;
    /** Waits until every video layer shows `time` (e.g. waitForPreviewFrameReady); its answer is reported per frame. */
    waitForFrame?: (time: number) => Promise<{ ready: boolean; missingLayers: readonly { clipId: string; reason: string }[]; reason?: string }>;
  } = {}
): Promise<ToolResult> {
  // Cells follow the composition's aspect (a 9:16 frame is not squeezed into 16:9) within 320 px.
  const composition = useMediaStore.getState().getActiveComposition();
  const aspect = composition?.width && composition?.height ? composition.width / composition.height : 16 / 9;
  const frameWidth = aspect >= 1 ? 320 : Math.max(1, Math.round(320 * aspect));
  const frameHeight = aspect >= 1 ? Math.max(1, Math.round(320 / aspect)) : 320;
  const rows = Math.ceil(times.length / columns);
  const settleMs = Math.max(50, Math.min(1500, Math.round(options.settleMs ?? 140)));
  const mode = options.mode ?? 'auto';

  // Create canvas for the grid
  const gridCanvas = document.createElement('canvas');
  gridCanvas.width = frameWidth * columns;
  gridCanvas.height = frameHeight * rows;
  const gridCtx = gridCanvas.getContext('2d');

  if (!gridCtx) {
    return { success: false, error: 'Failed to create canvas context' };
  }

  // Fill with dark background
  gridCtx.fillStyle = '#1a1a1a';
  gridCtx.fillRect(0, 0, gridCanvas.width, gridCanvas.height);

  const originalPosition = timelineStore.playheadPosition;
  let hiddenTab = false;
  const frameReady: { time: number; ready: boolean; missingLayers: readonly { clipId: string; reason: string }[]; reason?: string }[] = [];

  try {
    // Capture each frame
    for (let i = 0; i < times.length; i++) {
      const time = times[i];
      const col = i % columns;
      const row = Math.floor(i / columns);

      // Move playhead and give nested video providers enough time to settle.
      // In a hidden tab the browser pauses animation frames; nextPreviewFrame renders directly then.
      timelineStore.setPlayheadPosition(Math.max(0, time));
      renderHostPort.requestRender();
      const first = await nextPreviewFrame();
      if (options.waitForFrame) frameReady.push({ time, ...(await options.waitForFrame(time)) });
      await waitForTimeout(settleMs);
      renderHostPort.requestRender();
      const second = await nextPreviewFrame();
      if (first === 'not-rendered' || second === 'not-rendered') {
        return { success: false, error: HIDDEN_TAB_NOT_RENDERING, data: { frameTime: time, requestedMode: mode, hiddenTab: true } };
      }
      hiddenTab ||= second === 'rendered-directly';

      const capture = await captureRenderHostFrame(mode);
      if (!capture.success) {
        return {
          success: false,
          error: capture.error,
          data: {
            frameTime: time,
            requestedMode: mode,
          },
        };
      }
      await drawDataUrlToCanvas(
        gridCtx,
        capture.dataUrl,
        col * frameWidth,
        row * frameHeight,
        frameWidth,
        frameHeight
      );

      // Draw time label
      gridCtx.fillStyle = 'rgba(0, 0, 0, 0.7)';
      gridCtx.fillRect(col * frameWidth, row * frameHeight + frameHeight - 20, frameWidth, 20);
      gridCtx.fillStyle = '#ffffff';
      gridCtx.font = '12px monospace';
      gridCtx.fillText(
        `${time.toFixed(2)}s`,
        col * frameWidth + 5,
        row * frameHeight + frameHeight - 6
      );

      // Draw separator line between "before" and "after" rows if this is a cut preview
      if (i === columns - 1 && rows === 2) {
        gridCtx.strokeStyle = '#ff4444';
        gridCtx.lineWidth = 2;
        gridCtx.beginPath();
        gridCtx.moveTo(0, frameHeight);
        gridCtx.lineTo(gridCanvas.width, frameHeight);
        gridCtx.stroke();
      }
    }

    // Convert to PNG
    const dataUrl = gridCanvas.toDataURL('image/png');

    return {
      success: true,
      data: {
        width: gridCanvas.width,
        height: gridCanvas.height,
        frameCount: times.length,
        gridSize: `${columns}x${rows}`,
        requestedMode: mode,
        ...(hiddenTab ? { hiddenTab } : {}),
        ...(options.waitForFrame ? { frameReady } : {}),
        ...(frameReady.some(frame => !frame.ready) ? {
          warning: 'Not every video layer showed its moment in these frames: '
            + frameReady.filter(frame => !frame.ready)
              .map(frame => `${frame.time.toFixed(2)}s (${frame.reason ?? frame.missingLayers.map(layer => `${layer.clipId} ${layer.reason}`).join(', ')})`)
              .join('; '),
        } : {}),
        dataUrl,
      },
    };
  } finally {
    timelineStore.setPlayheadPosition(originalPosition);
    renderHostPort.requestRender();
  }
}

// Helper to format clip info for AI
export function formatClipInfo(
  clip: TimelineClip,
  track: TimelineTrack | undefined,
  authoringContext: PropertyAuthoringContext,
) {
  const authoringPosition = Object.fromEntries(
    (['x', 'y', 'z'] as const).map((axis) => {
      const path = `position.${axis}`;
      const descriptor = propertyRegistry.getDescriptor(path, clip);
      if (!descriptor) throw new Error(`Property not found for clip: ${path}`);
      const value = propertyValueFromStorage(
        descriptor,
        clip.transform.position[axis],
        authoringContext,
      );
      if (typeof value !== 'number') {
        throw new Error(`${path} did not resolve to a numeric authoring value`);
      }
      return [axis, value];
    }),
  ) as TimelineClip['transform']['position'];

  return {
    id: clip.id,
    name: clip.name,
    trackId: clip.trackId,
    trackName: track?.name || 'Unknown',
    trackType: track?.type || 'unknown',
    startTime: clip.startTime,
    endTime: clip.startTime + clip.duration,
    duration: clip.duration,
    inPoint: clip.inPoint,
    outPoint: clip.outPoint,
    speed: clip.speed ?? 1,
    reversed: clip.reversed ?? false,
    sourceType: clip.source?.type,
    signalAssetId: clip.signalAssetId,
    signalRefId: clip.signalRefId,
    signalRenderAdapterId: clip.signalRenderAdapterId,
    transitionIn: clip.transitionIn ? { ...clip.transitionIn } : undefined,
    transitionOut: clip.transitionOut ? { ...clip.transitionOut } : undefined,
    hasAnalysis: clip.analysisStatus === 'ready',
    analysisStatus: clip.analysisStatus ?? 'none',
    faceAnalysisStatus: clip.faceAnalysisStatus ?? 'none',
    faceAnalysisProgress: clip.faceAnalysisProgress ?? 0,
    faceAnalysisError: clip.faceAnalysisStatus === 'error' ? clip.faceAnalysisMessage : undefined,
    uniquePeople: clip.analysis?.faceAnalysis?.people.length ?? 0,
    faceObservationCount: clip.analysis?.faceAnalysis?.observationCount ?? 0,
    hasTranscript: clipHasTranscript(clip),
    transcriptStatus: clip.transcriptStatus ?? 'none',
    transcriptProgress: clip.transcriptProgress ?? 0,
    transcriptMessage: clip.transcriptMessage,
    // Transform info
    transform: {
      ...structuredClone(clip.transform),
      position: authoringPosition,
    },
    storedTransform: structuredClone(clip.transform),
    transformAuthoring: {
      compositionId: authoringContext.compositionId,
      positionUnit: authoringContext.positionUnitMode === 'composition-pixels'
        ? 'px'
        : 'scene-unit',
      positionStorageUnit: authoringContext.positionUnitMode === 'composition-pixels'
        ? 'normalized-half-extent'
        : 'scene-unit',
      coordinateSpace: authoringContext.positionUnitMode === 'composition-pixels'
        ? 'composition-center'
        : 'scene',
    },
    // Effects count
    effectsCount: clip.effects?.length || 0,
  };
}

// Helper to format track info for AI
export function formatTrackInfo(track: TimelineTrack, clips: TimelineClip[]) {
  const trackClips = clips.filter(c => c.trackId === track.id);
  return {
    id: track.id,
    name: track.name,
    type: track.type,
    visible: track.visible,
    muted: track.muted,
    solo: track.solo,
    // Innermost track group; only present on grouped tracks.
    ...(track.trackGroupId ? { trackGroupId: track.trackGroupId } : {}),
    clipCount: trackClips.length,
    clips: trackClips.map(c => ({
      id: c.id,
      name: c.name,
      startTime: c.startTime,
      endTime: c.startTime + c.duration,
      duration: c.duration,
      // agent-kernel WP2: source-space + linkage identity for the kernel adapter
      inPoint: c.inPoint,
      outPoint: c.outPoint,
      linkedClipId: c.linkedClipId,
      mediaId: c.mediaFileId ?? c.source?.mediaFileId,
      sourceType: c.source?.type,
      signalAssetId: c.signalAssetId,
      signalRefId: c.signalRefId,
      signalRenderAdapterId: c.signalRenderAdapterId,
      transitionIn: c.transitionIn ? { ...c.transitionIn } : undefined,
      transitionOut: c.transitionOut ? { ...c.transitionOut } : undefined,
      hasAnalysis: c.analysisStatus === 'ready',
      hasTranscript: clipHasTranscript(c),
      transcriptStatus: c.transcriptStatus ?? 'none',
      transcriptProgress: c.transcriptProgress ?? 0,
    })),
  };
}

// Helper to get a quick summary for AI context
export function getQuickTimelineSummary(): string {
  const { tracks, clips, playheadPosition, duration, selectedClipIds } = useTimelineStore.getState();

  const videoTracks = tracks.filter(t => t.type === 'video');
  const audioTracks = tracks.filter(t => t.type === 'audio');
  const videoClips = clips.filter(c => videoTracks.some(t => t.id === c.trackId));
  const audioClips = clips.filter(c => audioTracks.some(t => t.id === c.trackId));

  // Selected clip info
  const selectedCount = selectedClipIds.size;
  let selectedInfo = '';
  if (selectedCount > 0) {
    const selectedClip = clips.find(c => selectedClipIds.has(c.id));
    if (selectedClip) {
      const track = tracks.find(t => t.id === selectedClip.trackId);
      selectedInfo = ` Selected: "${selectedClip.name}" on ${track?.name || 'unknown track'}.`;
      selectedInfo += ` Face analysis: ${selectedClip.faceAnalysisStatus ?? 'none'}`
        + (selectedClip.analysis?.faceAnalysis
          ? ` (${selectedClip.analysis.faceAnalysis.people.length} anonymous people).`
          : '.');
      if (selectedClip.faceAnalysisStatus === 'error' && selectedClip.faceAnalysisMessage) {
        selectedInfo += ` Error: ${selectedClip.faceAnalysisMessage}`;
      }
      if (selectedCount > 1) {
        selectedInfo = ` ${selectedCount} clips selected, first: "${selectedClip.name}" on ${track?.name || 'unknown track'}.`;
      }
    }
  }

  // YouTube / NativeHelper status
  const nativeConnected = NativeHelperClient.isConnected();
  const hasYouTubeKey = !!useSettingsStore.getState().youtubeApiKey;
  const ytStatus = nativeConnected
    ? `Native Helper: connected (downloads available).`
    : `Native Helper: not connected (downloads unavailable).`;
  const ytKeyStatus = hasYouTubeKey ? '' : ' YouTube API key not set.';
  const describeTrackIds = (trackList: typeof tracks): string => {
    const maximum = 24;
    const listed = trackList.slice(0, maximum).map((track) => (
      `${track.id}${track.locked ? '[locked]' : ''}${track.visible === false ? '[hidden]' : ''}`
    ));
    return `${listed.join(', ')}${trackList.length > maximum ? `, +${trackList.length - maximum} more` : ''}`;
  };
  const trackIds = ` Video track IDs (TOPMOST-FIRST; earlier entries composite above later entries): ${describeTrackIds(videoTracks) || 'none'}. Audio track IDs: ${describeTrackIds(audioTracks) || 'none'}.`;

  return `Timeline: ${videoTracks.length} video tracks (${videoClips.length} clips), ${audioTracks.length} audio tracks (${audioClips.length} clips). Playhead at ${playheadPosition.toFixed(2)}s, duration ${duration.toFixed(2)}s.${trackIds}${selectedInfo} ${ytStatus}${ytKeyStatus}`;
}
