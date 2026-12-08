import type { Layer } from '../../core/types';
import type { SceneCameraConfig } from '../../scene/types';
import { applyMotionRenderPlacement } from '../../motion/MotionTypes';
import {
  createMotionFrameRuntimeAdmission,
  describeMotionFrameRuntimeFailure,
  getMotionDeviceMaxInstances,
  getMotionDeviceTextureLimits,
  getMotionRenderSizeForAdmission,
  hasMotionFrameLayers,
} from '../../motion/MotionFrameRuntime';
import { useRenderTargetStore } from '../../../stores/renderTargetStore';
import { useMediaStore } from '../../../stores/mediaStore';
import type { RenderDeps } from '../RenderDispatcher';
import type { PreviewFrameRecorder } from './dispatcherTelemetry';
import { TargetPreviewLayerCollector } from './targetPreviewLayerCollector';
import { calculateSourcePixelScale } from '../../../utils/sourcePixelScale';
import type { RenderSurfaceFrameContext, RenderSurfaceSceneContext } from '../../../services/render/renderHostTypes';
import { Logger } from '../../../services/logger';
import { resolveNestedPreviewRenderScale } from '../NestedCompRenderer';
import { useTimelineStore } from '../../../stores/timeline';
import type { EffectRenderClockContext } from '../../../effects/_shared/byteTexture';
import { MulticamPreviewPresentationState } from './multicamPreviewPresentation';

const log = Logger.create('TargetPreviewRenderer');

interface TargetBuffers {
  device: GPUDevice;
  width: number;
  height: number;
  pingTexture: GPUTexture;
  pongTexture: GPUTexture;
  effectTexture: GPUTexture;
  effectTexture2: GPUTexture;
  pingView: GPUTextureView;
  pongView: GPUTextureView;
  effectView: GPUTextureView;
  effectView2: GPUTextureView;
}

type Process3DLayers = (
  layerData: ReturnType<TargetPreviewLayerCollector['collect']>,
  device: GPUDevice,
  width: number,
  height: number,
  referenceWidth: number,
  referenceHeight: number,
  cameraOverride?: SceneCameraConfig | null,
  targetId?: string,
  timelineTimeSeconds?: number,
  effectRenderClock?: EffectRenderClockContext,
  scene?: RenderSurfaceSceneContext & { compositionId: string },
) => void;

/**
 * Render size of a composition that is not open in the editor: its own size at the editor's
 * preview quality. The engine resolution belongs to the active composition; a 16:9 stage drawn
 * into a 3840×800 frame came out squeezed. Null = the engine resolution fits.
 */
export function resolvePinnedRenderSize(
  composition: { width: number; height: number } | undefined,
  activeComposition: { width: number; height: number } | undefined,
  baseResolution: { width: number; height: number },
): { width: number; height: number } | null {
  if (!composition || !activeComposition || composition === activeComposition) return null;
  if (!(composition.width > 0 && composition.height > 0 && activeComposition.width > 0)) return null;
  const quality = Math.min(1, baseResolution.width / activeComposition.width);
  const width = Math.max(1, Math.round(composition.width * quality));
  const height = Math.max(1, Math.round(composition.height * quality));
  return width === baseResolution.width && height === baseResolution.height ? null : { width, height };
}

/** Gizmo visibility of a preview with its own edit camera; undefined when it follows the main picture. */
export function readTargetSceneGizmoVisible(targetId: string): boolean | undefined {
  return useRenderTargetStore.getState().targets.get(targetId)?.viewportOverride?.sceneGizmoVisible;
}

export class TargetPreviewRenderer {
  private readonly deps: RenderDeps;
  private readonly layerCollector: TargetPreviewLayerCollector;
  private readonly recordMainPreviewFrame: PreviewFrameRecorder;
  private readonly process3DLayers: Process3DLayers;
  private readonly getEffectiveTimelineTime: () => number;
  private readonly getIsDraggingPlayhead: () => boolean;
  private readonly targetBuffers = new Map<string, TargetBuffers>();
  private readonly multicamPresentation = new MulticamPreviewPresentationState();

  constructor(
    deps: RenderDeps,
    recordMainPreviewFrame: PreviewFrameRecorder,
    process3DLayers: Process3DLayers,
    getEffectiveTimelineTime: () => number,
    getIsDraggingPlayhead: () => boolean,
  ) {
    this.deps = deps;
    this.layerCollector = new TargetPreviewLayerCollector(deps);
    this.recordMainPreviewFrame = recordMainPreviewFrame;
    this.process3DLayers = process3DLayers;
    this.getEffectiveTimelineTime = getEffectiveTimelineTime;
    this.getIsDraggingPlayhead = getIsDraggingPlayhead;
  }

