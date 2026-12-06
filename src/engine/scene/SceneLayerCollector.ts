import { splatEffectScene } from './splatEffectScene';
import { getEffectiveScale } from '../../utils/transformScale';
import type { LayerRenderData } from '../core/types';
import type {
  SceneLayer3DData,
  ScenePlaneLayer,
  ScenePrimitiveLayer,
  SceneVector3,
  SceneVoxelLayer,
  SceneWorldTransform,
} from './types';
import { buildSceneWorldMatrix, getSplatOrientationMatrix, multiplyMat4 } from './SceneTransformUtils';
import { mergeLightClipSettings } from '../../types/light';
import { isMobileAppleWebKit } from '../../utils/mobileAppleWebKit';
import { expandSceneOperatorGraph } from './sceneGraphRuntime';
import { resolveMeshMorph } from '../../effects/geometry/meshMorph';
import { compileVoxelGraph } from '../../services/operators/voxelGraph';
import { effectOperatorCompileParams } from '../../services/operators/effectGraphOwner';
import { getFullFrameCanvas } from '../../services/text/textCanvasFrameRegistry';
import { resolveRenderSourceRect } from '../../utils/sourceRect';
import { Logger } from '../../services/logger';

const log = Logger.create('SceneLayerCollector');
const reportedInvalidSourceRects = new Set<string>();
const reportedMissingNestedTextures = new Set<string>();

/** A nested composition's frame, rendered on the GPU before the scene pass (see sceneNestedCompositions). */
function nestedCompositionTexture(data: LayerRenderData): GPUTextureView | undefined {
  return data.layer.source?.nestedComposition ? data.textureView ?? undefined : undefined;
}

function scenePlaneSourceRect(data: LayerRenderData): ScenePlaneLayer['sourceRect'] {
  const { rect, invalid } = resolveRenderSourceRect(data.layer.sourceRect);
  const clipId = data.layer.sourceClipId || data.layer.id;
  if (invalid && !reportedInvalidSourceRects.has(clipId)) {
    reportedInvalidSourceRects.add(clipId);
    log.warn('Ignoring an unusable source rect on a 3D plane; it shows the whole source', {
      clipId,
      sourceRect: data.layer.sourceRect,
    });
  }
  return rect;
}

/** 3D planes sample text as a whole source; cropped text rasters are expanded for them. */
function sceneTextCanvas(source: LayerRenderData['layer']['source']): HTMLCanvasElement | undefined {
  return source?.textCanvas ? getFullFrameCanvas(source.textCanvas) : undefined;
}

function getStableSourceDimensions(
  data: LayerRenderData,
  width: number,
  height: number,
): { sourceWidth: number; sourceHeight: number } {
  const liveInputCanvas = data.layer.source?.isLiveInput
    ? data.layer.source.canvasElement
    : undefined;
  if (liveInputCanvas && liveInputCanvas.width > 0 && liveInputCanvas.height > 0) {
    return {
      sourceWidth: liveInputCanvas.width,
      sourceHeight: liveInputCanvas.height,
    };
  }

  const fallbackWidth =
    typeof data.sourceWidth === 'number' && Number.isFinite(data.sourceWidth) && data.sourceWidth > 0
      ? data.sourceWidth
      : width;
  const fallbackHeight =
    typeof data.sourceHeight === 'number' && Number.isFinite(data.sourceHeight) && data.sourceHeight > 0
      ? data.sourceHeight
      : height;

  const intrinsicWidth = data.layer.source?.intrinsicWidth;
  const intrinsicHeight = data.layer.source?.intrinsicHeight;

  return {
    sourceWidth:
      typeof intrinsicWidth === 'number' && Number.isFinite(intrinsicWidth) && intrinsicWidth > 0
        ? intrinsicWidth
        : fallbackWidth,
    sourceHeight:
      typeof intrinsicHeight === 'number' && Number.isFinite(intrinsicHeight) && intrinsicHeight > 0
        ? intrinsicHeight
        : fallbackHeight,
  };
}

function normalizeRotationRadians(
  rotation: LayerRenderData['layer']['rotation'],
): SceneVector3 {
  if (typeof rotation === 'number') {
    return { x: 0, y: 0, z: rotation };
  }
  return {
    x: rotation.x,
    y: rotation.y,
    z: rotation.z,
  };
}

function toDegrees(value: number): number {
  return value * (180 / Math.PI);
}

