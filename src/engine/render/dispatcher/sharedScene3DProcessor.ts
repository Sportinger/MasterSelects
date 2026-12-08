import { withCurveLabelCameras } from '../../scene/curveLabelCamera';
import { sceneCompositeStyle } from '../../scene/sceneEffectRouting';
import { resolveSceneRenderOptions } from '../../native3d/sceneRenderer/sceneRenderOptionsResolver';
import { nodePreviewTextureTap } from '../../../services/nodePreview/NodePreviewTextureTap';
import type { RenderSurfaceSceneContext } from '../../../services/render/renderHostTypes';
import type { Layer, LayerRenderData } from '../../core/types';
import { getGaussianSplatGpuRenderer } from '../../gaussian/core/GaussianSplatGpuRenderer';
import { resolveOrbitCameraFrame } from '../../gaussian/core/SplatCameraUtils';
import { DEFAULT_GAUSSIAN_SPLAT_SETTINGS } from '../../gaussian/types';
import { collectScene3DLayers } from '../../scene/SceneLayerCollector';
import { getSharedSceneDefaultCameraDistance, resolveRenderableSharedSceneCamera } from '../../scene/SceneCameraUtils';
import { resolveSceneClipCameraSettings, resolveSceneClipTransform, type SceneTimelineContext } from '../../scene/SceneTimelineUtils';
import type {
  SceneGizmoRenderOptions,
  SceneCameraConfig,
  SceneSplatEffectorRuntimeData,
  SceneSplatLayer,
  SceneVector3,
  SceneViewport,
  SceneWorldTransform,
} from '../../scene/types';
import { Logger } from '../../../services/logger';
import { useEngineStore } from '../../../stores/engineStore';
import { readTargetSceneGizmoVisible } from './targetPreviewRenderer';
import { useTimelineStore } from '../../../stores/timeline';
import type { TimelineClip } from '../../../types/timeline';
import { calculateSourcePixelScale } from '../../../utils/sourcePixelScale';
import type { RenderDeps } from '../RenderDispatcher';
import type { DispatcherDebugSnapshotFacet, RenderDispatcherDebugSnapshot } from './dispatcherDebugSnapshot';
import type { GaussianSequenceFacet, GaussianSplatSceneLoadRequest } from './gaussianSequenceFacet';
import type { EffectRenderClockContext } from '../../../effects/_shared/byteTexture';
import { resolveNestedPreviewRenderScale } from '../NestedCompRenderer';
import {
  isSceneNestedCompositionLayer,
  preRenderSceneNestedCompositions,
  SceneNestedFrameEpochs,
  sceneNestedOccurrenceKey,
} from '../nestedComp/sceneNestedCompositions';

const log = Logger.create('RenderDispatcher');

interface NestedScenePlaneStats {
  planes: number;
  /** Child composition renders issued. */
  rendered: number;
  /** Planes that reused another plane's render in the same frame. */
  shared: number;
  /** Child frames shown again from an earlier render at the same content epoch. */
  reused: number;
}

function degreesToRadians(value: number): number {
  return value * (Math.PI / 180);
}

function buildBasisWorldMatrix(
  position: SceneVector3,
  basis: { right: SceneVector3; up: SceneVector3; forward: SceneVector3 },
): Float32Array {
  return new Float32Array([
    basis.right.x, basis.right.y, basis.right.z, 0,
    basis.up.x, basis.up.y, basis.up.z, 0,
    basis.forward.x, basis.forward.y, basis.forward.z, 0,
    position.x, position.y, position.z, 1,
  ]);
}

