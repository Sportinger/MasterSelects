// AI Tool Handlers - Main dispatcher

import { useTimelineStore } from '../../../stores/timeline';
import { useMediaStore } from '../../../stores/mediaStore';
import {
  FACTORY_AUDIO_EDIT_LAYOUT_ID,
  FACTORY_VIDEO_EDIT_LAYOUT_ID,
  useDockStore,
} from '../../../stores/dockStore';
import { isLegacyMobileDockLayoutEnabled } from '../../../stores/dockStore/legacyMobileLayout';
import { getWorkspaceOverLayout } from '../../../stores/dockStore/overLayoutMode';
import type { ToolResult } from '../types';
import { handleSearchNodeCatalog, handleGetNodeDefinitions } from './nodeCatalog';
import { handleFocusNodeGraph } from './focusNodeGraph';
import { handleCreateImageNodeGraph, handleGetOperatorGraph, handleEditOperatorGraph } from './operatorGraph';
import type { CallerContext } from '../policy';
import { normalizeToolName } from '../policy';
import {
  handleClickAppControl,
  handleFillAppControl,
  handleProbeSameOriginRequest,
  handleProfileAppInteraction,
} from './appDebug';

// Import handlers by category
import {
  handleGetTimelineRangeSelection,
  handleGetTimelineState,
  handleGetTimelineTranscript,
  handleSetPlayhead,
  handleSetInOutPoints,
} from './timeline';
import { handleVerifyTimelineInvariants } from './verifyTimelineInvariants';

import {
  handleGetClipDetails,
  handleGetClipsInTimeRange,
  handleSplitClip,
  handleDeleteClip,
  handleDeleteClips,
  handleCutRangesFromClip,
  handleMoveClip,
  handleTrimClip,
  handleSplitClipEvenly,
  handleSplitClipAtTimes,
  handleReorderClips,
  handleSelectClips,
  handleClearSelection,
  handleAddClipSegment,
  handleAddCompositionClip,
} from './clips';

import {
  handleCreateTrack,
  handleRenameTrack,
  handleDeleteTrack,
  handleSetTrackVisibility,
  handleSetTrackMuted,
} from './tracks';
import {
  handleCreateTrackGroup,
  handleMoveTracksToGroup,
  handleRenameTrackGroup,
  handleSetTrackGroupCollapsed,
  handleSetTrackGroupState,
  handleUngroupTracks,
} from './trackGroups';

import {
  handleGetClipAnalysis,
  handleGetClipFaceAnalysis,
  handleGetClipTranscript,
  handleFindSilentSections,
  handleFindLowQualitySections,
  handleStartClipAnalysis,
  handleStartClipFaceAnalysis,
  handleStartClipTranscription,
} from './analysis';
import {
  handleAssignClipFaceReviewCandidate,
  handleMergeClipFacePeople,
  handleMoveClipFaceAppearance,
} from './faceAnalysisCorrections';

import {
  handleCaptureFrame,
  handleGetCutPreviewQuad,
  handleGetFramesAtTimes,
} from './preview';

import {
  handleGetMediaPreviewFrames,
  handleGetMediaItems,
  handleGetMediaTranscript,
  handleCreateMediaFolder,
  handleRenameMediaItem,
  handleDeleteMediaItem,
  handleMoveMediaItems,
  handleCreateComposition,
  handleOpenComposition,
  handleDuplicateComposition,
  handleSelectMediaItems,
  handleStartMediaAnalysis,
  handleStartMediaTranscription,
  handleImportLocalFiles,
  handleListLocalFiles,
} from './media';

import {
  handleSearchYouTube,
  handleListVideoFormats,
  handleDownloadAndImportVideo,
  handleGetYouTubeVideos,
} from './youtube';

import { handleSetClipSourceRect, handleSetTransform } from './transform';

import {
  handleListEffects,
  handleAddEffect,
  handleRemoveEffect,
  handleUpdateEffect,
} from './effects';

import {
  handleGetKeyframes,
  handleAddKeyframe,
  handleRemoveKeyframe,
} from './keyframes';

import {
  handleGetTextProperties,
  handleCreateTextClip,
  handleUpdateTextProperties,
  handleSetTextBox,
  handleAddTextBoundsKeyframe,
} from './text';

