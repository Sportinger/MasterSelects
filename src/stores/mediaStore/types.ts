// MediaStore types - extracted from mediaStore.ts

import type {
  CompositionTimelineData,
  GaussianSplatSequenceData,
  MediaFileAudioAnalysisRefs,
  MediaFileStemInfo,
  ModelSequenceData,
} from '../../types';
import type {
  AnalysisStatus,
  ClipAnalysis,
  SceneDescriptionStatus,
  SceneSegment,
  TranscriptFusionArtifact,
  TranscriptFusionProgress,
  TranscriptStatus,
  TranscriptWord,
} from '../../types/clipMetadata';
import type { TransitionCompositionLink } from '../../types/timelineCore';
import type { SplatEffectorSettings } from '../../types/splatEffector';
import type { LightClipSettings } from '../../types/light';
import type { VectorAnimationMetadata, VectorAnimationProvider } from '../../types/vectorAnimation';
import type { ShapePrimitive } from '../../types/motionDesign';
import type { LiveInputSource } from '../../types/liveInput';
import type { SourceAnnotation } from '../../types/sourceAnnotation';
import type {
  SceneCutAnalysis,
  SceneCutAnalysisStatus,
} from '../../types/sceneCutAnalysis';
import type {
  SignalArtifact,
  SignalAsset,
  SignalGraph,
  SignalKind,
  SignalMetadata,
  SignalOperatorDescriptor,
} from '../../signals';
import type {
  ExternalMediaOrigin,
  LinkedMediaSource,
  MediaSourceSelection,
  MediaVideoTrackMetadata,
} from '../../types/mediaMetadata';
import type { RemoteColorGradeState } from '../../types/colorGradeOwnership';
import type { TrackingAsset } from '../../types/trackingAsset';
import type { DepthMapMetadata } from '../../types/depthMap';

// Media item types
export type ImportedMediaType =
  | 'video'
  | 'audio'
  | 'image'
  | 'model'
  | 'gaussian-avatar'
  | 'gaussian-splat'
  | VectorAnimationProvider;

export type MediaType =
  | ImportedMediaType
  | 'composition'
  | 'text'
  | 'solid'
  | 'math-scene'
  | 'motion-shape'
  | 'camera'
  | 'light'
  | 'splat-effector'
  | 'signal'
  | 'tracking';

// Proxy status for video files
export type ProxyStatus = 'none' | 'generating' | 'ready' | 'error';
export type ProxyFormat = 'jpeg-sequence' | 'mp4-all-intra';

export type SlotDeckStatus =
  | 'cold'
  | 'warming'
  | 'warm'
  | 'hot'
  | 'failed'
  | 'disposed';

export interface SlotDeckState {
  slotIndex: number;
  compositionId: string | null;
  status: SlotDeckStatus;
  preparedClipCount: number;
  readyClipCount: number;
  firstFrameReady: boolean;
  decoderMode: 'html' | 'webcodecs' | 'native' | 'mixed' | 'unknown';
  lastPreparedAt: number | null;
  lastActivatedAt: number | null;
  lastError: string | null;
  pinnedLayerIndex: number | null;
}

export type SlotClipEndBehavior = 'loop' | 'hold' | 'clear';

export interface SlotClipSettings {
  trimIn: number;
  trimOut: number;
  endBehavior: SlotClipEndBehavior;
  /**
   * Crossfade in seconds when this slot replaces another slot on its live layer
   * (0 = cut). Missing in older projects: the default applies (see slotClipSettingsModel).
   */
  transitionTime?: number;
}

// Label colors (AE-style)
export type LabelColor = 'none' | 'red' | 'yellow' | 'blue' | 'green' | 'purple' | 'orange' | 'pink' | 'cyan' | 'brown' | 'lavender' | 'peach' | 'seafoam' | 'fuchsia' | 'tan' | 'aqua';

// Base media item
export interface MediaItem {
  id: string;
  name: string;
  type: MediaType;
  parentId: string | null;
  createdAt: number;
  labelColor?: LabelColor;
}

