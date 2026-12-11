import type { BlendMode } from './blendMode';
import type { RuntimeColorGrade } from './colorCorrection';
import type { Effect } from './effects';
import type { ClipMask } from './masks';
import type {
  GaussianSplatSequenceData,
  ModelSequenceData,
} from './mediaSequences';
import type { MotionLayerDefinition } from './motionDesign';
import type { Text3DProperties, TextClipProperties } from './text';
import type { TimelineClip, TimelineTrack } from './timeline';
import type {
  TransitionCenterAxis,
  TransitionDistortion,
  TransitionPatternMask,
  TransitionProceduralMask,
  TransitionShapeMask,
  TransitionWipeDirection,
} from '../transitions/types';

export interface LayerSourceRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Layer {
  id: string;
  name: string;
  sourceClipId?: string;
  temporalSource?: import('../effects/time/temporalClipSource').TemporalClipSource;
  visible: boolean;
  opacity: number;
  blendMode: BlendMode;
  source: LayerSource | null;
  effects: Effect[];
  colorCorrection?: RuntimeColorGrade;
  position: { x: number; y: number; z: number };
  anchor?: { x: number; y: number; z: number };
  scale: { x: number; y: number; z?: number };
  /** Render-space rotation in radians. A number represents Z-only rotation. */
  rotation: number | { x: number; y: number; z: number };
  is3D?: boolean;  // When true, layer participates in the shared 3D scene
  sharedSceneGraph?: import('./operatorGraph').SceneOperatorGraph;
  sharedSceneTime?: number;
  sharedSceneTransform?: import('./timelineCore').ClipTransform;
  sceneGraphOutputSelection?: { include?: string[]; exclude?: string[] };
  sceneGraph?: import('./operatorGraph').SceneOperatorGraph;
  wireframe?: boolean;  // Debug: show as wireframe
  // Mask properties (passed from timeline clip masks for GPU processing)
  maskFeather?: number;  // Blur radius in pixels (0-50), handled in GPU shader
  maskFeatherQuality?: number;  // Blur quality: 0=low (9 samples), 1=medium (17), 2=high (25)
  maskInvert?: boolean;  // Whether to invert the mask, handled in GPU shader
  maskClipId?: string;  // Clip ID for looking up mask texture (consistent across systems)
  masks?: ClipMask[]; // Optional nested/serialized masks for mask texture generation.
  sourceRect?: LayerSourceRect;  // Normalized source UV rect; defaults to full source.
  transitionRender?: TransitionRenderState;
  /**
   * Runtime-only: the source texture holds premultiplied colour (a composited
   * transition composition). The compositor divides by alpha before blending,
   * so partly transparent pixels are not darkened a second time.
   */
  premultipliedAlpha?: boolean;
  /** Runtime-only resolved terrain data for projecting this layer's native texture. */
  terrainProjection?: import('./terrainAttachment').TerrainProjectionDescriptor;
  /** Runtime-only terrain data for positioning native screen-facing content. */
  terrainScreenAnchor?: {
    anchor: import('./terrainAttachment').TerrainScreenAnchor;
    terrain: import('./terrainTracking').TerrainReconstruction;
    sourcePresentedTime?: number;
    sourceTransform?: import('./terrainAttachment').TrackingSourceTransform;
  };
  /** Runtime-only planar content projection from a reusable tracking asset. */
  trackingProjection?: import('./terrainAttachment').PlanarTrackingProjectionDescriptor;
  /** Runtime-only screen-facing position from a reusable tracking asset. */
  trackingScreenAnchor?: import('./terrainAttachment').TrackingScreenAnchorDescriptor;
  /** Runtime-only endpoint binding for a generic screen-space connector. */
  terrainAnchorConnector?: import('./terrainAttachment').TerrainAnchorConnector;
  /**
   * Runtime-only timeline time for this layer's effects when it is not the frame's
   * (a clip in a free-running track group plays on the group clock).
   */
  effectTimeSeconds?: number;
}

export type TransitionRenderState =
  | {
      kind: 'wipe';
      direction: TransitionWipeDirection;
      progress: number;
    }
  | {
      kind: 'soft-wipe';
      direction: TransitionWipeDirection;
      progress: number;
      angle: number;
      feather: number;
    }
  | {
      kind: 'shape-mask';
      shape: TransitionShapeMask;
      progress: number;
    }
  | {
      kind: 'clock-mask';
      progress: number;
      clockwise: boolean;
      angleOffset: number;
    }
  | {
      kind: 'center-mask';
      axis: TransitionCenterAxis;
      progress: number;
    }
  | {
      kind: 'procedural-mask';
      procedural: TransitionProceduralMask;
      progress: number;
      seed?: number;
    }
  | {
      kind: 'pattern-mask';
      pattern: TransitionPatternMask;
      progress: number;
    }
  | {
      kind: 'distortion';
      distortion: TransitionDistortion;
      progress: number;
      seed?: number;
    };