import {
  handlePlay,
  handlePause,
  handleSimulateFrameKeypresses,
  handleSimulateScrub,
  handleSimulatePlayback,
  handleSimulatePlaybackPulses,
  handleSimulatePlaybackPath,
  handleSetClipSpeed,
  handleUndo,
  handleRedo,
  handleAddMarker,
  handleGetMarkers,
  handleRemoveMarker,
} from './playback';

import {
  handleAddTransition,
  handleRemoveTransition,
} from './transitions';

import {
  handleGetMasks,
  handleAddRectangleMask,
  handleAddEllipseMask,
  handleAddMask,
  handleRemoveMask,
  handleUpdateMask,
  handleAddVertex,
  handleRemoveVertex,
  handleUpdateVertex,
} from './masks';

import {
  handleGetStats,
  handleGetAudioDiagnostics,
  handleGetLogs,
  handleGetRuntimeDiagnostics,
  handleGetPlaybackTrace,
  handleGetStatsHistory,
  handleClearRuntimeDiagnostics,
  handlePurgePlaybackPath,
} from './stats';
import { handleSamplePlaybackFramePacing } from './framePacing';
import { handleRunMotionDesignMd0Evidence } from '../motionDesignMd0Evidence';
import { handleSetRenderHostMode } from './renderHost';
import { handleGetCaptureState } from './capture';
import { handleRunWorkerFirstRenderCapabilityProbe } from '../workerFirstCapabilityProbeBridge';
import { handleRunWorkerFirstBakeGoldenFixture } from '../workerFirstBakeGoldenFixture';
import { handleRunWorkerFirstBakeShadowParity } from '../workerFirstBakeShadowParity';
import { handleRunWorkerFirstEffectsMasksTransitionsGoldenFixture } from '../workerFirstEffectsMasksTransitionsGoldenFixture';
import { handleRunWorkerFirstEffectsMasksTransitionsShadowParity } from '../workerFirstEffectsMasksTransitionsShadowParity';
import { handleRunWorkerFirstExportGoldenFixture } from '../workerFirstExportGoldenFixture';
import { handleRunWorkerFirstExportShadowParity } from '../workerFirstExportShadowParity';
import { handleCaptureWorkerFirstGoldenFixtureFingerprint } from '../workerFirstGoldenFixtureBridge';
import { handleRunWorkerFirstHtmlProviderGoldenFixture } from '../workerFirstHtmlProviderGoldenFixture';
import { handleRunWorkerFirstHtmlProviderShadowParity } from '../workerFirstHtmlProviderShadowParity';
import { handleRunWorkerFirstJpegProxyGoldenFixture } from '../workerFirstJpegProxyGoldenFixture';
import { handleRunWorkerFirstJpegProxyShadowParity } from '../workerFirstJpegProxyShadowParity';
import { handleRunWorkerFirstMultiTargetOutputSliceGoldenFixture } from '../workerFirstMultiTargetOutputSliceGoldenFixture';
import { handleRunWorkerFirstMultiTargetOutputSliceShadowParity } from '../workerFirstMultiTargetOutputSliceShadowParity';
import { handleRunWorkerFirstMultiVideoGoldenFixture } from '../workerFirstMultiVideoGoldenFixture';
import { handleRunWorkerFirstMultiVideoShadowParity } from '../workerFirstMultiVideoShadowParity';
import { handleRunWorkerFirstNestedCompsGoldenFixture } from '../workerFirstNestedCompsGoldenFixture';
import { handleRunWorkerFirstNestedCompsShadowParity } from '../workerFirstNestedCompsShadowParity';
import { handleRunWorkerFirstRamCacheGoldenFixture } from '../workerFirstRamCacheGoldenFixture';
import { handleRunWorkerFirstRamCacheShadowParity } from '../workerFirstRamCacheShadowParity';
import {
  handleRunWorkerFirstRealVideoRuntimeSmoke,
  handleRunWorkerFirstRuntimeExportPlaybackSmoke,
} from '../workerFirstRuntimeExportPlaybackSmoke';
import { handleRunWorkerFirstPlatformEvidencePackage } from '../workerFirstPlatformEvidencePackage';
import { handleVerifyWorkerFirstPlatformEvidenceMatrix } from '../workerFirstPlatformEvidenceMatrix';
import { handleGetStreamProtocol, handleListScenes, handleRunEditorStream } from './editorStream';
import {
  handleCreateLiveNoteAnalysis,
  handleListLiveNoteAnalyses,
  handleStartLiveNoteAnalysis,
  handleStopLiveNoteAnalysis,
  handleUpdateLiveNoteAnalysis,
} from './livePitch';
import { handleRunWorkerFirstSolidTextImageGoldenFixture } from '../workerFirstSolidTextImageGoldenFixture';
import { handleRunWorkerFirstSolidTextImageShadowParity } from '../workerFirstSolidTextImageShadowParity';
import { handleRunWorkerFirstUniversal3dGoldenFixture } from '../workerFirstUniversal3dGoldenFixture';
import { handleRunWorkerFirstUniversal3dShadowParity } from '../workerFirstUniversal3dShadowParity';
import { handleRunWorkerFirstW5EvidenceSuite } from '../workerFirstW5EvidenceSuite';
import { handleRunWorkerFirstWebCodecsProviderGoldenFixture } from '../workerFirstWebCodecsProviderGoldenFixture';
import { handleRunWorkerFirstWebCodecsProviderShadowParity } from '../workerFirstWebCodecsProviderShadowParity';
import { handleCaptureWorkerFirstVisiblePresentationProof } from '../workerFirstVisibleCaptureBridge';
import { handleRunWorkerFirstVisiblePresentationStressProof } from '../workerFirstVisibleStressBridge';
import { handleDebugExport } from './export';
import { handleCreateStressTestProjectFixture } from './stressTest';
import {
  handleRunTimelineCanvasBladeToolSmoke,
  handleRunTimelineCanvasExportPreviewParitySmoke,
  handleRunTimelineCanvasLargeProjectSmoke,
  handleRunTimelineCanvasMarqueeSmoke,
  handleRunTimelineCanvasPlayheadSmoothnessSmoke,
  handleRunTimelineCanvasRamPreviewSmoke,
  handleRunTimelineCanvasSpectralPlaybackSmoke,
  handleRunTimelineCanvasThumbnailReloadSmoke,
} from './timelineCanvasSmoke';
import {
  handleGetNodeWorkspaceDebugState,
  handleSendAINodePrompt,
} from './nodeWorkspace';
import { handleGetTimelineAnalysis } from './agentTimeline';
import { timelineHandlers } from './timelineHandlerRegistry';
import {
  handleAddTimelineVariantOption,
  handleArchiveTimelineVariantSet,
  handleCommitTimelineVariantOption,
  handleCreateTimelineVariantSet,
  handleListTimelineVariantOptions,
  handleMaterializeTimelineVariantOption,
} from './storyboardVariants';
import {
  handleGetMediaGenerationStatus,
  handleInspectMediaGenerationModel,
  handlePreviewMediaGeneration,
  handleStartMediaGeneration,
} from './mediaGeneration';
import { handleOpenLocalProject } from './localProject';
import { handleCreateLocalProject, handleSaveLocalProjectAs, handleGrantWorkspaceRoot, handleListWorkspaceRoots, handleSaveProject } from './workspaceRoots';
import {
  handleListDocuments, handleSearchDocuments, handleReadDocument,
  handleGetDocumentLinks, handleCreateProjectDocument, handleEditDocumentBlock,
  handleAddDocumentComment, handleAddDocumentMediaLink,
} from './documents';

