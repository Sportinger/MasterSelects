import type { BlendMode, GaussianSplatSequenceData, ModelSequenceData, Text3DProperties } from '../../types';
import type { LightClipSettings } from '../../types/light';
import type { ModelMaterialSettings } from '../../types/modelMaterial';
import type { GaussianSplatSettings } from '../gaussian/types';
import type { MeshPrimitiveType } from '../../stores/mediaStore/types';
import type { SplatEffectorMode } from '../../types/splatEffector';
import type { Effect } from '../../types/effects';

export interface SceneVector3 {
  x: number;
  y: number;
  z: number;
}

export interface SceneViewport {
  width: number;
  height: number;
}

export interface SceneWorldTransform {
  position: SceneVector3;
  anchor?: SceneVector3;
  rotationRadians: SceneVector3;
  rotationDegrees: SceneVector3;
  scale: SceneVector3;
}

export interface SceneLayerBase {
  kind: 'splat' | 'plane' | 'primitive' | 'text3d' | 'model' | 'light' | 'voxel' | 'flock' | 'face-cables' | 'strands' | 'projector';
  layerId: string;
  clipId: string;
  opacity: number;
  blendMode: BlendMode;
  sourceWidth: number;
  sourceHeight: number;
  threeDEffectorsEnabled?: boolean;
  worldMatrix: Float32Array;
  worldTransform?: SceneWorldTransform;
  alphaMode?: 'opaque' | 'premultiplied' | 'straight';
  doubleSided?: boolean;
  castsDepth?: boolean;
  receivesDepth?: boolean;
  maskClipId?: string;
  maskInvert?: boolean;
  /** Effects evaluated on the source texture before its 3D world transform. */
  layerSpaceEffects?: Effect[];
  /** Image effects applied after rasterizing this owner's geometry. */
  postProjectionEffects?: Effect[];
  /** Source clock and masks must survive the image-to-scene boundary. */
  temporalSource?: import('../../effects/time/temporalClipSource').TemporalClipSource;
  sourceMasks?: readonly import('../../types/masks').ClipMask[];
  mediaTime?: number;
  surfacePlan?: import('../../types/operatorGraph').SceneSurfacePlan;
}

/** Normalized source region (0-1, origin top left) a plane shows instead of its whole source. */
export interface SceneSourceRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ScenePlaneLayer extends SceneLayerBase {
  kind: 'plane';
  /** A textured plane promoted to the deterministic Slit Scan surface pass. */
  slitScanGeometry?: Effect;
  /** Effects evaluated on this owner's projected image, before scene compositing. */
  postProjectionEffects?: Effect[];
  videoElement?: HTMLVideoElement;
  videoFrame?: VideoFrame;
  preciseVideoSampling?: boolean;
  imageElement?: HTMLImageElement;
  canvas?: HTMLCanvasElement;
  /** GPU-rendered source (a nested composition's frame), sampled directly without an upload. */
  textureView?: GPUTextureView;
  /**
   * Region of the source the plane shows. The plane takes the region's size at the
   * source's pixel density, and only that region is sampled. Omitted = whole source.
   */
  sourceRect?: SceneSourceRect;
}
export interface SceneFaceCableLayer extends Omit<ScenePlaneLayer, 'kind'> {
  kind: 'face-cables';
  videoRotation?: number;
  cableParams: Record<string, unknown>;
}

/** A clip with the Projector effect: its picture lights models with baked light paths instead of showing as a plane. */
export interface SceneProjectorLayer extends Omit<ScenePlaneLayer, 'kind'> {
  kind: 'projector';
  projectorParams: Record<string, unknown>;
}

/**
 * A clip with an enabled voxel-relief effect promoted to 3D: rendered as a
 * true instanced block field instead of a flat textured plane. Occupies the
 * exact footprint the plane would (WORLD_HEIGHT convention), extruding along
 * local +Z. `voxelParams` carries the clip's interpolated voxel-relief effect
 * params for the current frame; the effect's virtual-camera params (tilt/yaw/
 * perspective/distance/center) are ignored here — the scene camera rules.
 */
export interface SceneVoxelLayer extends SceneLayerBase {
  kind: 'voxel';
  videoElement?: HTMLVideoElement;
  videoFrame?: VideoFrame;
  preciseVideoSampling?: boolean;
  imageElement?: HTMLImageElement;
  canvas?: HTMLCanvasElement;
  /** GPU-rendered source (a nested composition's frame), sampled directly without an upload. */
  textureView?: GPUTextureView;
  voxelParams: Record<string, number | boolean | string>;
  voxelGraphPlan?: import('../../services/operators/voxelGraph').VoxelGraphPlan;
}