export interface LayerSource {
  type: 'video' | 'image' | 'camera' | 'light' | 'color' | 'text' | 'solid' | 'model' | 'gaussian-avatar' | 'gaussian-splat' | 'motion' | 'motion-adjustment' | 'flock' | 'strands';
  /** Runtime-only flock payload (compiled program, source time, keyframes). */
  flock?: import('../services/flock/flockLayerSource').FlockLayerSourceData;
  /** Runtime-only Weave strands: a geometry program sampled at the frame time. */
  strands?: import('../services/operators/geometry/strandsLayerSource').StrandsLayerSourceData;
  modelUrl?: string;  // Blob URL to 3D model file (OBJ/glTF/GLB)
  modelFileName?: string;
  modelSequence?: ModelSequenceData;
  modelPrimitiveIndex?: number;
  modelMaterialSettings?: import('./modelMaterial').ModelMaterialSettings;
  gaussianSplatSequence?: GaussianSplatSequenceData;
  threeDEffectorsEnabled?: boolean;  // Whether shared-scene 3D effectors can affect this layer
  meshType?: import('../stores/mediaStore/types').MeshPrimitiveType;  // Primitive mesh type (cube, sphere, etc.)
  file?: File;
  videoElement?: HTMLVideoElement;
  /** Runtime-only marker for sources that must be sampled at wall-clock speed during export. */
  isLiveInput?: boolean;
  /** Runtime-only browser-oriented staging surface for live video inputs. */
  canvasElement?: HTMLCanvasElement;
  /** Runtime-only: draws the previous rendered output of this composition (Live Input composition feedback). */
  compositionFeedbackId?: string;
  mediaTime?: number;
  targetMediaTime?: number;
  previewPath?: string;
  proxyFrameIndex?: number;
  mediaFileId?: string;
  intrinsicWidth?: number;
  intrinsicHeight?: number;
  imageElement?: HTMLImageElement;
  color?: string;
  texture?: GPUTexture;
  // WebCodecs support for hardware-accelerated video decode
  webCodecsPlayer?:
    | import('../engine/WebCodecsPlayer').WebCodecsPlayer
    | import('../services/mediaRuntime/types').RuntimeFrameProvider;
  videoFrame?: VideoFrame;
  /** Container track orientation for raw WebCodecs frames. HTML video applies this itself. */
  videoRotation?: import('../engine/webcodecs/videoTrackOrientation').VideoRotationDegrees;
  // Native Helper decoder for ProRes/DNxHD (turbo mode)
  nativeDecoder?: import('../services/nativeHelper').NativeDecoder;
  // Path to original file (for native helper to access directly)
  filePath?: string;
  // Shared media runtime binding
  runtimeSourceId?: string;
  runtimeSessionKey?: string;
  // Runtime-only hint for preview paths that must present the runtime frame
  // instead of preferring the attached HTML element.
  forceRuntimeFramePreview?: boolean;
  // Gaussian avatar support
  gaussianAvatarUrl?: string;
  gaussianBlendshapes?: Record<string, number>;
  // Gaussian splat clip support
  gaussianSplatUrl?: string;
  gaussianSplatFileName?: string;
  gaussianSplatFileHash?: string;
  gaussianSplatRuntimeKey?: string;
  gaussianSplatSettings?: import('../engine/gaussian/types').GaussianSplatSettings;
  cameraSettings?: import('../stores/mediaStore/types').SceneCameraSettings;
  lightSettings?: import('./light').LightClipSettings;
  // Nested composition support - pre-rendered layers from nested comp
  nestedComposition?: NestedCompositionData;
  // Text clip support
  textCanvas?: HTMLCanvasElement;
  textProperties?: TextClipProperties;
  text3DProperties?: Text3DProperties;
  // Motion design support
  motion?: MotionLayerDefinition;
}

// Data for pre-rendering nested compositions
export interface NestedCompositionData {
  compositionId: string;
  layers: Layer[];  // Layers from the nested composition to be pre-rendered
  width: number;
  height: number;
  frameRate?: number;
  currentTime?: number;  // Current time for frame caching
  sceneClips?: TimelineClip[];
  sceneTracks?: TimelineTrack[];
  /** Runtime-only: `layers` are only part of the composition (a transition's blend part). */
  partial?: boolean;
  /**
   * Runtime-only: the composition runs free (services/freeRun) and changes every frame
   * even while the timeline is paused, so the preview renders it at playback scale.
   */
  realtimePreview?: boolean;
  /**
   * Runtime-only: a live Slot Grid layer. It is the program picture, not a preview of
   * a nested clip, so it renders at output resolution also while it plays.
   */
  liveSlot?: boolean;
  /**
   * Runtime-only: changes when content that the frame time does not capture changed
   * (MIDI live values of a live slot), so the nested frame cache renders again.
   */
  contentRevision?: number;
}