const mediaHandlers: Record<string, (
  args: Record<string, unknown>,
  store: ReturnType<typeof useMediaStore.getState>,
  callerContext?: CallerContext,
  signal?: AbortSignal,
) => Promise<ToolResult>> = {
  getMediaPreviewFrames: handleGetMediaPreviewFrames,
  getMediaItems: handleGetMediaItems,
  getMediaTranscript: handleGetMediaTranscript,
  createMediaFolder: handleCreateMediaFolder,
  renameMediaItem: handleRenameMediaItem,
  deleteMediaItem: handleDeleteMediaItem,
  moveMediaItems: handleMoveMediaItems,
  createComposition: handleCreateComposition,
  openComposition: handleOpenComposition,
  duplicateComposition: handleDuplicateComposition,
  selectMediaItems: handleSelectMediaItems,
  startMediaAnalysis: handleStartMediaAnalysis,
  startMediaTranscription: handleStartMediaTranscription,
  importLocalFiles: handleImportLocalFiles,
};

// Self-contained handlers (no store dependency, or fetch own stores)
const selfContainedHandlers: Record<string, (args: Record<string, unknown>, callerContext?: CallerContext) => Promise<ToolResult>> = {
  listDocuments: handleListDocuments,
  listLiveNoteAnalyses: handleListLiveNoteAnalyses,
  createLiveNoteAnalysis: handleCreateLiveNoteAnalysis,
  updateLiveNoteAnalysis: handleUpdateLiveNoteAnalysis,
  startLiveNoteAnalysis: handleStartLiveNoteAnalysis,
  stopLiveNoteAnalysis: handleStopLiveNoteAnalysis,
  searchDocuments: handleSearchDocuments,
  readDocument: handleReadDocument,
  getDocumentLinks: handleGetDocumentLinks,
  createProjectDocument: handleCreateProjectDocument,
  editDocumentBlock: handleEditDocumentBlock,
  addDocumentComment: handleAddDocumentComment,
  addDocumentMediaLink: handleAddDocumentMediaLink,
  profileAppInteraction: handleProfileAppInteraction,
  clickAppControl: handleClickAppControl,
  openLocalProject: handleOpenLocalProject,
  grantWorkspaceRoot: handleGrantWorkspaceRoot,
  listWorkspaceRoots: handleListWorkspaceRoots,
  createLocalProject: handleCreateLocalProject,
  saveLocalProjectAs: handleSaveLocalProjectAs,
  saveProject: handleSaveProject,
  fillAppControl: handleFillAppControl,
  probeSameOriginRequest: handleProbeSameOriginRequest,
  inspectMediaGenerationModel: handleInspectMediaGenerationModel,
  previewMediaGeneration: handlePreviewMediaGeneration,
  startMediaGeneration: handleStartMediaGeneration,
  getMediaGenerationStatus: handleGetMediaGenerationStatus,
  createTimelineVariantSet: handleCreateTimelineVariantSet,
  addTimelineVariantOption: handleAddTimelineVariantOption,
  materializeTimelineVariantOption: handleMaterializeTimelineVariantOption,
  listTimelineVariantOptions: handleListTimelineVariantOptions,
  commitTimelineVariantOption: handleCommitTimelineVariantOption,
  archiveTimelineVariantSet: handleArchiveTimelineVariantSet,
  listLocalFiles: handleListLocalFiles,
  addClipSegment: handleAddClipSegment,
  addCompositionClip: handleAddCompositionClip,
  listEffects: handleListEffects,
  removeKeyframe: handleRemoveKeyframe,
  undo: handleUndo,
  redo: handleRedo,
  // App control
  reloadApp: async (args: Record<string, unknown>) => {
    const mode = (args.mode as string) || 'hard';
    const delayMs = typeof args.delayMs === 'number' ? args.delayMs : 100;
    setTimeout(() => {
      if (mode === 'hard') {
        window.location.reload();
      } else {
        window.location.replace(window.location.href);
      }
    }, delayMs);
    return { success: true, data: { mode, delayMs, reloading: true } };
  },
  // Stats
  getStats: handleGetStats,
  getCaptureState: handleGetCaptureState,
  getAudioDiagnostics: handleGetAudioDiagnostics,
  getStatsHistory: handleGetStatsHistory,
  getLogs: handleGetLogs,
  getRuntimeDiagnostics: handleGetRuntimeDiagnostics,
  clearRuntimeDiagnostics: handleClearRuntimeDiagnostics,
  getPlaybackTrace: handleGetPlaybackTrace,
  samplePlaybackFramePacing: handleSamplePlaybackFramePacing,
  purgePlaybackPath: handlePurgePlaybackPath,
  runMotionDesignMd0Evidence: async (args: Record<string, unknown>) =>
    handleRunMotionDesignMd0Evidence(args),
  runWorkerFirstRenderCapabilityProbe: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstRenderCapabilityProbe(args),
  runWorkerFirstSolidTextImageGoldenFixture: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstSolidTextImageGoldenFixture(args),
  runWorkerFirstMultiVideoGoldenFixture: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstMultiVideoGoldenFixture(args),
  runWorkerFirstMultiVideoShadowParity: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstMultiVideoShadowParity(args),
  runWorkerFirstWebCodecsProviderGoldenFixture: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstWebCodecsProviderGoldenFixture(args),
  runWorkerFirstWebCodecsProviderShadowParity: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstWebCodecsProviderShadowParity(args),
  runWorkerFirstHtmlProviderGoldenFixture: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstHtmlProviderGoldenFixture(args),
  runWorkerFirstHtmlProviderShadowParity: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstHtmlProviderShadowParity(args),
  runWorkerFirstJpegProxyGoldenFixture: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstJpegProxyGoldenFixture(args),
  runWorkerFirstJpegProxyShadowParity: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstJpegProxyShadowParity(args),
  runWorkerFirstMultiTargetOutputSliceGoldenFixture: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstMultiTargetOutputSliceGoldenFixture(args),
  runWorkerFirstMultiTargetOutputSliceShadowParity: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstMultiTargetOutputSliceShadowParity(args),
  runWorkerFirstRamCacheGoldenFixture: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstRamCacheGoldenFixture(args),
  runWorkerFirstRamCacheShadowParity: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstRamCacheShadowParity(args),
  runWorkerFirstBakeGoldenFixture: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstBakeGoldenFixture(args),
  runWorkerFirstBakeShadowParity: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstBakeShadowParity(args),
  runWorkerFirstExportGoldenFixture: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstExportGoldenFixture(args),
  runWorkerFirstExportShadowParity: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstExportShadowParity(args),
  runWorkerFirstUniversal3dGoldenFixture: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstUniversal3dGoldenFixture(args),
  runWorkerFirstUniversal3dShadowParity: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstUniversal3dShadowParity(args),
  runWorkerFirstW5EvidenceSuite: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstW5EvidenceSuite(args),
  runWorkerFirstPlatformEvidencePackage: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstPlatformEvidencePackage(args),
  verifyWorkerFirstPlatformEvidenceMatrix: async (args: Record<string, unknown>) =>
    handleVerifyWorkerFirstPlatformEvidenceMatrix(args),
  runWorkerFirstRuntimeExportPlaybackSmoke: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstRuntimeExportPlaybackSmoke(args),
  runWorkerFirstRealVideoRuntimeSmoke: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstRealVideoRuntimeSmoke(args),
  runWorkerFirstEffectsMasksTransitionsGoldenFixture: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstEffectsMasksTransitionsGoldenFixture(args),
  runWorkerFirstEffectsMasksTransitionsShadowParity: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstEffectsMasksTransitionsShadowParity(args),
  runWorkerFirstNestedCompsGoldenFixture: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstNestedCompsGoldenFixture(args),
  runWorkerFirstNestedCompsShadowParity: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstNestedCompsShadowParity(args),
  runWorkerFirstSolidTextImageShadowParity: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstSolidTextImageShadowParity(args),
  captureWorkerFirstGoldenFixtureFingerprint: async (args: Record<string, unknown>) =>
    handleCaptureWorkerFirstGoldenFixtureFingerprint(args),
  captureWorkerFirstVisiblePresentationProof: async (args: Record<string, unknown>) =>
    handleCaptureWorkerFirstVisiblePresentationProof(args),
  runWorkerFirstVisiblePresentationStressProof: async (args: Record<string, unknown>) =>
    handleRunWorkerFirstVisiblePresentationStressProof(args),
  debugExport: handleDebugExport,
  createStressTestProjectFixture: handleCreateStressTestProjectFixture,
  runTimelineCanvasBladeToolSmoke: handleRunTimelineCanvasBladeToolSmoke,
  runTimelineCanvasExportPreviewParitySmoke: handleRunTimelineCanvasExportPreviewParitySmoke,
  runTimelineCanvasLargeProjectSmoke: handleRunTimelineCanvasLargeProjectSmoke,
  runTimelineCanvasMarqueeSmoke: handleRunTimelineCanvasMarqueeSmoke,
  runTimelineCanvasPlayheadSmoothnessSmoke: handleRunTimelineCanvasPlayheadSmoothnessSmoke,
  runTimelineCanvasThumbnailReloadSmoke: handleRunTimelineCanvasThumbnailReloadSmoke,
  runTimelineCanvasRamPreviewSmoke: handleRunTimelineCanvasRamPreviewSmoke,
  runTimelineCanvasSpectralPlaybackSmoke: handleRunTimelineCanvasSpectralPlaybackSmoke,
  setRenderHostMode: handleSetRenderHostMode,
  getNodeWorkspaceDebugState: handleGetNodeWorkspaceDebugState,
  searchNodeCatalog: handleSearchNodeCatalog,
  focusNodeGraph: handleFocusNodeGraph,
  createImageNodeGraph: handleCreateImageNodeGraph,
  getOperatorGraph: handleGetOperatorGraph,
  editOperatorGraph: handleEditOperatorGraph,
  getNodeDefinitions: handleGetNodeDefinitions,
  sendAINodePrompt: handleSendAINodePrompt,
  getDockLayoutDebugState: handleGetDockLayoutDebugState,
  switchDockLayout: handleSwitchDockLayout,
};