export interface ScenePrimitiveLayer extends SceneLayerBase {
  kind: 'primitive';
  meshType: Exclude<MeshPrimitiveType, 'text3d'>;
  wireframe?: boolean;
  /** 3D Morph effect of the clip at this frame. */
  morph?: import('../../effects/geometry/meshMorph').MeshMorphPlan;
}

export interface SceneText3DLayer extends SceneLayerBase {
  kind: 'text3d';
  text3DProperties?: Text3DProperties;
  wireframe?: boolean;
  /** 3D Morph effect of the clip at this frame. */
  morph?: import('../../effects/geometry/meshMorph').MeshMorphPlan;
}

export interface SceneModelLayer extends SceneLayerBase {
  kind: 'model';
  modelUrl?: string;
  modelFileName?: string;
  modelSequence?: ModelSequenceData;
  modelPrimitiveIndex?: number;
  modelMaterialSettings?: ModelMaterialSettings;
  wireframe?: boolean;
  /** 3D Morph effect of the clip at this frame. */
  morph?: import('../../effects/geometry/meshMorph').MeshMorphPlan;
}

export interface SceneSplatLayer extends SceneLayerBase {
  splatGraphBranch?: import('../../types/splatGraph').SplatGraphBranch;
  kind: 'splat';
  mediaTime?: number;
  gaussianSplatFile?: File;
  gaussianSplatUrl?: string;
  gaussianSplatFileName?: string;
  gaussianSplatFileHash?: string;
  gaussianSplatRuntimeKey?: string;
  gaussianSplatIsSequence?: boolean;
  gaussianSplatSequence?: GaussianSplatSequenceData;
  gaussianSplatMediaFileId?: string;
  gaussianSplatSettings?: GaussianSplatSettings;
  preciseSplatSorting?: boolean;
}

export interface SceneLightLayer extends SceneLayerBase {
  kind: 'light';
  lightSettings: LightClipSettings;
}

/** A flock clip: simulated particles and technical lines drawn by native flock passes. */
export interface SceneFlockLayer extends SceneLayerBase {
  kind: 'flock';
  flock: import('../../services/flock/flockLayerSource').FlockLayerSourceData;
}

/** Weave strands: curves evaluated from a sampled geometry program, drawn as thin ribbons. */
export interface SceneStrandLayer extends SceneLayerBase {
  kind: 'strands';
  strands: import('../../services/operators/geometry/strandsLayerSource').StrandsLayerSourceData;
}

export type SceneLayer3DData =
  | ScenePlaneLayer
  | SceneVoxelLayer
  | ScenePrimitiveLayer
  | SceneText3DLayer
  | SceneModelLayer
  | SceneLightLayer
  | SceneSplatLayer
  | SceneFlockLayer
  | SceneStrandLayer
  | SceneFaceCableLayer
  | SceneProjectorLayer;

export interface SceneCameraConfig {
  position: SceneVector3;
  target: SceneVector3;
  up: SceneVector3;
  fov: number;
  near: number;
  far: number;
  applyDefaultDistance?: boolean;
  projection?: 'perspective' | 'orthographic';
  orthographicScale?: number;
  lens?: import('../native3d/pathtrace/contracts/ptTypes').CameraLensSettings;
}

export interface SceneCamera {
  curveLabelCameras?: Record<string, import('./curveLabelCamera').CurveLabelCameraFrame>;
  viewMatrix: Float32Array;
  projectionMatrix: Float32Array;
  cameraPosition: SceneVector3;
  cameraTarget: SceneVector3;
  cameraUp: SceneVector3;
  fov: number;
  near: number;
  far: number;
  viewport: SceneViewport;
  /** Composition-space size against which stored plane/voxel scales are defined. */
  referenceSize?: SceneViewport;
  applyDefaultDistance?: boolean;
  projection: 'perspective' | 'orthographic';
  orthographicScale?: number;
  /** Physical lens of the active 3D camera clip: exposure, tone mapping, depth of field, shutter. */
  lens?: import('../native3d/pathtrace/contracts/ptTypes').CameraLensSettings;
}

export type SceneGizmoAxis = 'x' | 'y' | 'z';
export type SceneGizmoMode = 'move' | 'rotate' | 'scale';

export interface SceneGizmoRenderOptions {
  clipId: string;
  mode: SceneGizmoMode;
  hoveredAxis?: SceneGizmoAxis | null;
  worldMatrix?: Float32Array;
  worldTransform?: SceneWorldTransform;
}

export interface SceneSplatEffectorRuntimeData {
  clipId: string;
  position: SceneVector3;
  rotation: SceneVector3;
  scale: SceneVector3;
  radius: number;
  mode: SplatEffectorMode;
  strength: number;
  falloff: number;
  speed: number;
  seed: number;
  time: number;
}