  private getTargetBuffers(canvasId: string, device: GPUDevice, width: number, height: number): TargetBuffers {
    const current = this.targetBuffers.get(canvasId);
    if (current?.device === device && current.width === width && current.height === height) {
      return current;
    }
    current?.pingTexture.destroy();
    current?.pongTexture.destroy();
    current?.effectTexture.destroy();
    current?.effectTexture2.destroy();
    // Feedback effects copy their rendered output into the next frame's history.
    const usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
      | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC;
    const pingTexture = device.createTexture({ size: [width, height], format: 'rgba8unorm', usage });
    const pongTexture = device.createTexture({ size: [width, height], format: 'rgba8unorm', usage });
    const effectTexture = device.createTexture({ size: [width, height], format: 'rgba8unorm', usage });
    const effectTexture2 = device.createTexture({ size: [width, height], format: 'rgba8unorm', usage });
    const buffers = {
      device,
      width,
      height,
      pingTexture,
      pongTexture,
      effectTexture,
      effectTexture2,
      pingView: pingTexture.createView(),
      pongView: pongTexture.createView(),
      effectView: effectTexture.createView(),
      effectView2: effectTexture2.createView(),
    };
    this.targetBuffers.set(canvasId, buffers);
    return buffers;
  }

  private releaseTargetBuffers(canvasId: string): void {
    const buffers = this.targetBuffers.get(canvasId);
    buffers?.pingTexture.destroy();
    buffers?.pongTexture.destroy();
    buffers?.effectTexture.destroy();
    buffers?.effectTexture2.destroy();
    this.targetBuffers.delete(canvasId);
  }

  releaseTarget(canvasId: string): void {
    this.releaseTargetBuffers(canvasId);
    this.multicamPresentation.release(canvasId, true);
  }