// YouTube handlers - self-contained, fetch their own stores
const youtubeHandlers: Record<string, (args: Record<string, unknown>, callerContext?: CallerContext) => Promise<ToolResult>> = {
  searchYouTube: handleSearchYouTube,
  searchVideos: handleSearchYouTube,
  listVideoFormats: handleListVideoFormats,
  downloadAndImportVideo: handleDownloadAndImportVideo,
  getYouTubeVideos: handleGetYouTubeVideos,
};

function collectDockLayoutDebugState(): Record<string, unknown> {
  const dockState = useDockStore.getState();
  const collectElementDebug = (element: HTMLElement) => {
    const rect = element.getBoundingClientRect();
    const style = window.getComputedStyle(element);
    return {
      id: element.dataset.dockLayoutAnimId ?? element.dataset.dockLayoutChildAnimId ?? element.dataset.clipId ?? null,
      className: element.className,
      rect: {
        left: Math.round(rect.left),
        top: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      },
      visibility: style.visibility,
      display: style.display,
      opacity: style.opacity,
      inlineVisibility: element.style.visibility,
    };
  };
  const previewElements = typeof document === 'undefined'
    ? []
    : Array.from(document.querySelectorAll<HTMLElement>(
      '[data-dock-layout-anim-id="panel:preview"], [data-dock-layout-anim-id^="panel:preview-"], [data-dock-layout-anim-id="panel:multi-preview"], [data-dock-layout-anim-id^="panel:multi-preview-"]',
    )).map((element) => {
      const canvases = Array.from(element.querySelectorAll<HTMLCanvasElement>('canvas')).map((canvas) => ({
        width: canvas.width,
        height: canvas.height,
        clientWidth: canvas.clientWidth,
        clientHeight: canvas.clientHeight,
        display: window.getComputedStyle(canvas).display,
        visibility: window.getComputedStyle(canvas).visibility,
      }));

      return {
        ...collectElementDebug(element),
        visibility: window.getComputedStyle(element).visibility,
        display: window.getComputedStyle(element).display,
        canvasCount: canvases.length,
        canvases,
      };
    });
  const timelineElements = typeof document === 'undefined'
    ? []
    : Array.from(document.querySelectorAll<HTMLElement>(
      '[data-dock-layout-anim-id="panel:timeline"], [data-dock-layout-anim-id="group:timeline-group"], .timeline-container, .track-lane.audio, .timeline-clip-canvas, .clip-interaction-shell, .timeline-clip-preview',
    )).map((element) => collectElementDebug(element));
  const waveformCanvases = typeof document === 'undefined'
    ? []
    : Array.from(document.querySelectorAll<HTMLCanvasElement>('.timeline-clip-canvas')).map((canvas) => {
      const rect = canvas.getBoundingClientRect();
      const style = window.getComputedStyle(canvas);
      const parent = canvas.parentElement;
      const parentRect = parent?.getBoundingClientRect();
      return {
        className: canvas.className,
        width: canvas.width,
        height: canvas.height,
        clientWidth: canvas.clientWidth,
        clientHeight: canvas.clientHeight,
        rect: {
          left: Math.round(rect.left),
          top: Math.round(rect.top),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        },
        parentRect: parentRect
          ? {
              left: Math.round(parentRect.left),
              top: Math.round(parentRect.top),
              width: Math.round(parentRect.width),
              height: Math.round(parentRect.height),
            }
          : null,
        visibility: style.visibility,
        display: style.display,
        opacity: style.opacity,
        inlineVisibility: canvas.style.visibility,
        cssWidth: canvas.style.width,
        cssLeft: canvas.style.left,
      };
    });

  return {
    activeSavedLayoutId: dockState.activeSavedLayoutId,
    savedLayouts: dockState.savedLayouts.map((layout) => ({
      id: layout.id,
      name: layout.name,
      favorite: layout.favorite === true,
      factory: layout.factory === true,
    })),
    previewElements,
    timelineElements,
    waveformCanvases,
  };
}