function buildCameraGizmoTransform(
  cameraClip: TimelineClip,
  timelineTime: number,
  viewport: SceneViewport,
  context: Pick<SceneTimelineContext, 'clips' | 'clipKeyframes'>,
): Pick<SceneGizmoRenderOptions, 'worldMatrix' | 'worldTransform'> | null {
  if (cameraClip.source?.type !== 'camera') {
    return null;
  }

  const clipLocalTime = timelineTime - cameraClip.startTime;
  const transform = resolveSceneClipTransform(
    cameraClip,
    clipLocalTime,
    timelineTime,
    context,
  );
  const cameraSettings = resolveSceneClipCameraSettings(cameraClip, clipLocalTime, context);
  const frame = resolveOrbitCameraFrame(
    {
      position: transform.position,
      scale: transform.scale,
      rotation: transform.rotation,
    },
    {
      nearPlane: cameraSettings.near,
      farPlane: cameraSettings.far,
      fov: cameraSettings.fov,
      minimumDistance: getSharedSceneDefaultCameraDistance(cameraSettings.fov),
    },
    viewport,
  );
  const worldTransform: SceneWorldTransform = {
    position: frame.eye,
    rotationRadians: {
      x: degreesToRadians(transform.rotation.x),
      y: degreesToRadians(transform.rotation.y),
      z: degreesToRadians(transform.rotation.z),
    },
    rotationDegrees: { ...transform.rotation },
    scale: { x: 1, y: 1, z: 1 },
  };

  return {
    worldMatrix: buildBasisWorldMatrix(frame.eye, {
      right: frame.right,
      up: frame.cameraUp,
      forward: frame.forward,
    }),
    worldTransform,
  };
}

interface SharedScene3DProcessorOptions {
  renderDeps: RenderDeps;
  debugSnapshotFacet: DispatcherDebugSnapshotFacet;
  gaussianSequenceFacet: GaussianSequenceFacet;
  getLastRenderDebugSnapshot: () => RenderDispatcherDebugSnapshot | null;
  getEffectiveTimelineTime: () => number;
  collectActiveSplatEffectors: (
    width: number, height: number, time?: number, scene?: RenderSurfaceSceneContext,
  ) => SceneSplatEffectorRuntimeData[];
  getNativeGaussianSplatSceneKey: (clipId: string, runtimeKey?: string) => string;
  isSplatLoading: (sceneKey: string) => boolean;
  ensureGaussianSplatSceneLoaded: (request: GaussianSplatSceneLoadRequest) => Promise<boolean>;
}

export class SharedScene3DProcessor {
  private readonly options: SharedScene3DProcessorOptions;
  private sceneRendererInitializing = false;
  private lastNestedScenePlanes: NestedScenePlaneStats | null = null;
  private readonly nestedFrameEpochs = new SceneNestedFrameEpochs();

  constructor(options: SharedScene3DProcessorOptions) {
    this.options = options;
  }