// Imported file
export interface MediaFile extends MediaItem, MediaVideoTrackMetadata {
  depthMap?: DepthMapMetadata;
  type: ImportedMediaType;
  file?: File;
  url: string;
  modelSequence?: ModelSequenceData;
  gaussianSplatSequence?: GaussianSplatSequenceData;
  importProgress?: number;
  duration?: number;
  width?: number;
  height?: number;
  fps?: number;
  codec?: string;
  audioCodec?: string;
  container?: string;
  fileSize?: number;
  bitrate?: number;      // bits per second
  hasAudio?: boolean;    // Does video have audio tracks?
  audioAnalysisRefs?: MediaFileAudioAnalysisRefs;
  stemInfo?: MediaFileStemInfo;
  waveform?: number[];
  waveformChannels?: number[][];
  waveformStatus?: 'idle' | 'generating' | 'ready' | 'skipped' | 'error';
  waveformProgress?: number;
  fileHash?: string;
  thumbnailUrl?: string;
  remoteColorGrade?: RemoteColorGradeState;
  /** Data levels override: 'full' decodes the video as full range and keeps superwhites. */
  dataLevels?: 'full';
  splatCount?: number;
  totalSplatCount?: number;
  splatFrameCount?: number;
  // Proxy support
  proxyStatus?: ProxyStatus;
  proxyProgress?: number;
  proxyFrameCount?: number;
  proxyFps?: number;
  proxyFormat?: ProxyFormat;
  sceneCutStatus?: SceneCutAnalysisStatus;
  sceneCutProgress?: number;
  sceneCutAnalysis?: SceneCutAnalysis;
  hasProxyAudio?: boolean;
  audioProxyStatus?: ProxyStatus;
  audioProxyProgress?: number;
  audioProxyStorageKey?: string;
  audioProxyUrl?: string;
  proxyVideoUrl?: string;
  // Transcript support
  transcriptStatus?: TranscriptStatus;
  transcript?: TranscriptWord[];
  transcriptArtifact?: TranscriptFusionArtifact;
  transcriptFusionProgress?: TranscriptFusionProgress;
  transcriptCoverage?: number;  // 0-1, how much of total duration is transcribed
  transcribedRanges?: [number, number][];  // Time ranges that have been transcribed
  // Analysis support (CV or AI describe)
  analysis?: ClipAnalysis;
  analysisStatus?: AnalysisStatus;
  analysisProgress?: number;
  analysisCoverage?: number;    // 0-1, how much of total duration is analyzed
  faceAnalysisStatus?: AnalysisStatus;
  faceAnalysisProgress?: number;
  faceAnalysisMessage?: string;
  sceneDescriptions?: SceneSegment[];
  sceneDescriptionStatus?: SceneDescriptionStatus;
  sceneDescriptionProgress?: number;
  sceneDescriptionMessage?: string;
  // File System Access API
  hasFileHandle?: boolean;
  filePath?: string;
  absolutePath?: string;
  projectPath?: string;
  sourceRootId?: string;
  sourceRelativePath?: string;
  linkedSources?: LinkedMediaSource[];
  sourceSelection?: MediaSourceSelection;
  externalOrigin?: ExternalMediaOrigin;
  // Import loading state
  isImporting?: boolean;
  // Transient: import phases this import has waited on for too long right now (shown in the media panel).
  importWaitingOn?: string[];
  // Transient: a copy into the project still running in the background ('copying') or failed ('failed',
  // reported through the project media copy notice). Never persisted; absent once the copy is durable.
  projectCopy?: 'copying' | 'failed';
  // Transient: why this image could not be decoded (not persisted; cleared on the next successful decode)
  decodeError?: string;
  vectorAnimation?: VectorAnimationMetadata;
  liveInput?: LiveInputSource;
  sourceAnnotations?: SourceAnnotation[];
}

// Text item (for Media Panel - can be dragged to timeline)
export interface TextItem extends MediaItem {
  type: 'text';
  text: string;
  fontFamily: string;
  fontSize: number;
  color: string;
  duration: number; // Default duration when added to timeline
}

// Solid color item (for Media Panel - can be dragged to timeline)
export interface SolidItem extends MediaItem {
  type: 'solid';
  color: string;
  width: number;
  height: number;
  duration: number; // Default duration when added to timeline
}

// 3D mesh primitive types
export type MeshPrimitiveType = 'cube' | 'sphere' | 'plane' | 'cylinder' | 'torus' | 'cone' | 'text3d';

// 3D mesh item (for Media Panel - can be dragged to timeline)
export interface MeshItem extends MediaItem {
  type: 'model';
  meshType: MeshPrimitiveType;
  color: string;      // Mesh material color
  duration: number;   // Default duration when added to timeline
}