function resolveDockLayoutDebugId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  if (!normalized) return null;
  if (normalized === 'video' || normalized === 'video edit' || normalized === 'video-edit') {
    return FACTORY_VIDEO_EDIT_LAYOUT_ID;
  }
  if (normalized === 'audio' || normalized === 'audio edit' || normalized === 'audio-edit') {
    return FACTORY_AUDIO_EDIT_LAYOUT_ID;
  }

  const dockState = useDockStore.getState();
  return dockState.savedLayouts.find((layout) => (
    layout.id === value || layout.name.trim().toLowerCase() === normalized
  ))?.id ?? null;
}

async function handleGetDockLayoutDebugState(): Promise<ToolResult> {
  return { success: true, data: collectDockLayoutDebugState() };
}

async function handleSwitchDockLayout(args: Record<string, unknown>): Promise<ToolResult> {
  const layoutId = resolveDockLayoutDebugId(args.layoutId ?? args.id ?? args.name);
  if (!layoutId) {
    return {
      success: false,
      error: 'Unknown dock layout',
      data: collectDockLayoutDebugState(),
    };
  }

  // The legacy Mobile dock layout is switched off (the phone editor at /m is the mobile view); loading
  // it would flash and be reverted by the over-layout sync, so say so instead of reporting it active.
  if (getWorkspaceOverLayout(layoutId) === 'mobile' && !isLegacyMobileDockLayoutEnabled()) {
    return {
      success: false,
      error: 'The Mobile dock layout is switched off. The phone editor at /m is the mobile view; open it with the Mobile button.',
      data: collectDockLayoutDebugState(),
    };
  }

  useDockStore.getState().loadSavedLayout(layoutId);
  const waitMs = Math.max(0, Math.min(Number(args.waitMs) || 0, 5000));
  if (waitMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }

  return {
    success: true,
    data: collectDockLayoutDebugState(),
  };
}

