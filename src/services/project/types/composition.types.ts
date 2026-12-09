// Composition-related types

import type { ProjectKeyframe, ProjectMarker, ProjectEffect, ProjectMask, ProjectTransform, ProjectTempoMap, ProjectRulerLane } from './timeline.types';
import type {
  ClipAudioState,
  MasterAudioState,
  TrackAudioState,
} from '../../../types/audio';
import type { ColorCorrectionState } from '../../../types/colorCorrection';
import type { ColorGradeMode } from '../../../types/colorGradeOwnership';
import type { ClipNodeGraph } from '../../../types/nodeGraph';
import type { MotionLayerDefinition } from '../../../types/motionDesign';
import type { LayerSourceRect, TransitionRenderState } from '../../../types/layers';
import type { EditableHookLayerMetadata, TransitionOverlayClipDefinition } from '../../../types/timeline';
import type {
  TimelineTransition,
  TransitionCompositionLink,
  TransitionRecipeBlendWindow,
  TransitionSourceMap,
} from '../../../types/timelineCore';
import type { VectorAnimationClipSettings } from '../../../types/vectorAnimation';
import type { StoryboardClipProperties } from '../../../types/storyboard';
import type { SourceAnnotation } from '../../../types/sourceAnnotation';
import type {
  CaptionClipProperties,
  CaptionCompositionLink,
  CaptionLayerBinding,
} from '../../../types/caption';
import type { MidiClipData, MidiClipAutomation, MidiInstrument } from '../../../types/midiClip';
import type { ScoreData } from '../../../types/scoreClip';
import type {
  ProjectClipAnalysis,
  ProjectClipVideoState,
  ProjectMathSceneDefinition,
  ProjectSceneSegment,
  ProjectText3DProperties,
  ProjectTextClipProperties,
  ProjectTranscriptWord,
  ProjectVideoBakeRegion,
} from './clip-payload.types';
import type {
  ProjectGaussianSplatSequenceData,
  ProjectGaussianSplatSettings,
  ProjectLabelColor,
  ProjectLightSettings,
  ProjectMeshPrimitiveType,
  ProjectModelMaterialSettings,
  ProjectModelSequenceData,
  ProjectSceneCameraSettings,
  ProjectSplatEffectorSettings,
} from './schema.types';

export interface ProjectTrack {
  id: string;
  name: string;
  type: 'video' | 'audio' | 'midi' | 'score';
  height: number;
  labelColor?: ProjectLabelColor;
  locked: boolean;
  visible: boolean;
  muted: boolean;
  solo: boolean;
  audioState?: TrackAudioState;
  // MIDI track instrument (issue #182)
  midiInstrument?: MidiInstrument;
  // Direct enclosing track group (ProjectComposition.trackGroups)
  trackGroupId?: string;
  // Projector track settings
  projector?: import('../../../types/trackProjector').TrackProjectorSettings;
}

/** Track group (folder) of a composition's track list; organisation only. */
export interface ProjectTrackGroup {
  id: string;
  name: string;
  parentGroupId?: string;
  collapsed?: boolean;
  labelColor?: ProjectLabelColor;
  visible?: boolean;
  muted?: boolean;
  solo?: boolean;
  locked?: boolean;
  /** Video groups only: clips loop on the group clock in the preview. */
  freeRun?: boolean;
}

export interface ProjectClip {
  planarTracks?: import('../../../types/planarTracking').PlanarTrack[];
  trackingBinding?: import('../../../types/trackingBinding').TrackingBinding;
  terrainAttachment?: import('../../../types/terrainAttachment').TerrainAttachment;
  terrainScreenAnchor?: import('../../../types/terrainAttachment').TerrainScreenAnchor;
  terrainAnchorConnector?: import('../../../types/terrainAttachment').TerrainAnchorConnector;
  id: string;
  trackId: string;
  name?: string;
  mediaId: string; // Reference to ProjectMediaFile.id (empty for composition clips)
  signalAssetId?: string; // Source SignalAsset id for renderer-adapter materialized clips
  signalRefId?: string; // Source SignalRef id selected by the renderer adapter
  signalRenderAdapterId?: string; // Renderer adapter id that produced the clip

  // Timeline position
  startTime: number;
  duration: number;

  // Source trimming
  inPoint: number;
  outPoint: number;

  // Transform
  transform: ProjectTransform;
  sourceRect?: LayerSourceRect;
  transitionRender?: TransitionRenderState;

  // Effects
  effects: ProjectEffect[];
  transitionIn?: TimelineTransition;
  transitionOut?: TimelineTransition;
  transitionSourceTimeOverride?: number;
  transitionSourceHold?: boolean;
  transitionSourceMap?: TransitionSourceMap;
  transitionRecipeBlendWindows?: TransitionRecipeBlendWindow[];
  colorCorrection?: ColorCorrectionState;
  colorGradeMode?: ColorGradeMode;
  localColorCorrection?: ColorCorrectionState;
  sceneGraphOutput?: import('../../../types/sharedSceneGraph').SceneGraphOutput;
  nodeGraph?: ClipNodeGraph;

  // Masks
  masks: ProjectMask[];

  // Keyframes
  keyframes: ProjectKeyframe[];