export interface SceneCameraSettings {
  fov: number;
  near: number;
  far: number;
  resolutionWidth?: number;
  resolutionHeight?: number;
  /** Physical lens (path tracing plan 4.5): exposure in EV, view transform, aperture (0 = pinhole), focus (0 = target), shutter angle in degrees (0 = no motion blur). */
  exposure?: number;
  toneMapping?: import('../../types/renderSettings').ToneMapping;
  fStop?: number;
  focusDistance?: number;
  shutterAngle?: number;
  /** Additive procedural camera movement, independent of physical lens processing. */
  shakeAmount?: number;
  shakeFrequency?: number;
  shakeSeed?: number;
  /** Bypass physical lens processing while preserving lens values and keyframes. */
  physicalCameraEnabled?: boolean;
}

export const DEFAULT_SCENE_CAMERA_SETTINGS: SceneCameraSettings = {
  fov: 60,
  near: 0.1,
  far: 1000,
  resolutionWidth: 1920,
  resolutionHeight: 1080,
};

export function getSceneCameraResolution(settings?: SceneCameraSettings): { width: number; height: number } {
  const width = Math.max(1, Math.round(settings?.resolutionWidth ?? DEFAULT_SCENE_CAMERA_SETTINGS.resolutionWidth ?? 1920));
  const height = Math.max(1, Math.round(settings?.resolutionHeight ?? DEFAULT_SCENE_CAMERA_SETTINGS.resolutionHeight ?? 1080));
  return { width, height };
}

export function getSceneCameraAspect(settings?: SceneCameraSettings): number {
  const resolution = getSceneCameraResolution(settings);
  return resolution.width / Math.max(1, resolution.height);
}

export interface CameraItem extends MediaItem {
  type: 'camera';
  duration: number;
  cameraSettings: SceneCameraSettings;
}

export interface LightItem extends MediaItem {
  type: 'light';
  duration: number;
  lightSettings: LightClipSettings;
}

export interface SplatEffectorItem extends MediaItem {
  type: 'splat-effector';
  duration: number;
  splatEffectorSettings: SplatEffectorSettings;
}

export interface MathSceneItem extends MediaItem {
  type: 'math-scene';
  duration: number;
}

export interface MotionShapeItem extends MediaItem {
  type: 'motion-shape';
  primitive: ShapePrimitive;
  duration: number;
}

export interface SignalAssetItemDiagnostic {
  severity: 'info' | 'warning' | 'error';
  code: string;
  message: string;
  metadata?: SignalMetadata;
}

export interface SignalAssetItem extends MediaItem {
  type: 'signal';
  asset: SignalAsset;
  artifacts: SignalArtifact[];
  signalKinds: SignalKind[];
  providerId?: string;
  fileSize?: number;
  fileHash?: string;
  diagnostics?: SignalAssetItemDiagnostic[];
}

export type FileImportResult = MediaFile | SignalAssetItem;

// 3D camera configuration for compositions
export interface CompositionCamera {
  enabled: boolean;
  position: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
  fov: number;    // degrees
  near: number;
  far: number;
}

export const DEFAULT_CAMERA: CompositionCamera = {
  enabled: false,
  position: { x: 0, y: 0, z: 0 },
  target: { x: 0, y: 0, z: 0 },
  fov: 50,
  near: 0.1,
  far: 1000,
};

// Composition
export interface Composition extends MediaItem {
  type: 'composition';
  width: number;
  height: number;
  frameRate: number;
  duration: number;
  backgroundColor: string;
  timelineData?: CompositionTimelineData;
  camera?: CompositionCamera;
  transitionComp?: TransitionCompositionLink;
  captionComp?: import('../../types/caption').CaptionCompositionLink;
  annotations?: SourceAnnotation[];
  /** Multicam edit: camera tracks and their full-length sources. */
  multicam?: import('../../types/multicam').CompositionMulticam;
  /** Render engine of the native 3D scene and its preview quality; absent means raster. */
  renderSettings?: import('../../types/renderSettings').CompositionRenderSettings;
  /**
   * Image document edited in the Image workspace: one still frame whose layers
   * (one clip per video track) span the whole locked duration.
   */
  still?: boolean;
  /** Ruler guides in composition pixels, shown and snapped to in the Preview. */
  guides?: import('../../types/compositionGuides').CompositionGuide[];
  /**
   * Slot output ("Slot-Ausgang"): where this composition is nested, it shows the live slot
   * program (layers A-D of the Slot Grid) instead of its own clips while a slot plays.
   * See services/layerPlayback/slotOutput.ts and docs/Features/Slot-Grid.md.
   */
  slotOutput?: boolean;
  /** Made from another composition, whose clips can be replaced one by one. */
  variant?: import('../../collab/variants/compositionVariant').CompositionVariant;
}