  /**
   * Renders the composition frames of 3D nested-composition planes and submits them before the
   * scene pass samples them. Planes showing the same composition frame share one render, and a
   * frame rendered at the render loop's current content epoch is shown again without rendering
   * (a scene-camera move does not change it).
   */
  private preRenderNestedScenePlanes(
    layerData: LayerRenderData[],
    device: GPUDevice,
    width: number,
    height: number,
    targetId: string | undefined,
    timelineIsPlaying: boolean,
  ): void {
    this.lastNestedScenePlanes = null;
    const entries = layerData.filter(isSceneNestedCompositionLayer);
    if (entries.length === 0) return;
    const d = this.options.renderDeps;
    const isExporting = d.exportCanvasManager.getIsExporting();
    const nestedRenderer = d.nestedCompRenderer;
    const sampler = d.sampler;
    let failed: LayerRenderData[] = entries;
    if (nestedRenderer && sampler) {
      const particleQuality = isExporting ? 'export' as const : 'preview' as const;
      const isPlaying = (d.renderLoop?.getIsPlaying() ?? false) && timelineIsPlaying;
      // Only the main preview frame follows the render loop's epoch; independent targets render
      // on their own schedule (see renderScheduler) and always render their planes.
      const contentEpoch = isExporting || targetId !== undefined ? null : d.renderLoop?.getContentEpoch() ?? null;
      let reused = 0;
      const encoder = device.createCommandEncoder({ label: 'scene-nested-compositions' });
      const result = preRenderSceneNestedCompositions(entries, (data, nested) => {
        const renderScale = resolveNestedPreviewRenderScale({
          compositionWidth: nested.width,
          compositionHeight: nested.height,
          outputWidth: width,
          outputHeight: height,
          isPlaying,
          particleQuality,
        });
        const frameRate = nested.frameRate ?? 30;
        const occurrence = sceneNestedOccurrenceKey(nested.compositionId, data.layer.id);
        if (nested.partial !== true && this.nestedFrameEpochs.canReuse(occurrence, contentEpoch)) {
          const view = nestedRenderer.reuseRenderedFrame(nested.compositionId, data.layer.id, nested.width,
            nested.height, renderScale, nested.currentTime, frameRate);
          if (view) {
            reused += 1;
            return view;
          }
        }
        const view = nestedRenderer.preRender(
          nested.compositionId,
          nested.layers,
          nested.width,
          nested.height,
          encoder,
          sampler,
          nested.currentTime,
          nested.sceneClips,
          nested.sceneTracks,
          0,
          false,
          particleQuality,
          undefined,
          data.layer.id,
          renderScale,
          frameRate,
          nested.partial !== true,
        );
        this.nestedFrameEpochs.record(occurrence, contentEpoch, view !== null && nested.partial !== true);
        return view;
      });
      device.queue.submit([encoder.finish()]);
      this.lastNestedScenePlanes = {
        planes: entries.length,
        rendered: result.rendered - reused,
        shared: result.shared,
        reused,
      };
      failed = result.failed;
    }
    if (failed.length === 0) return;
    if (isExporting && targetId === undefined) {
      throw new Error('Export frame deferred because a nested composition was not ready');
    }
    for (const data of failed) {
      const index = layerData.indexOf(data);
      if (index >= 0) layerData.splice(index, 1);
    }
  }

  /** Planes, child renders, shared reuses and frames kept from the previous render, last pre-render. */
  getLastNestedScenePlaneStats(): NestedScenePlaneStats | null {
    return this.lastNestedScenePlanes;
  }