function buildWorldTransform(data: LayerRenderData): SceneWorldTransform {
  const rotationRadians = normalizeRotationRadians(data.layer.rotation);
  return {
    position: {
      x: data.layer.position.x,
      y: data.layer.position.y,
      z: data.layer.position.z,
    },
    anchor: {
      x: data.layer.anchor?.x ?? 0,
      y: data.layer.anchor?.y ?? 0,
      z: data.layer.anchor?.z ?? 0,
    },
    rotationRadians,
    rotationDegrees: {
      x: toDegrees(rotationRadians.x),
      y: toDegrees(rotationRadians.y),
      z: toDegrees(rotationRadians.z),
    },
    scale: {
      x: data.layer.scale.x,
      y: data.layer.scale.y,
      z: data.layer.scale.z ?? 1,
    },
  };
}

function resolveSceneLayerKind(data: LayerRenderData): SceneLayer3DData['kind'] {
  const source = data.layer.source;
  if (source?.type === 'gaussian-splat') {
    return 'splat';
  }
  if (source?.type === 'light') {
    return 'light';
  }
  if (source?.type === 'flock') {
    return 'flock';
  }
  if (source?.type === 'strands') {
    return 'strands';
  }
  if (source?.type === 'model') {
    if ((source.meshType ?? undefined) === 'text3d' || source.text3DProperties) {
      return 'text3d';
    }
    if (source.meshType) {
      return 'primitive';
    }
    return 'model';
  }
  if (data.layer.effects?.some((effect) => effect.enabled && effect.type === 'voxel-relief')) {
    return 'voxel';
  }
  return 'plane';
}

export function isLayerSpaceSceneEffect(type: string): boolean {
  return type === 'analog-signal-lab';
}

function isPrimitiveMeshType(
  meshType: ScenePrimitiveLayer['meshType'] | 'text3d' | undefined,
): meshType is ScenePrimitiveLayer['meshType'] {
  return !!meshType && meshType !== 'text3d';
}

export interface CollectScene3DLayerOptions {
  width: number;
  height: number;
  preciseVideoSampling?: boolean;
  preciseSplatSorting?: boolean;
  /** Composition time of the frame, for effects that move meshes. */
  timelineTimeSeconds?: number;
  includeLayer?: (data: LayerRenderData) => boolean;
}