// Folder for organization
export interface MediaFolder {
  id: string;
  name: string;
  parentId: string | null;
  isExpanded: boolean;
  createdAt: number;
  labelColor?: LabelColor;
}

export type ProjectLoadPhase =
  | 'idle'
  | 'opening'
  | 'media'
  | 'timeline'
  | 'ui'
  | 'relink'
  | 'thumbnails'
  | 'metadata'
  | 'caches'
  | 'ready'
  | 'error';

export interface ProjectLoadProgress {
  active: boolean;
  phase: ProjectLoadPhase;
  percent: number;
  message: string;
  detail?: string;
  itemsDone?: number;
  itemsTotal?: number;
  blocking?: boolean;
  /**
   * A way out the load screen offers: 'continue-without-copies' is shown when a project switch has waited
   * a while for copies into the current project (projectSwitchCopyWait.continueProjectSwitchWithoutCopies).
   */
  action?: 'continue-without-copies';
}

// Union type for all items
export type ProjectItem =
  | MediaFile
  | Composition
  | MediaFolder
  | TextItem
  | SolidItem
  | MeshItem
  | CameraItem
  | LightItem
  | SplatEffectorItem
  | MathSceneItem
  | MotionShapeItem
  | SignalAssetItem
  | TrackingAsset;

// Slice creator type for mediaStore
export type MediaSliceCreator<T> = (
  set: (partial: Partial<MediaState> | ((state: MediaState) => Partial<MediaState>)) => void,
  get: () => MediaState
) => T;

// Full state interface
export interface MediaState {
  // Items
  files: MediaFile[];
  compositions: Composition[];
  folders: MediaFolder[];
  textItems: TextItem[];
  solidItems: SolidItem[];
  meshItems: MeshItem[];
  cameraItems: CameraItem[];
  lightItems: LightItem[];
  splatEffectorItems: SplatEffectorItem[];
  mathSceneItems: MathSceneItem[];
  motionShapeItems: MotionShapeItem[];
  signalAssets: SignalAssetItem[];
  signalArtifacts: SignalArtifact[];
  signalGraphs: SignalGraph[];
  signalOperators: SignalOperatorDescriptor[];

  // Active composition
  activeCompositionId: string | null;
  openCompositionIds: string[];

  // Slot grid
  slotAssignments: Record<string, number>;  // compId → slotIndex
  slotDeckStates?: Record<number, SlotDeckState>;
  slotClipSettings: Record<string, SlotClipSettings>;
  selectedSlotCompositionId: string | null;
  previewCompositionId: string | null;
  sourceMonitorFileId: string | null;
  sourceMonitorPlaybackRequestId: number;
  sourceMonitorCropRequestId: number;
  sourceMonitorInPoint: number | null;
  sourceMonitorOutPoint: number | null;

  // Multi-layer playback (Resolume-style)
  activeLayerSlots: Record<number, string | null>;  // layerIndex (0=A..3=D) → compositionId
  layerOpacities: Record<number, number>;            // layerIndex (0=A..3=D) → opacity (0-1)
  masterLayerOpacity: number;                        // all live layers together (0-1), the Slot Grid master fader
  focusedSlotCompositionId: string | null;           // most recently triggered slot (its MIDI knob setup is active)

  // Selection
  selectedIds: string[];
  expandedFolderIds: string[];

  // Project
  currentProjectId: string | null;
  currentProjectName: string;
  isLoading: boolean;
  projectLoadProgress: ProjectLoadProgress;

  // Proxy system
  proxyEnabled: boolean;
  proxyGenerationQueue: string[];
  currentlyGeneratingProxyId: string | null;

  // File System Access API
  fileSystemSupported: boolean;
  proxyFolderName: string | null;

  // Actions are added by slices
  [key: string]: unknown;
}

// Import result for unified pipeline
export interface ImportResult {
  mediaFile: MediaFile;
  handle?: FileSystemFileHandle;
}