  // Audio
  volume: number;
  audioEnabled: boolean;
  videoState?: ProjectClipVideoState;
  audioState?: ClipAudioState;

  // Flags
  reversed: boolean;
  disabled: boolean;

  // Speed
  timeRemap?: import('../../../types/timeline').ClipTimeRemap;
  speed?: number;
  videoInspectorSections?: import('../../../types/timeline').ClipVideoInspectorSections;
  preservesPitch?: boolean;
  followsLinkedVideoSpeed?: boolean;
  freeRun?: boolean;

  // Nested composition support
  isComposition?: boolean;
  compositionId?: string;

  // Motion Design structure support. This is a same-composition stable clip id.
  parentClipId?: string;

  // Additional clip metadata (for restoration)
  sourceType?: 'video' | 'audio' | 'image' | 'text' | 'solid' | 'model' | 'camera' | 'light' | 'gaussian-avatar' | 'gaussian-splat' | 'splat-effector' | 'math-scene' | 'transition-overlay' | 'motion-shape' | 'motion-null' | 'motion-adjustment' | 'storyboard' | 'lottie' | 'rive' | 'midi' | 'score' | 'flock';
  // MIDI clip note data (issue #182); wired into save/load in the persistence phase
  midiData?: MidiClipData;
  // MIDI clip automation (issue #298): the four performed CC lanes as breakpoints
  automation?: MidiClipAutomation;
  // Score clip notation data (issue #366)
  scoreData?: ScoreData;
  naturalDuration?: number;
  liveInputId?: string;
  linkedClipId?: string;
  linkedGroupId?: string;
  editableHook?: EditableHookLayerMetadata;
  thumbnails?: string[];
  waveform?: number[];
  waveformChannels?: number[][];
  meshType?: ProjectMeshPrimitiveType;
  modelPrimitiveIndex?: number;
  modelMaterialSettings?: ProjectModelMaterialSettings;
  cameraSettings?: ProjectSceneCameraSettings;
  lightSettings?: ProjectLightSettings;
  splatEffectorSettings?: ProjectSplatEffectorSettings;
  gaussianBlendshapes?: Record<string, number>;
  gaussianSplatSettings?: ProjectGaussianSplatSettings;
  is3D?: boolean;
  modelSequence?: ProjectModelSequenceData;
  gaussianSplatSequence?: ProjectGaussianSplatSequenceData;
  threeDEffectorsEnabled?: boolean;

  // Text clip support
  textProperties?: ProjectTextClipProperties;
  captionProperties?: CaptionClipProperties;
  captionLayerBinding?: CaptionLayerBinding;
  text3DProperties?: ProjectText3DProperties;

  // Solid clip support
  solidColor?: string;
  /** Own pixel size of a solid; absent = the composition size (every older project). */
  solidSize?: { width: number; height: number };

  // Clip color label (timeline only, independent of the media file)
  labelColor?: string;

  // Storyboard scene-card projection
  storyboardProperties?: StoryboardClipProperties;

  // Generated transition overlay clip support
  transitionOverlay?: TransitionOverlayClipDefinition;

  // Math scene clip support
  mathScene?: ProjectMathSceneDefinition;
  flock?: import('../../../types/flock').FlockDefinition;

  // Motion design clip support
  motion?: MotionLayerDefinition;

  vectorAnimationSettings?: VectorAnimationClipSettings;

  // Transcript data
  transcript?: ProjectTranscriptWord[];
  transcriptStatus?: string;

  // Analysis data
  analysis?: ProjectClipAnalysis;
  analysisStatus?: string;
  faceAnalysisStatus?: string;
  faceAnalysisMessage?: string;

  // AI scene description data
  sceneDescriptions?: ProjectSceneSegment[];
  sceneDescriptionStatus?: string;
}

export interface ProjectComposition {
  sharedSceneGraphs?: import('../../../types/sharedSceneGraph').SharedSceneGraphs;
  compositionGraph?: import('../../../types/compositionGraph').CompositionGraphState;
  id: string;
  name: string;
  width: number;
  height: number;
  frameRate: number;
  duration: number;
  durationLocked?: boolean;
  backgroundColor: string;
  folderId: string | null;
  labelColor?: string;
  transitionComp?: TransitionCompositionLink;
  captionComp?: CaptionCompositionLink;
  annotations?: SourceAnnotation[];
  multicam?: import('../../../types/multicam').CompositionMulticam;
  renderSettings?: import('../../../types/renderSettings').CompositionRenderSettings;
  still?: boolean;
  guides?: import('../../../types/compositionGuides').CompositionGuide[];
  slotOutput?: boolean;
  variant?: import('../../../collab/variants/compositionVariant').CompositionVariant;

  // Tracks and clips
  tracks: ProjectTrack[];
  // Track groups; absent in projects saved before them.
  trackGroups?: ProjectTrackGroup[];
  clips: ProjectClip[];
  videoBakeRegions?: ProjectVideoBakeRegion[];
  masterAudioState?: MasterAudioState;

  // Markers
  markers: ProjectMarker[];

  // Multi-ruler infrastructure (issue #257). Optional for back-compat: projects
  // authored before this feature lack them and are normalized to defaults on load.
  tempoMap?: ProjectTempoMap;
  rulerLanes?: ProjectRulerLane[];
  activeRulerLaneId?: string | null;
}