  renderToPreviewCanvas(
    canvasId: string,
    layers: Layer[],
    frameContext?: RenderSurfaceFrameContext,
  ): void {
    const d = this.deps;
    if (d.isRecovering()) return;

    const device = d.getDevice();
    const canvasTarget = d.targetCanvases.get(canvasId);
    const canvasContext = canvasTarget?.context;
    if (!device || !canvasContext || !d.compositorPipeline || !d.outputPipeline || !d.sampler || !d.renderTargetManager) return;

    const targets = useRenderTargetStore.getState().targets;
    const target = targets.get(canvasId);
    const viewportOverride = target?.viewportOverride;
    const baseResolution = d.renderTargetManager.getResolution();
    const maxTextureSize = device.limits.maxTextureDimension2D;
    const mediaState = useMediaStore.getState();
    const compositionId = frameContext?.compositionId ?? mediaState.activeCompositionId;
    const composition = compositionId
      ? mediaState.compositions.find((candidate) => candidate.id === compositionId)
      : undefined;
    const showGrid = target?.showTransparencyGrid ?? false;
    const multicamFrame = target?.source?.type === 'multicam-angle' && canvasTarget
      ? this.multicamPresentation.prepare(
          canvasId,
          canvasTarget.canvas,
          { width: composition?.width ?? baseResolution.width, height: composition?.height ?? baseResolution.height },
          layers,
          showGrid,
          device,
          canvasContext,
        )
      : null;
    if (!multicamFrame) this.multicamPresentation.release(canvasId, true);
    if (multicamFrame?.unchanged) return;
    const pinnedSize = viewportOverride || multicamFrame ? null : resolvePinnedRenderSize(
      composition,
      mediaState.compositions.find((candidate) => candidate.id === mediaState.activeCompositionId),
      baseResolution,
    );
    const width = multicamFrame?.width
      ?? Math.max(1, Math.min(maxTextureSize, Math.round(viewportOverride?.width ?? pinnedSize?.width ?? baseResolution.width)));
    const height = multicamFrame?.height
      ?? Math.max(1, Math.min(maxTextureSize, Math.round(viewportOverride?.height ?? pinnedSize?.height ?? baseResolution.height)));
    d.compositorPipeline.beginFrame();
    const layerData = this.layerCollector.collect(layers);
    // Layer scales are defined against COMPOSITION pixels even in editor
    // viewports: keeping the panel size as reference inflated sourcePixelScale
    // by comp/panel (e.g. ~4.8x in a 400px panel), blowing 3D footprints far
    // past the editor camera. camera.viewport stays the panel size.
    const referenceWidth = composition?.width ?? width;
    const referenceHeight = composition?.height ?? height;
    const usesLocalBuffers = Boolean(viewportOverride) || Boolean(multicamFrame) || pinnedSize !== null;
    if (!usesLocalBuffers) this.releaseTargetBuffers(canvasId);
    const localBuffers = usesLocalBuffers
      ? this.getTargetBuffers(canvasId, device, width, height)
      : null;
    const indPingView = localBuffers?.pingView ?? d.renderTargetManager?.getIndependentPingView();
    const indPongView = localBuffers?.pongView ?? d.renderTargetManager?.getIndependentPongView();
    if (!indPingView || !indPongView) return;

    const targetTimelineTime = frameContext?.timelineTimeSeconds ?? this.getEffectiveTimelineTime();
    const effectRenderClock = { frameRate: composition?.frameRate ?? 30, scopeId: compositionId ?? `target:${canvasId}` };
    this.process3DLayers(
      layerData,
      device,
      width,
      height,
      referenceWidth,
      referenceHeight,
      viewportOverride?.cameraOverride,
      canvasId,
      targetTimelineTime,
      effectRenderClock,
      frameContext?.scene ? { ...frameContext.scene, compositionId: frameContext.compositionId } : undefined,
    );

    d.outputPipeline.updateResolution(width, height);

    if (layerData.length === 0) {
      if (this.getIsDraggingPlayhead()) {
        if (!multicamFrame) this.recordMainPreviewFrame('target-empty-hold');
        return;
      }
      const commandEncoder = device.createCommandEncoder();
      const blackTex = d.renderTargetManager.getBlackTexture();
      if (blackTex) {
        const blackView = blackTex.createView();
        const blackBindGroup = d.outputPipeline.createOutputBindGroup(d.sampler, blackView, showGrid ? 'grid' : 'normal');
        d.outputPipeline.renderToCanvas(commandEncoder, canvasContext, blackBindGroup);
        if (!multicamFrame) this.recordMainPreviewFrame('target-empty');
      }
      device.queue.submit([commandEncoder.finish()]);
      return;
    }

    const commandEncoder = device.createCommandEncoder();
    const motionFrameLayers = layerData.map((data) => data.layer);
    const motionFrameAdmission = hasMotionFrameLayers(motionFrameLayers)
      ? createMotionFrameRuntimeAdmission({
          consumer: 'target-preview',
          compositionId: frameContext?.compositionId
            ?? useMediaStore.getState().activeCompositionId
            ?? 'timeline:active',
          timelineTimeSeconds: targetTimelineTime,
          layers: motionFrameLayers,
          deviceMaxInstances: getMotionDeviceMaxInstances(device),
          ...getMotionDeviceTextureLimits(device),
          allowSupersetReuse: true,
        })
      : undefined;
    if (motionFrameAdmission && !motionFrameAdmission.ok) {
      log.warn('Target Motion frame admission failed; affected Motion layers are hidden', {
        canvasId,
        failure: describeMotionFrameRuntimeFailure(motionFrameAdmission),
      });
    }
    for (let index = layerData.length - 1; index >= 0; index -= 1) {
      const data = layerData[index];
      if (data.layer.source?.type !== 'motion') continue;
      if (!motionFrameAdmission?.ok) {
        layerData.splice(index, 1);
        continue;
      }
      const rendered = d.motionRenderer?.renderLayer(
        data.layer,
        commandEncoder,
        motionFrameAdmission,
      );
      const size = rendered ?? getMotionRenderSizeForAdmission(data.layer, motionFrameAdmission);
      data.layer = applyMotionRenderPlacement(data.layer, size, { width: referenceWidth, height: referenceHeight });
      data.textureView = rendered?.textureView ?? null;
      data.sourceWidth = size.width;
      data.sourceHeight = size.height;
    }

    if (d.nestedCompRenderer) {
      for (let i = layerData.length - 1; i >= 0; i--) {
        const data = layerData[i];
        const nested = data.layer.source?.nestedComposition;
        if (!nested) continue;
        const nestedPreviewRenderScale = resolveNestedPreviewRenderScale({
          compositionWidth: nested.width,
          compositionHeight: nested.height,
          outputWidth: width,
          outputHeight: height,
          isPlaying: useTimelineStore.getState().isPlaying,
          particleQuality: 'preview',
        });
        const view = d.nestedCompRenderer.preRender(
          nested.compositionId,
          nested.layers,
          nested.width,
          nested.height,
          commandEncoder,
          d.sampler,
          nested.currentTime,
          nested.sceneClips,
          nested.sceneTracks,
          0,
          false,
          'preview',
          motionFrameAdmission,
          data.layer.id,
          nestedPreviewRenderScale,
          nested.frameRate ?? 30,
        );
        if (view) data.textureView = view;
        else layerData.splice(i, 1);
      }
    }

    if (d.compositor) {
      const effectTempTexture = localBuffers?.effectTexture
        ?? d.renderTargetManager.getEffectTempTexture()
        ?? undefined;
      const effectTempView = localBuffers?.effectView
        ?? d.renderTargetManager.getEffectTempView()
        ?? undefined;
      const effectTempTexture2 = localBuffers?.effectTexture2
        ?? d.renderTargetManager.getEffectTempTexture2()
        ?? undefined;
      const effectTempView2 = localBuffers?.effectView2
        ?? d.renderTargetManager.getEffectTempView2()
        ?? undefined;
      const result = d.compositor.composite(layerData, commandEncoder, {
        device,
        sampler: d.sampler,
        pingView: indPingView,
        pongView: indPongView,
        outputWidth: width,
        outputHeight: height,
        referenceWidth,
        referenceHeight,
        skipEffects: false,
        effectTempTexture,
        effectTempView,
        effectTempTexture2,
        effectTempView2,
        motionTime: frameContext?.timelineTimeSeconds ?? this.getEffectiveTimelineTime(),
        particleQuality: 'preview',
        effectRenderClock,
      });
      const outputBindGroup = d.outputPipeline.createOutputBindGroup(
        d.sampler,
        result.finalView,
        showGrid ? 'grid' : 'normal',
      );
      d.outputPipeline.renderToCanvas(commandEncoder, canvasContext, outputBindGroup);
      if (!multicamFrame) this.recordMainPreviewFrame('target-canvas', layerData);
      device.queue.submit([commandEncoder.finish()]);
      if (multicamFrame) this.multicamPresentation.recordPresented(canvasId, multicamFrame);
      return;
    }

    let readView = indPingView;
    let writeView = indPongView;

    const clearPass = commandEncoder.beginRenderPass({
      colorAttachments: [{ view: readView, clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: 'clear', storeOp: 'store' }],
    });
    clearPass.end();

    for (const data of layerData) {
      const layer = data.layer;
      const uniformBuffer = d.compositorPipeline!.getOrCreateUniformBuffer(layer.id);
      const sourceAspect = data.sourceWidth / data.sourceHeight;
      const outputAspect = width / height;
      const sourcePixelScale = calculateSourcePixelScale(
        data.sourceWidth,
        data.sourceHeight,
        referenceWidth,
        referenceHeight,
      );
      const maskLookupId = layer.maskClipId || layer.id;
      const maskManager = d.maskTextureManager!;
      const maskInfo = maskManager.getMaskInfo(maskLookupId) ?? { hasMask: false, view: maskManager.getWhiteMaskView() };
      const hasMask = maskInfo.hasMask;
      const maskTextureView = maskInfo.view;

      d.compositorPipeline!.updateLayerUniforms(
        layer,
        sourceAspect,
        outputAspect,
        hasMask,
        uniformBuffer,
        undefined,
        sourcePixelScale,
      );

      let pipeline: GPURenderPipeline;
      let bindGroup: GPUBindGroup;

      if (data.isVideo && data.externalTexture) {
        pipeline = d.compositorPipeline!.getExternalCompositePipeline()!;
        bindGroup = d.compositorPipeline!.createExternalCompositeBindGroup(d.sampler!, readView, data.externalTexture, uniformBuffer, maskTextureView);
      } else if (data.textureView) {
        pipeline = d.compositorPipeline!.getCompositePipeline()!;
        bindGroup = d.compositorPipeline!.createCompositeBindGroup(d.sampler!, readView, data.textureView, uniformBuffer, maskTextureView);
      } else {
        continue;
      }

      const compositePass = commandEncoder.beginRenderPass({
        colorAttachments: [{ view: writeView, loadOp: 'clear', storeOp: 'store' }],
      });
      compositePass.setPipeline(pipeline);
      compositePass.setBindGroup(0, bindGroup);
      compositePass.draw(3);
      compositePass.end();

      [readView, writeView] = [writeView, readView];
    }

    const outputBindGroup = d.outputPipeline!.createOutputBindGroup(d.sampler!, readView, showGrid ? 'grid' : 'normal');
    d.outputPipeline!.renderToCanvas(commandEncoder, canvasContext, outputBindGroup);
    if (!multicamFrame) this.recordMainPreviewFrame('target-canvas', layerData);

    device.queue.submit([commandEncoder.finish()]);
    if (multicamFrame) this.multicamPresentation.recordPresented(canvasId, multicamFrame);
  }
}