/** Return every name accepted by the dispatcher for registry parity checks. */
export function getRegisteredToolHandlerNames(): string[] {
  return [...new Set([
    // executeBatch is dispatched by the outer app tool executor.
    'executeBatch',
    'getTimelineAnalysis',
    'getStreamProtocol', 'listScenes', 'runEditorStream',
    'verifyTimelineInvariants',
    ...Object.keys(timelineHandlers),
    ...Object.keys(mediaHandlers),
    ...Object.keys(selfContainedHandlers),
    ...Object.keys(youtubeHandlers),
  ])];
}

/**
 * Execute a tool by name
 * Dispatches to the appropriate handler based on tool name
 */
export async function executeToolInternal(
  toolName: string,
  args: Record<string, unknown>,
  timelineStore: ReturnType<typeof useTimelineStore.getState>,
  mediaStore: ReturnType<typeof useMediaStore.getState>,
  callerContext: CallerContext = 'internal',
  signal?: AbortSignal,
): Promise<ToolResult> {
  // Strip provider namespace prefixes (e.g. OpenAI's `functions.addClipSegment`)
  // so dispatch matches the registered handler name.
  toolName = normalizeToolName(toolName);

  if (toolName === 'getTimelineAnalysis') {
    return handleGetTimelineAnalysis(args, timelineStore, mediaStore);
  }

  if (toolName === 'runEditorStream') return handleRunEditorStream(args, callerContext, signal);
  if (toolName === 'listScenes') return handleListScenes();
  if (toolName === 'getStreamProtocol') return handleGetStreamProtocol(args);

  if (toolName === 'verifyTimelineInvariants') {
    return handleVerifyTimelineInvariants(args, timelineStore);
  }

  // Check timeline handlers first
  if (toolName in timelineHandlers) {
    return timelineHandlers[toolName](args, timelineStore, callerContext);
  }

  // Check media handlers
  if (toolName in mediaHandlers) {
    return mediaHandlers[toolName](args, mediaStore, callerContext, signal);
  }

  // Check self-contained handlers (no store dependency)
  if (toolName in selfContainedHandlers) {
    return selfContainedHandlers[toolName](args, callerContext);
  }

  // Check YouTube handlers
  if (toolName in youtubeHandlers) {
    return youtubeHandlers[toolName](args, callerContext);
  }

  // Unknown tool
  return { success: false, error: `Unknown tool: ${toolName}` };
}