  process3DLayers(
    layerData: LayerRenderData[],
    device: GPUDevice,
    width: number,
    height: number,
    referenceWidthOrCameraOverride: number | SceneCameraConfig | null = width,
    referenceHeightOrTargetId: number | string = height,
    cameraOverride?: SceneCameraConfig | null,
    targetId?: string,
    timelineTimeSeconds = 0,
    effectRenderClock?: EffectRenderClockContext,
    /** Scene of a composition that is not open in the editor: its own camera, effectors and time. */
    scene?: RenderSurfaceSceneContext & { compositionId: string },
  ): void {
    const hasReferenceSize = typeof referenceWidthOrCameraOverride === 'number';
    const referenceWidth = hasReferenceSize ? referenceWidthOrCameraOverride : width;
    const referenceHeight = hasReferenceSize && typeof referenceHeightOrTargetId === 'number'
      ? referenceHeightOrTargetId
      : height;
    const resolvedCameraOverride = hasReferenceSize
      ? cameraOverride
      : referenceWidthOrCameraOverride;
    const resolvedTargetId = hasReferenceSize
      ? targetId
      : typeof referenceHeightOrTargetId === 'string' ? referenceHeightOrTargetId : undefined;
    const timelineState = useTimelineStore.getState();
    this.preRenderNestedScenePlanes(layerData, device, width, height, resolvedTargetId, timelineState.isPlaying);
    const indices3D: number[] = [];
    for (let i = 0; i < layerData.length; i++) {
      const source = layerData[i].layer.source;
      if (!layerData[i].layer.is3D || source?.type === 'gaussian-avatar') {
        continue;
      }
      indices3D.push(i);
    }
    if (indices3D.length === 0) return;
    const d = this.options.renderDeps;
    const renderer = d.sceneRenderer;
    const isRealtimePlayback = (d.renderLoop?.getIsPlaying() ?? false)
      && !d.exportCanvasManager.getIsExporting();
    const preciseSplatSorting = d.exportCanvasManager.getIsExporting();

    if (!renderer || !renderer.isInitialized) {
      if (!this.sceneRendererInitializing && !renderer?.isInitialized) {
        this.sceneRendererInitializing = true;
        void import('../../native3d/NativeSceneRenderer').then(async ({ getNativeSceneRenderer }) => {
          const r = getNativeSceneRenderer();
          if (!await r.initialize(width, height)) return;
          d.sceneRenderer = r;
          log.info('Shared scene renderer initialized lazily');
          // This frame went out without its 3D layers. A paused editor draws no other one by itself, so after
          // a GPU loss the scene stayed missing until the next seek or edit.
          d.renderLoop?.requestRender();
        }).catch(error => {
          log.warn('Shared scene renderer could not be initialized; the next frame tries again', error);
        }).finally(() => { this.sceneRendererInitializing = false; });
      }
      for (let i = indices3D.length - 1; i >= 0; i--) {
        layerData.splice(indices3D[i], 1);
      }
      return;
    }
    const sceneTime = scene ? timelineTimeSeconds : this.options.getEffectiveTimelineTime();
    const cameraContext = scene || resolvedCameraOverride
      ? { ...(scene ? { ...scene, sceneNavClipId: null } : {}), ...(resolvedCameraOverride ? { previewCameraOverride: resolvedCameraOverride } : {}) }
      : undefined;
    const includedLayers = new Set(indices3D.map((index) => layerData[index]));
    const layers3D = collectScene3DLayers(layerData, {
      width,
      height,
      preciseVideoSampling: !isRealtimePlayback,
      preciseSplatSorting,
      timelineTimeSeconds: sceneTime,
      includeLayer: (data) => includedLayers.has(data),
    });

    const baseCamera = {
      ...resolveRenderableSharedSceneCamera(
        { width, height },
        sceneTime,
        cameraContext,
      ),
      referenceSize: { width: referenceWidth, height: referenceHeight },
    };
    const camera = withCurveLabelCameras(baseCamera, layers3D, sceneTime,
      time => resolveRenderableSharedSceneCamera({ width, height }, time, cameraContext));
    const activeSplatEffectors = scene
      ? this.options.collectActiveSplatEffectors(width, height, sceneTime, scene)
      : this.options.collectActiveSplatEffectors(width, height);
    const renderLayers3D = layers3D.map((layer) => {
      if (layer.kind !== 'splat' || layer.gaussianSplatIsSequence !== true) {
        return layer;
      }
      const previewMaxSplats = preciseSplatSorting ? undefined : this.options.gaussianSequenceFacet.getPreviewMaxSplats(layer);
      if (!previewMaxSplats) {
        return layer;
      }
      return {
        ...layer,
        gaussianSplatRuntimeKey: this.options.gaussianSequenceFacet.getRuntimeKey(
          layer.gaussianSplatRuntimeKey,
          previewMaxSplats,
        ),
        gaussianSplatSettings: {
          ...(layer.gaussianSplatSettings ?? DEFAULT_GAUSSIAN_SPLAT_SETTINGS),
          render: {
            ...(layer.gaussianSplatSettings?.render ?? DEFAULT_GAUSSIAN_SPLAT_SETTINGS.render),
            maxSplats: previewMaxSplats,
          },
        },
      };
    });
    const nativeSplatLayers = renderLayers3D.filter((layer): layer is SceneSplatLayer =>
      layer.kind === 'splat',
    );
    const nativeRenderer = getGaussianSplatGpuRenderer();
    const engineState = useEngineStore.getState();
    const effectivePreviewCameraOverride = resolvedCameraOverride === undefined
      ? engineState.previewCameraOverride
      : resolvedCameraOverride;
    const isDraggingPlayhead = timelineState.isDraggingPlayhead;
    const primarySelectedClipId = timelineState.primarySelectedClipId && timelineState.selectedClipIds.has(timelineState.primarySelectedClipId)
      ? timelineState.primarySelectedClipId
      : timelineState.selectedClipIds.values().next().value as string | undefined;
    // A preview with its own edit camera decides for itself; the others share the main picture.
    const targetGizmoVisible = resolvedTargetId
      ? readTargetSceneGizmoVisible(resolvedTargetId)
      : undefined;
    const sceneGizmoVisible = (targetGizmoVisible ?? engineState.sceneGizmoVisible !== false) && !scene;
    const sceneOverlayActive = (engineState.activeSceneOverlayOwners?.size ?? 0) > 0;
    const sceneGizmoClipId = sceneGizmoVisible
      ? engineState.sceneGizmoClipIdOverride ?? (
          resolvedCameraOverride !== undefined
            ? primarySelectedClipId ?? null
            : effectivePreviewCameraOverride ? null : primarySelectedClipId ?? null
        )
      : null;
    const sceneGizmoClip = sceneGizmoClipId
      ? timelineState.clips.find((clip) => clip.id === sceneGizmoClipId) ?? null
      : null;
    const sceneGizmoUsesActiveViewCamera =
      resolvedCameraOverride === undefined &&
      !effectivePreviewCameraOverride &&
      sceneGizmoClip?.source?.type === 'camera' &&
      sceneGizmoClipId === engineState.sceneNavClipId;
    const sceneGizmoCameraTransform = sceneGizmoClip?.source?.type === 'camera'
      ? buildCameraGizmoTransform(
          sceneGizmoClip,
          timelineState.playheadPosition,
          { width, height },
          {
            clips: timelineState.clips,
            clipKeyframes: timelineState.clipKeyframes,
          },
        )
      : null;
    const sceneGizmoHasRenderableLayer = sceneGizmoClipId
      ? renderLayers3D.some((layer) => layer.clipId === sceneGizmoClipId)
      : false;
    const sceneGizmo: SceneGizmoRenderOptions | null = sceneGizmoClipId &&
      !sceneGizmoUsesActiveViewCamera &&
      timelineState.isExporting !== true &&
      (timelineState.isPlaying !== true || sceneOverlayActive) &&
      (sceneGizmoHasRenderableLayer || sceneGizmoCameraTransform)
      ? {
          clipId: sceneGizmoClipId,
          mode: engineState.sceneGizmoMode,
          hoveredAxis: engineState.sceneGizmoHoveredAxis,
          ...(sceneGizmoCameraTransform ?? {}),
        }
      : null;
    for (const layer of nativeSplatLayers) {
      const previewMaxSplats = preciseSplatSorting ? undefined : this.options.gaussianSequenceFacet.getPreviewMaxSplats(layer);
      const sceneKey = this.options.getNativeGaussianSplatSceneKey(layer.clipId, layer.gaussianSplatRuntimeKey);
      const canHoldSequenceFrame = layer.gaussianSplatIsSequence === true && this.options.gaussianSequenceFacet.hasLastSharedFrame();
      if (!nativeRenderer.hasScene(sceneKey) && !this.options.isSplatLoading(sceneKey)) {
        const canDeferDragLoad =
          layer.gaussianSplatIsSequence === true &&
          isDraggingPlayhead &&
          !isRealtimePlayback &&
          canHoldSequenceFrame;
        if (!canDeferDragLoad) {
          const request = {
            sceneKey,
            clipId: layer.clipId,
            url: layer.gaussianSplatUrl,
            fileName: layer.gaussianSplatFileName ?? layer.layerId,
            file: layer.gaussianSplatFile,
            showProgress: timelineState.isExporting === true || (layer.gaussianSplatIsSequence === true && previewMaxSplats)
              ? false
              : undefined,
            maxSplats: previewMaxSplats,
          };
          if (layer.gaussianSplatIsSequence === true && canHoldSequenceFrame) {
            this.options.gaussianSequenceFacet.scheduleBackgroundLoad(request, true);
          } else {
            void this.options.ensureGaussianSplatSceneLoaded(request);
          }
        }
      }
      if (!preciseSplatSorting) {
        this.options.gaussianSequenceFacet.preloadNearbyFrames(
          layer,
          nativeRenderer,
          isRealtimePlayback,
          isDraggingPlayhead,
          previewMaxSplats,
        );
        this.options.gaussianSequenceFacet.prunePreviewScenes(layer, nativeRenderer, previewMaxSplats);
      }
    }

    const sequenceTargetLayer = nativeSplatLayers.find((layer) => layer.gaussianSplatIsSequence === true);
    const sequenceTargetSceneKey = sequenceTargetLayer
      ? this.options.getNativeGaussianSplatSceneKey(sequenceTargetLayer.clipId, sequenceTargetLayer.gaussianSplatRuntimeKey)
      : undefined;
    const sequenceRenderedSceneKey = sequenceTargetSceneKey && nativeRenderer.hasScene(sequenceTargetSceneKey)
      ? sequenceTargetSceneKey
      : undefined;

    const sceneTargetKey = resolvedTargetId ?? 'main';
    let textureView = renderer.renderScene(
      device,
      renderLayers3D,
      camera,
      activeSplatEffectors,
      isRealtimePlayback,
      sceneGizmo,
      d.maskTextureManager,
      sceneTargetKey,
      d.effectsPipeline && d.sampler
        ? { effectsPipeline: d.effectsPipeline, sampler: d.sampler, timelineTimeSeconds, effectRenderClock }
        : undefined,
      resolveSceneRenderOptions(scene?.compositionId),
    );
    const gizmoTextureView = sceneGizmo
      ? renderer.getGizmoOverlayView?.(sceneTargetKey) ?? null
      : null;
    const hasSplatSequence = nativeSplatLayers.some((layer) => layer.gaussianSplatIsSequence === true);
    if (textureView && hasSplatSequence && !resolvedTargetId) {
      this.options.gaussianSequenceFacet.setLastSharedFrame({
        textureView,
        sceneKey: sequenceRenderedSceneKey ?? sequenceTargetSceneKey ?? '',
        width,
        height,
      });
    }
    if (!textureView) {
      const lastSharedSplatSequenceFrame = this.options.gaussianSequenceFacet.getLastSharedFrame();
      const canHoldLastSplatSequenceFrame =
        !resolvedTargetId &&
        hasSplatSequence &&
        lastSharedSplatSequenceFrame !== null &&
        lastSharedSplatSequenceFrame.width === width &&
        lastSharedSplatSequenceFrame.height === height;
      if (canHoldLastSplatSequenceFrame) {
        textureView = lastSharedSplatSequenceFrame!.textureView;
        this.options.debugSnapshotFacet.setSplatSequenceDebugSnapshot(this.options.getLastRenderDebugSnapshot(), {
          targetSceneKey: sequenceTargetSceneKey,
          renderedSceneKey: lastSharedSplatSequenceFrame!.sceneKey || undefined,
          mode: 'held',
          visualFrameChangesLastSecond: this.options.gaussianSequenceFacet.recordVisualFrame(
            lastSharedSplatSequenceFrame!.sceneKey || undefined,
            false,
          ),
          backgroundLoads: this.options.gaussianSequenceFacet.getBackgroundLoadCount(),
        });
      } else {
        if (!hasSplatSequence) {
          this.options.gaussianSequenceFacet.clearLastSharedFrame();
        }
        if (hasSplatSequence) {
          this.options.debugSnapshotFacet.setSplatSequenceDebugSnapshot(this.options.getLastRenderDebugSnapshot(), {
            targetSceneKey: sequenceTargetSceneKey,
            renderedSceneKey: undefined,
            mode: 'missing',
            visualFrameChangesLastSecond: this.options.gaussianSequenceFacet.recordVisualFrame(undefined, false),
            backgroundLoads: this.options.gaussianSequenceFacet.getBackgroundLoadCount(),
          });
        }
        for (let i = indices3D.length - 1; i >= 0; i--) {
          layerData.splice(indices3D[i], 1);
        }
        return;
      }
    } else if (hasSplatSequence) {
      this.options.debugSnapshotFacet.setSplatSequenceDebugSnapshot(this.options.getLastRenderDebugSnapshot(), {
        targetSceneKey: sequenceTargetSceneKey,
        renderedSceneKey: sequenceRenderedSceneKey,
        mode: 'target',
        visualFrameChangesLastSecond: this.options.gaussianSequenceFacet.recordVisualFrame(sequenceRenderedSceneKey, true),
        backgroundLoads: this.options.gaussianSequenceFacet.getBackgroundLoadCount(),
      });
    }

    if (!textureView) {
      for (let i = indices3D.length - 1; i >= 0; i--) {
        layerData.splice(indices3D[i], 1);
      }
      return;
    }

    const insertIdx = indices3D[0];
    if (d.sampler && renderLayers3D.some(layer => nodePreviewTextureTap.has(`scene:${layer.clipId}`))) {
      const encoder = device.createCommandEncoder({ label: 'node-preview-scene' });
      for (const layer of renderLayers3D) nodePreviewTextureTap.capture(`scene:${layer.clipId}`, device, encoder, d.sampler, textureView, width, height);
      device.queue.submit([encoder.finish()]);
    }
    const compositeStyle = sceneCompositeStyle(layerData, renderLayers3D, !!(d.effectsPipeline && d.sampler), renderer.hasProjectedStrandEffects(sceneTargetKey));
    const sceneTexturePixelScale = calculateSourcePixelScale(
      width,
      height,
      referenceWidth,
      referenceHeight,
    );
    const sceneTextureCompensation = 1 / Math.max(sceneTexturePixelScale, 0.000001);
    const syntheticLayer: Layer = {
      id: '__scene_3d__',
      name: '3D Scene',
      visible: true,
      ...compositeStyle,
      source: { type: 'image' },
      position: { x: 0, y: 0, z: 0 },
      // The native scene is already rasterized for this viewport. Compensate
      // the compositor's source-pixel scale so it remains a fullscreen scene
      // instead of being aspect-fit a second time in 3D editor panes.
      scale: { x: sceneTextureCompensation, y: sceneTextureCompensation },
      rotation: { x: 0, y: 0, z: 0 },
    };

    const syntheticData: LayerRenderData = {
      layer: syntheticLayer,
      isVideo: false,
      externalTexture: null,
      textureView,
      sourceWidth: width,
      sourceHeight: height,
    };

    for (let i = indices3D.length - 1; i >= 0; i--) {
      layerData.splice(indices3D[i], 1);
    }
    layerData.splice(insertIdx, 0, syntheticData);
    if (gizmoTextureView) {
      layerData.push({
        layer: {
          id: '__scene_gizmo__',
          name: 'Scene Gizmo',
          visible: true,
          opacity: 1,
          blendMode: 'normal',
          source: { type: 'image' },
          effects: [],
          position: { x: 0, y: 0, z: 0 },
          scale: { x: sceneTextureCompensation, y: sceneTextureCompensation },
          rotation: { x: 0, y: 0, z: 0 },
        },
        isVideo: false,
        externalTexture: null,
        textureView: gizmoTextureView,
        sourceWidth: width,
        sourceHeight: height,
      });
    }
  }
}