export function collectScene3DLayers(
  layerData: LayerRenderData[],
  options: CollectScene3DLayerOptions,
): SceneLayer3DData[] {
  const result: SceneLayer3DData[] = [];

  for (const data of layerData) {
    const layer = data.layer;
    if (!layer.is3D || layer.source?.type === 'gaussian-avatar') {
      continue;
    }
    if (options.includeLayer && !options.includeLayer(data)) {
      continue;
    }
    if (layer.source?.nestedComposition && !data.textureView) {
      // Without its rendered frame the plane would fail the whole scene pass; leave it out.
      const clipId = layer.sourceClipId || layer.id;
      if (!reportedMissingNestedTextures.has(clipId)) {
        reportedMissingNestedTextures.add(clipId);
        log.warn('3D composition plane has no rendered frame yet; it is left out of the scene', { clipId });
      }
      continue;
    }

    const source = layer.source;
    const worldTransform = buildWorldTransform(data);
    let worldMatrix = buildSceneWorldMatrix(worldTransform);
    const shared = layer.sharedSceneTransform;
    if (shared) {
      const scale = getEffectiveScale(shared.scale);
      worldMatrix = multiplyMat4(buildSceneWorldMatrix({ position: shared.position,
        anchor: shared.anchor ?? { x: 0, y: 0, z: 0 }, scale: { ...scale, z: scale.z ?? 1 },
        rotationDegrees: shared.rotation,
        rotationRadians: { x: shared.rotation.x * Math.PI / 180, y: shared.rotation.y * Math.PI / 180, z: shared.rotation.z * Math.PI / 180 },
      }), worldMatrix);
    }
    const base = {
      kind: resolveSceneLayerKind(data),
      layerId: layer.id,
      clipId: layer.sourceClipId || layer.id,
      opacity: layer.opacity,
      blendMode: layer.blendMode,
      ...getStableSourceDimensions(data, options.width, options.height),
      threeDEffectorsEnabled: source?.threeDEffectorsEnabled,
      worldMatrix,
      worldTransform,
      maskClipId: layer.maskClipId,
      maskInvert: layer.maskInvert,
      temporalSource: layer.temporalSource,
      sourceMasks: layer.masks,
    };
    const slitGeometry = layer.effects?.find(e => e.enabled && e.type === 'slit-scan'
      && ['time-surface', 'motion-band', 'motion-surface', 'space-time'].includes(String(e.params.geometryMode)));
    if (slitGeometry) {
      result.push({ ...base, kind: 'plane', slitScanGeometry: slitGeometry,
        layerSpaceEffects: layer.effects.filter((effect, index) => effect.enabled && index <= layer.effects.indexOf(slitGeometry)),
        postProjectionEffects: layer.effects.filter((effect, index) => effect.enabled && index > layer.effects.indexOf(slitGeometry)),
        videoElement: source?.videoElement ?? undefined, videoFrame: source?.videoFrame ?? undefined,
        imageElement: source?.imageElement ?? undefined, canvas: sceneTextCanvas(source),
        textureView: nestedCompositionTexture(data),
        preciseVideoSampling: options.preciseVideoSampling || !!source?.videoElement,
        mediaTime: source?.mediaTime, alphaMode: 'straight', doubleSided: true });
      continue;
    }
    const cableEffect = layer.effects?.find(e => e.enabled && e.type === 'face-cables' && e.params.scene3D && e.params.sceneData);
    if (cableEffect) {
      result.push({ ...base, kind: 'face-cables', cableParams: cableEffect.params,
        layerSpaceEffects: (layer.effects ?? []).filter((effect, index) => effect.enabled && effect !== cableEffect
          && (index < layer.effects!.indexOf(cableEffect) || isLayerSpaceSceneEffect(effect.type))),
        videoRotation: source?.videoFrame ? source.videoRotation ?? 0 : 0,
        videoElement: source?.videoElement ?? undefined, videoFrame: source?.videoFrame ?? undefined,
        imageElement: source?.imageElement ?? undefined, canvas: sceneTextCanvas(source),
        textureView: nestedCompositionTexture(data),
        preciseVideoSampling: options.preciseVideoSampling || !!source?.videoElement,
        mediaTime: source?.mediaTime, alphaMode: 'opaque' });
      continue;
    }

    const projectorEffect = layer.effects?.find(e => e.enabled && e.type === 'projector-light');
    if (projectorEffect && (base.kind === 'plane' || base.kind === 'voxel')) {
      result.push({ ...base, kind: 'projector', projectorParams: projectorEffect.params,
        layerSpaceEffects: layer.effects.filter(effect => effect.enabled && effect !== projectorEffect),
        videoElement: source?.videoElement ?? undefined, videoFrame: source?.videoFrame ?? undefined,
        imageElement: source?.imageElement ?? undefined, canvas: sceneTextCanvas(source),
        textureView: nestedCompositionTexture(data),
        preciseVideoSampling: options.preciseVideoSampling || !!source?.videoElement,
        mediaTime: source?.mediaTime, alphaMode: 'opaque' });
      continue;
    }

    if (base.kind === 'splat') {
      const orientationMatrix = getSplatOrientationMatrix(
        source?.gaussianSplatSettings?.render.orientationPreset,
      );
      result.push({
        ...base,
        kind: 'splat',
        mediaTime: source?.mediaTime ?? undefined,
        worldMatrix: orientationMatrix ? multiplyMat4(worldMatrix, orientationMatrix) : worldMatrix,
        gaussianSplatFile: source?.file ?? undefined,
        gaussianSplatUrl: source?.gaussianSplatUrl ?? undefined,
        gaussianSplatFileName: source?.gaussianSplatFileName ?? undefined,
        gaussianSplatFileHash: source?.gaussianSplatFileHash ?? undefined,
        gaussianSplatRuntimeKey: source?.gaussianSplatRuntimeKey ?? undefined,
        gaussianSplatIsSequence: !!source?.gaussianSplatSequence,
        gaussianSplatSequence: source?.gaussianSplatSequence ?? undefined,
        gaussianSplatMediaFileId: source?.mediaFileId ?? undefined,
        gaussianSplatSettings: source?.gaussianSplatSettings ?? undefined,
        preciseSplatSorting: options.preciseSplatSorting,
      });
      continue;
    }

    if (base.kind === 'light') {
      result.push({
        ...base,
        kind: 'light',
        lightSettings: mergeLightClipSettings(source?.lightSettings),
      });
      continue;
    }

    if (base.kind === 'flock') {
      if (source?.flock) {
        result.push({ ...base, kind: 'flock', flock: source.flock });
      }
      continue;
    }

    if (base.kind === 'strands') {
      if (source?.strands) {
        result.push({ ...base, kind: 'strands', strands: source.strands,
          postProjectionEffects: (layer.effects ?? []).filter(effect => effect.enabled && effect.type !== 'weave') });
      }
      continue;
    }

    if (base.kind === 'plane' || base.kind === 'voxel') {
      const liveInputCanvas = source?.isLiveInput && isMobileAppleWebKit()
        ? source.canvasElement
        : undefined;
      const layerSpaceEffects = (layer.effects ?? []).filter((effect) => (
        effect.enabled && isLayerSpaceSceneEffect(effect.type)
      ));
      const voxelEffect = base.kind === 'voxel'
        ? layer.effects?.find((effect) => effect.enabled && effect.type === 'voxel-relief')
        : undefined;
      if (base.kind === 'voxel' && voxelEffect) {
        const voxelGraphPlan = compileVoxelGraph(effectOperatorCompileParams(voxelEffect));
        if (!voxelGraphPlan.visible || voxelGraphPlan.opacity <= 0) continue;
        result.push({
          ...base,
          kind: 'voxel',
          alphaMode: 'opaque',
          doubleSided: true,
          castsDepth: true,
          receivesDepth: true,
          // Mobile Safari can keep the visible Media Panel video advancing
          // while a second hidden video-to-canvas consumer turns black after
          // an idle period. Reuse the runtime's continuously staged canvas,
          // just like the regular live-input plane path below.
          videoElement: liveInputCanvas ? undefined : source?.videoElement ?? undefined,
          videoFrame: source?.videoFrame ?? undefined,
          // Always sample video through the 2D-canvas copy: the voxel field
          // reads per-cell texels in the vertex stage, and the direct
          // copyExternalImageToTexture path yields black frames while the
          // interactive preview holds the same <video> element.
          preciseVideoSampling: !liveInputCanvas && (options.preciseVideoSampling || !!source?.videoElement),
          imageElement: source?.imageElement ?? undefined,
          canvas: liveInputCanvas ?? sceneTextCanvas(source),
          textureView: nestedCompositionTexture(data),
          layerSpaceEffects,
          mediaTime: source?.mediaTime,
          voxelParams: voxelEffect.params as SceneVoxelLayer['voxelParams'],
          voxelGraphPlan,
        });
        continue;
      }

      const nestedTexture = nestedCompositionTexture(data);
      result.push({
        ...base,
        kind: 'plane',
        // Composition frames keep their alpha (empty areas stay see-through) and are depth sorted.
        alphaMode: source?.videoElement
          || source?.videoFrame
          || liveInputCanvas
          ? 'opaque'
          : source?.imageElement || nestedTexture
            ? 'straight'
            : source?.textCanvas
              ? 'premultiplied'
              : undefined,
        doubleSided: true,
        castsDepth: !!(source?.videoElement || source?.videoFrame || liveInputCanvas),
        receivesDepth: true,
        videoElement: liveInputCanvas ? undefined : source?.videoElement ?? undefined,
        videoFrame: source?.videoFrame ?? undefined,
        preciseVideoSampling: options.preciseVideoSampling,
        imageElement: source?.imageElement ?? undefined,
        canvas: liveInputCanvas ?? sceneTextCanvas(source),
        textureView: nestedTexture,
        sourceRect: scenePlaneSourceRect(data),
        layerSpaceEffects,
        mediaTime: source?.mediaTime,
      });
      continue;
    }

    const morphEffect = layer.effects?.findLast((effect) => effect.enabled && effect.type === 'mesh-morph');
    const morph = morphEffect ? { morph: resolveMeshMorph(morphEffect.params as Parameters<typeof resolveMeshMorph>[0],
      layer.effectTimeSeconds ?? options.timelineTimeSeconds) } : {};
    if (base.kind === 'text3d') {
      result.push({
        ...base,
        kind: 'text3d',
        text3DProperties: source?.text3DProperties ?? undefined,
        wireframe: layer.wireframe,
        ...morph,
      });
      continue;
    }

    if (base.kind === 'primitive' && isPrimitiveMeshType(source?.meshType)) {
      result.push({
        ...base,
        kind: 'primitive',
        meshType: source.meshType,
        wireframe: layer.wireframe,
        ...morph,
      });
      continue;
    }

    result.push({
      ...base,
      kind: 'model',
      modelUrl: source?.modelUrl ?? undefined,
      modelFileName: source?.modelFileName ?? source?.file?.name ?? layer.name,
      modelSequence: source?.modelSequence ?? undefined,
      modelPrimitiveIndex: source?.modelPrimitiveIndex,
      modelMaterialSettings: source?.modelMaterialSettings,
      wireframe: layer.wireframe,
      ...morph,
    });
  }

  const definitions = new Map(layerData.map(data => [data.layer.id, data.layer.sharedSceneTime !== undefined ? data.layer.sharedSceneGraph : (data.layer.source?.type === 'gaussian-splat' ? splatEffectScene(data.layer.effects, data.layer.sceneGraph) : data.layer.sceneGraph)]));
  const outputs = new Map(layerData.map(data => [data.layer.id, data.layer]));
  return result.flatMap(layer => {
    const output = outputs.get(layer.layerId);
    return expandSceneOperatorGraph(output?.sharedSceneTime !== undefined && layer.kind === 'splat' ? { ...layer, mediaTime: output.sharedSceneTime } : layer, definitions.get(layer.layerId), output?.sceneGraphOutputSelection);
  });
}