// Re-export individual handlers for direct use if needed
export {
  // Timeline
  handleGetTimelineRangeSelection,
  handleGetTimelineState,
  handleGetTimelineTranscript,
  handleSetPlayhead,
  handleSetInOutPoints,
  // Clips
  handleGetClipDetails,
  handleGetClipsInTimeRange,
  handleSplitClip,
  handleDeleteClip,
  handleDeleteClips,
  handleCutRangesFromClip,
  handleMoveClip,
  handleTrimClip,
  handleSplitClipEvenly,
  handleSplitClipAtTimes,
  handleReorderClips,
  handleSelectClips,
  handleClearSelection,
  handleAddClipSegment,
  // Tracks
  handleCreateTrack,
  handleRenameTrack,
  handleDeleteTrack,
  handleSetTrackVisibility,
  handleSetTrackMuted,
  // Track groups
  handleCreateTrackGroup,
  handleMoveTracksToGroup,
  handleRenameTrackGroup,
  handleSetTrackGroupCollapsed,
  handleSetTrackGroupState,
  handleUngroupTracks,
  // Analysis
  handleGetTimelineAnalysis,
  handleGetClipAnalysis,
  handleGetClipFaceAnalysis,
  handleMergeClipFacePeople,
  handleMoveClipFaceAppearance,
  handleAssignClipFaceReviewCandidate,
  handleGetClipTranscript,
  handleFindSilentSections,
  handleFindLowQualitySections,
  handleStartClipAnalysis,
  handleStartClipFaceAnalysis,
  handleStartClipTranscription,
  // Preview
  handleCaptureFrame,
  handleGetCutPreviewQuad,
  handleGetFramesAtTimes,
  // Media
  handleGetMediaPreviewFrames,
  handleGetMediaItems,
  handleGetMediaTranscript,
  handleCreateMediaFolder,
  handleRenameMediaItem,
  handleDeleteMediaItem,
  handleMoveMediaItems,
  handleCreateComposition,
  handleOpenComposition,
  handleDuplicateComposition,
  handleSelectMediaItems,
  handleImportLocalFiles,
  handleListLocalFiles,
  // YouTube
  handleSearchYouTube,
  handleListVideoFormats,
  handleDownloadAndImportVideo,
  handleGetYouTubeVideos,
  // Transform
  handleSetTransform,
  handleSetClipSourceRect,
  // Effects
  handleListEffects,
  handleAddEffect,
  handleRemoveEffect,
  handleUpdateEffect,
  // Keyframes
  handleGetKeyframes,
  handleAddKeyframe,
  handleRemoveKeyframe,
  // Text
  handleGetTextProperties,
  handleCreateTextClip,
  handleUpdateTextProperties,
  handleSetTextBox,
  handleAddTextBoundsKeyframe,
  // Playback & Control
  handlePlay,
  handlePause,
  handleSimulateFrameKeypresses,
  handleSimulateScrub,
  handleSimulatePlayback,
  handleSimulatePlaybackPulses,
  handleSimulatePlaybackPath,
  handleSetClipSpeed,
  handleUndo,
  handleRedo,
  // Markers
  handleAddMarker,
  handleGetMarkers,
  handleRemoveMarker,
  // Transitions
  handleAddTransition,
  handleRemoveTransition,
  // Masks
  handleGetMasks,
  handleAddRectangleMask,
  handleAddEllipseMask,
  handleAddMask,
  handleRemoveMask,
  handleUpdateMask,
  handleAddVertex,
  handleRemoveVertex,
  handleUpdateVertex,
  // Stats
  handleGetStats,
  handleGetLogs,
  handleGetRuntimeDiagnostics,
  handleGetPlaybackTrace,
  handleGetStatsHistory,
  handleSamplePlaybackFramePacing,
  handleRunWorkerFirstPlatformEvidencePackage,
  handleRunWorkerFirstEffectsMasksTransitionsShadowParity,
  handleCaptureWorkerFirstVisiblePresentationProof,
  handleRunWorkerFirstVisiblePresentationStressProof,
  handleClearRuntimeDiagnostics,
  handleDebugExport,
  handleCreateStressTestProjectFixture,
  handleRunTimelineCanvasLargeProjectSmoke,
  handleRunTimelineCanvasMarqueeSmoke,
  handleRunTimelineCanvasPlayheadSmoothnessSmoke,
  handleRunTimelineCanvasRamPreviewSmoke,
  handleRunTimelineCanvasSpectralPlaybackSmoke,
  handleRunTimelineCanvasThumbnailReloadSmoke,
  handleGetNodeWorkspaceDebugState,
  handleSendAINodePrompt,
  handleInspectMediaGenerationModel,
  handlePreviewMediaGeneration,
  handleStartMediaGeneration,
  handleGetMediaGenerationStatus,
};
