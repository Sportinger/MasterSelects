import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RenderDispatcher } from '../../src/engine/render/RenderDispatcher';
import { getSharedSceneDefaultCameraDistance } from '../../src/engine/scene/SceneCameraUtils';
import { useEngineStore } from '../../src/stores/engineStore';
import { useMediaStore } from '../../src/stores/mediaStore';
import { useTimelineStore } from '../../src/stores/timeline';
import { DEFAULT_PRIMARY_COLOR_PARAMS } from '../../src/types';
import type { RenderDeps } from '../../src/engine/render/RenderDispatcher';
import type { Layer, LayerRenderData } from '../../src/engine/core/types';
import type { SceneCameraConfig } from '../../src/engine/scene/types';
import { createDefaultMotionLayerDefinition } from '../../src/types/motionDesign';

const mockGaussianSplatRenderer = vi.hoisted(() => ({
  isInitialized: true,
  initialize: vi.fn(),
  hasScene: vi.fn(() => true),
  beginFrame: vi.fn(),
  uploadScene: vi.fn(),
  releaseScene: vi.fn(),
  renderToTexture: vi.fn(() => ({ label: 'native-splat-view' })),
  // Precise export waits for streamed LOD packages before rendering a frame.
  waitForLodStreaming: vi.fn(async () => true),
}));

type RenderDispatcherTestAccess = {
  ensureExportLayersReady: RenderDispatcher['ensureExportLayersReady'];
  lastRenderHadContent: boolean;
  lastPreviewTargetTimeMs?: number;
  lastPreviewDisplayedTimeMs?: number;
  lastPreviewTimelineTimeSeconds: number | null;
  render: RenderDispatcher['render'];
  renderToPreviewCanvas: RenderDispatcher['renderToPreviewCanvas'];
  sharedScene3DProcessor: {
    options: {
      collectActiveSplatEffectors: (width: number, height: number) => unknown[];
    };
    process3DLayers: (
      layerData: LayerRenderData[],
      device: GPUDevice,
      width: number,
      height: number,
      cameraOverride?: SceneCameraConfig | null,
      targetId?: string,
    ) => void;
  };
  renderEmptyFrame: RenderDispatcher['renderEmptyFrame'];
  setRenderTimeOverride: RenderDispatcher['setRenderTimeOverride'];
  recordMainPreviewFrame: () => void;
};

vi.mock('../../src/services/logger', () => ({
  Logger: {
    create: vi.fn(() => ({
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    })),
  },
}));

vi.mock('../../src/services/performanceMonitor', () => ({
  reportRenderTime: vi.fn(),
}));

vi.mock('../../src/engine/gaussian/core/GaussianSplatGpuRenderer', () => ({
  getGaussianSplatGpuRenderer: vi.fn(() => mockGaussianSplatRenderer),
}));

function createDispatcher(isPlaying = true) {
  useTimelineStore.setState({ isPlaying });
  const collect = vi.fn(() => []);
  const deps = {
    getDevice: vi.fn(() => ({})),
    isRecovering: vi.fn(() => false),
    sampler: {},
    previewContext: null,
    targetCanvases: new Map(),
    compositorPipeline: {
      beginFrame: vi.fn(),
    },
    effectsPipeline: {},
    outputPipeline: {},
    slicePipeline: null,
    textureManager: {},
    maskTextureManager: null,
    renderTargetManager: {
      getPingView: vi.fn(() => ({})),
      getPongView: vi.fn(() => ({})),
      getResolution: vi.fn(() => ({ width: 1920, height: 1080 })),
      getEffectCompareView: vi.fn(() => null),
    },
    layerCollector: {
      collect,
      getDecoder: vi.fn(() => 'WebCodecs'),
      getWebCodecsInfo: vi.fn(() => undefined),
      hasActiveVideo: vi.fn(() => false),
    },
    compositor: {},
    nestedCompRenderer: null,
    cacheManager: {
      getScrubbingCache: vi.fn(() => null),
      getLastVideoTime: vi.fn(),
      setLastVideoTime: vi.fn(),
    },
    exportCanvasManager: {
      getIsExporting: vi.fn(() => false),
      shouldSkipPreviewOutput: vi.fn(() => false),
    },
    performanceStats: {
      setDecoder: vi.fn(),
      setWebCodecsInfo: vi.fn(),
      setLayerCount: vi.fn(),
    },
    renderLoop: {
      getIsPlaying: vi.fn(() => isPlaying),
      setHasActiveVideo: vi.fn(),
      requestRender: vi.fn(),
    },
  } as unknown as RenderDeps;

  const dispatcher = new RenderDispatcher(deps) as unknown as RenderDispatcherTestAccess;
  const renderEmptyFrame = vi
    .spyOn(dispatcher, 'renderEmptyFrame')
    .mockImplementation(() => {});
  const recordMainPreviewFrame = vi
    .spyOn(dispatcher, 'recordMainPreviewFrame')
    .mockImplementation(() => {});

  return {
    dispatcher,
    deps,
    collect,
    renderEmptyFrame,
    recordMainPreviewFrame,
  };
}

function createRuntimeColorGrade(): NonNullable<Layer['colorCorrection']> {
  return {
    enabled: true,
    graphHash: 'grade-1',
    nodeIds: ['node_primary'],
    primary: {
      ...DEFAULT_PRIMARY_COLOR_PARAMS,
      exposure: 0.25,
      contrast: 1.1,
      pivot: 0.5,
      saturation: 0.9,
      vibrance: 0,
      temperature: 0,
      tint: 0,
      blackPoint: 0,
      whitePoint: 1,
      lift: 0,
      gamma: 1,
      gain: 1,
      offset: 0,
      shadows: 0,
      highlights: 0,
    },
    primaryNodes: [],
    diagnostics: [],
  };
}

describe('RenderDispatcher empty playback hold', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGaussianSplatRenderer.isInitialized = true;
    mockGaussianSplatRenderer.hasScene.mockReturnValue(true);
    useEngineStore.setState({
      sceneNavClipId: null,
      sceneNavFpsMode: false,
      sceneGizmoVisible: true,
      activeSceneOverlayOwners: new Set<string>(),
      sceneGizmoClipIdOverride: null,
      sceneGizmoHoveredAxis: null,
      previewCameraOverride: null,
    });
    useMediaStore.setState({
      files: [],
      activeCompositionId: null,
      compositions: [],
    });
    useTimelineStore.setState({
      isDraggingPlayhead: false,
      playheadPosition: 0,
      tracks: [],
      clips: [],
      getInterpolatedTransform: () => ({
        position: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        rotation: { x: 0, y: 0, z: 0 },
        opacity: 1,
        blendMode: 'normal',
      }),
    });
  });

  it('keeps the last frame on small playback stalls with an active input layer', () => {
    const { dispatcher, deps, renderEmptyFrame, recordMainPreviewFrame } = createDispatcher(true);

    dispatcher.lastRenderHadContent = true;
    dispatcher.lastPreviewTargetTimeMs = 17_667;

    dispatcher.render([{
      id: 'layer-1',
      sourceClipId: 'clip-1',
      visible: true,
      opacity: 1,
      source: {
        type: 'video',
        mediaTime: 17.75,
      },
    } as unknown as Layer]);

    expect(renderEmptyFrame).not.toHaveBeenCalled();
    expect(recordMainPreviewFrame).toHaveBeenCalledWith('playback-stall-hold', undefined, {
      clipId: 'clip-1',
      targetTimeMs: 17_750,
      displayedTimeMs: undefined,
    });
    expect(deps.performanceStats.setLayerCount).toHaveBeenCalledWith(0);
    expect(dispatcher.lastRenderHadContent).toBe(true);
  });

  it('clears the stale preview canvas during playback gaps with no input layers', () => {
    const { dispatcher, deps, renderEmptyFrame, recordMainPreviewFrame } = createDispatcher(true);

    dispatcher.lastRenderHadContent = true;
    dispatcher.lastPreviewTargetTimeMs = 17_667;

    dispatcher.render([]);

    expect(renderEmptyFrame).toHaveBeenCalledTimes(1);
    expect(recordMainPreviewFrame).toHaveBeenCalledWith('empty', undefined, {});
    expect(deps.performanceStats.setLayerCount).toHaveBeenCalledWith(0);
    expect(dispatcher.lastRenderHadContent).toBe(false);
  });

  it('holds the last composite across a clip boundary when source time resets', () => {
    const { dispatcher, deps, renderEmptyFrame, recordMainPreviewFrame } = createDispatcher(true);

    dispatcher.lastRenderHadContent = true;
    dispatcher.lastPreviewTargetTimeMs = 14_967;
    dispatcher.lastPreviewTimelineTimeSeconds = 15.04;

    dispatcher.render([{
      id: 'incoming-layer',
      sourceClipId: 'incoming-clip',
      visible: true,
      opacity: 1,
      source: {
        type: 'video',
        mediaTime: 0.68,
      },
    } as unknown as Layer], { timelineTimeSeconds: 15.08 });

    expect(renderEmptyFrame).not.toHaveBeenCalled();
    expect(recordMainPreviewFrame).toHaveBeenCalledWith('playback-stall-hold', undefined, {
      clipId: 'incoming-clip',
      targetTimeMs: 680,
      displayedTimeMs: undefined,
    });
    expect(deps.performanceStats.setLayerCount).toHaveBeenCalledWith(0);
    expect(dispatcher.lastRenderHadContent).toBe(true);
    expect(dispatcher.lastPreviewTimelineTimeSeconds).toBe(15.08);
  });

  it('clears an empty active layer after a large timeline jump', () => {
    const { dispatcher, renderEmptyFrame, recordMainPreviewFrame } = createDispatcher(true);

    dispatcher.lastRenderHadContent = true;
    dispatcher.lastPreviewTargetTimeMs = 14_967;
    dispatcher.lastPreviewTimelineTimeSeconds = 4;

    dispatcher.render([{
      id: 'jumped-layer',
      sourceClipId: 'jumped-clip',
      visible: true,
      opacity: 1,
      source: {
        type: 'video',
        mediaTime: 0.68,
      },
    } as unknown as Layer], { timelineTimeSeconds: 12 });

    expect(renderEmptyFrame).toHaveBeenCalledTimes(1);
    expect(recordMainPreviewFrame).toHaveBeenCalledWith('empty', undefined, {
      clipId: 'jumped-clip',
      targetTimeMs: 680,
    });
    expect(dispatcher.lastRenderHadContent).toBe(false);
    expect(dispatcher.lastPreviewTimelineTimeSeconds).toBeNull();
  });

  it('holds an independent preview canvas during empty scrub frames', () => {
    const { dispatcher, deps } = createDispatcher(false);
    const createCommandEncoder = vi.fn(() => ({ finish: vi.fn(() => ({})) }));
    deps.getDevice = vi.fn(() => ({
      limits: { maxTextureDimension2D: 8192 },
      createCommandEncoder,
      queue: { submit: vi.fn() },
    })) as RenderDeps['getDevice'];
    deps.targetCanvases.set('edit-preview', { context: {} });
    deps.renderTargetManager.getIndependentPingView = vi.fn(() => ({}));
    deps.renderTargetManager.getIndependentPongView = vi.fn(() => ({}));
    deps.renderTargetManager.getBlackTexture = vi.fn(() => null);
    deps.outputPipeline.updateResolution = vi.fn();
    useTimelineStore.setState({ isDraggingPlayhead: true });

    dispatcher.renderToPreviewCanvas('edit-preview', []);

    expect(deps.outputPipeline.updateResolution).toHaveBeenCalledWith(1920, 1080);
    expect(createCommandEncoder).not.toHaveBeenCalled();

    useTimelineStore.setState({ isDraggingPlayhead: false });
    dispatcher.renderToPreviewCanvas('edit-preview', []);
    expect(createCommandEncoder).toHaveBeenCalledTimes(1);
  });

  it('clears the stale preview canvas on large target jumps with empty layer data', () => {
    const { dispatcher, deps, renderEmptyFrame, recordMainPreviewFrame } = createDispatcher(true);

    dispatcher.lastRenderHadContent = true;
    dispatcher.lastPreviewTargetTimeMs = 17_667;

    dispatcher.render([{
      id: 'layer-1',
      sourceClipId: 'clip-1',
      visible: true,
      opacity: 1,
      source: {
        type: 'video',
        mediaTime: 8.02,
      },
    } as unknown as Layer]);

    expect(renderEmptyFrame).toHaveBeenCalledTimes(1);
    expect(recordMainPreviewFrame).toHaveBeenCalledWith('empty', undefined, {
      clipId: 'clip-1',
      targetTimeMs: 8020,
    });
    expect(deps.performanceStats.setLayerCount).toHaveBeenCalledWith(0);
    expect(dispatcher.lastRenderHadContent).toBe(false);
  });

  it('fails export frames instead of dropping deferred nested compositions', () => {
    const { dispatcher, deps, collect } = createDispatcher(false);
    deps.getDevice = vi.fn(() => ({
      createCommandEncoder: vi.fn(() => ({
        finish: vi.fn(),
      })),
    })) as RenderDeps['getDevice'];
    deps.exportCanvasManager.getIsExporting = vi.fn(() => true);
    deps.nestedCompRenderer = {
      preRender: vi.fn(() => null),
    } as unknown as RenderDeps['nestedCompRenderer'];
    collect.mockReturnValueOnce([{
      layer: {
        id: 'transition-nested',
        visible: true,
        opacity: 1,
        source: {
          type: 'image',
          nestedComposition: {
            compositionId: 'transition-comp',
            layers: [],
            width: 1920,
            height: 1080,
            currentTime: 0,
          },
        },
      },
      textureView: null,
    }]);

    expect(() => dispatcher.render([{} as Layer])).toThrow(/nested composition was not ready/);
  });

  it('fails export before drawing when aggregate Motion admission is over budget', () => {
    const { dispatcher, deps, collect } = createDispatcher(false);
    deps.getDevice = vi.fn(() => ({
      limits: { maxBufferSize: 100_000 * 48 },
    })) as RenderDeps['getDevice'];
    deps.exportCanvasManager.getIsExporting = vi.fn(() => true);
    const createLargeMotionLayer = (id: string): Layer => {
      const motion = createDefaultMotionLayerDefinition('shape');
      if (motion.replicator?.layout.mode !== 'grid') throw new Error('Expected grid');
      motion.replicator.enabled = true;
      motion.replicator.userLimit = 100_000;
      motion.replicator.layout.count = { columns: 300, rows: 200 };
      return {
        id,
        visible: true,
        opacity: 1,
        source: { type: 'motion', motion },
      } as unknown as Layer;
    };
    const layers = [createLargeMotionLayer('motion-a'), createLargeMotionLayer('motion-b')];
    collect.mockReturnValueOnce(layers.map((layer) => ({
      layer,
      textureView: null,
      sourceWidth: 100,
      sourceHeight: 100,
    })));

    expect(() => dispatcher.render(layers, {
      compositionId: 'composition-export',
      timelineTimeSeconds: 4.5,
    })).toThrow(/MOTION_FRAME_RUNTIME_FRAME_BUDGET_EXCEEDED/);
  });

  it('fails export before drawing when Motion texture resources exceed device limits', () => {
    const { dispatcher, deps, collect } = createDispatcher(false);
    deps.getDevice = vi.fn(() => ({
      limits: {
        maxBufferSize: 100_000 * 48,
        maxTextureDimension2D: 4096,
      },
    })) as RenderDeps['getDevice'];
    deps.exportCanvasManager.getIsExporting = vi.fn(() => true);
    const motion = createDefaultMotionLayerDefinition('shape');
    if (motion.replicator?.layout.mode !== 'grid') throw new Error('Expected grid');
    motion.replicator.enabled = true;
    motion.replicator.layout.count = { columns: 2, rows: 1 };
    motion.replicator.layout.spacing.x = 10_000;
    const layer = {
      id: 'oversized-motion',
      visible: true,
      opacity: 1,
      source: { type: 'motion', motion },
    } as unknown as Layer;
    collect.mockReturnValueOnce([{
      layer,
      textureView: null,
      sourceWidth: 100,
      sourceHeight: 100,
    }]);

    expect(() => dispatcher.render([layer], {
      compositionId: 'composition-export',
      timelineTimeSeconds: 4.5,
    })).toThrow(/MOTION_REPLICATOR_TEXTURE_DIMENSION_EXCEEDED/);
  });

  it('hides preview Motion layers without invoking the renderer when admission fails', () => {
    const { dispatcher, deps, collect } = createDispatcher(false);
    deps.getDevice = vi.fn(() => ({
      limits: {
        maxBufferSize: 100_000 * 48,
        maxTextureDimension2D: 4096,
      },
      createCommandEncoder: vi.fn(() => ({ finish: vi.fn() })),
    })) as RenderDeps['getDevice'];
    const motion = createDefaultMotionLayerDefinition('shape');
    if (motion.replicator?.layout.mode !== 'grid') throw new Error('Expected grid');
    motion.replicator.enabled = true;
    motion.replicator.layout.count = { columns: 2, rows: 1 };
    motion.replicator.layout.spacing.x = 10_000;
    const layer = {
      id: 'oversized-preview-motion',
      visible: true,
      opacity: 1,
      source: { type: 'motion', motion },
    } as unknown as Layer;
    collect.mockReturnValueOnce([{
      layer,
      textureView: null,
      sourceWidth: 100,
      sourceHeight: 100,
    }]);
    const renderLayer = vi.fn();
    deps.motionRenderer = { renderLayer } as unknown as RenderDeps['motionRenderer'];
    Object.assign(deps.renderTargetManager, {
      getEffectTempTexture: vi.fn(() => null),
      getEffectTempView: vi.fn(() => null),
      getEffectTempTexture2: vi.fn(() => null),
      getEffectTempView2: vi.fn(() => null),
    });
    const compositeStop = new Error('preview-composite-stop');
    const composite = vi.fn(() => { throw compositeStop; });
    deps.compositor = { composite } as unknown as RenderDeps['compositor'];

    expect(() => dispatcher.render([layer], {
      compositionId: 'composition-preview',
      timelineTimeSeconds: 4.5,
    })).toThrow(compositeStop);
    expect(renderLayer).not.toHaveBeenCalled();
    expect(composite.mock.calls[0]?.[0]).toEqual([]);
  });

  it('uses the supplied frame time for main compositor motion evaluation', () => {
    const { dispatcher, deps, collect } = createDispatcher(false);
    const layer = {
      id: 'solid-layer',
      name: 'Solid Layer',
      visible: true,
      opacity: 1,
      blendMode: 'normal',
      effects: [],
      position: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1 },
      rotation: 0,
      source: { type: 'solid', color: '#ffffff' },
    } as unknown as Layer;
    collect.mockReturnValueOnce([{
      layer,
      textureView: {} as GPUTextureView,
      sourceWidth: 16,
      sourceHeight: 16,
    }]);
    deps.getDevice = vi.fn(() => ({
      createCommandEncoder: vi.fn(() => ({ finish: vi.fn() })),
    })) as RenderDeps['getDevice'];
    Object.assign(deps.renderTargetManager, {
      getEffectTempTexture: vi.fn(() => null),
      getEffectTempView: vi.fn(() => null),
      getEffectTempTexture2: vi.fn(() => null),
      getEffectTempView2: vi.fn(() => null),
    });
    const compositeStop = new Error('composite-stop');
    const composite = vi.fn(() => {
      throw compositeStop;
    });
    deps.compositor = { composite } as unknown as RenderDeps['compositor'];
    useTimelineStore.setState({ playheadPosition: 99 });

    expect(() => dispatcher.render([layer], {
      compositionId: 'composition-frame-context',
      timelineTimeSeconds: 4.25,
    })).toThrow(compositeStop);

    expect(composite).toHaveBeenCalledWith(
      expect.any(Array),
      expect.anything(),
      expect.objectContaining({ motionTime: 4.25 }),
    );
  });

  it('holds the last frame during large drag teleports instead of flashing black', () => {
    const { dispatcher, deps, renderEmptyFrame, recordMainPreviewFrame } = createDispatcher(false);

    useTimelineStore.setState({ isDraggingPlayhead: true });
    dispatcher.lastRenderHadContent = true;
    dispatcher.lastPreviewDisplayedTimeMs = 19_160;

    dispatcher.render([{
      id: 'layer-1',
      sourceClipId: 'clip-1',
      visible: true,
      opacity: 1,
      source: {
        type: 'video',
        mediaTime: 4.8,
      },
    } as unknown as Layer]);

    expect(renderEmptyFrame).not.toHaveBeenCalled();
    expect(recordMainPreviewFrame).toHaveBeenCalledWith('empty-hold', undefined, {
      clipId: 'clip-1',
      targetTimeMs: 4800,
      displayedTimeMs: 19_160,
    });
    expect(deps.performanceStats.setLayerCount).toHaveBeenCalledWith(0);
    expect(dispatcher.lastRenderHadContent).toBe(true);
  });

  it('uses the export render-time override for active splat effectors', () => {
    const { dispatcher } = createDispatcher(false);

    useTimelineStore.setState({
      playheadPosition: 0,
      tracks: [{
        id: 'track-1',
        type: 'video',
        visible: true,
      }],
      clips: [{
        id: 'effector-1',
        trackId: 'track-1',
        startTime: 5,
        duration: 2,
        transform: {
          position: { x: 0.25, y: -0.5, z: 3 },
          scale: { x: 0.4, y: 0.6, z: 0.8 },
          rotation: { x: 10, y: 20, z: 30 },
          opacity: 1,
          blendMode: 'normal',
        },
        source: {
          type: 'splat-effector',
          splatEffectorSettings: {
            mode: 'swirl',
            strength: 55,
            falloff: 1.2,
            speed: 2,
            seed: 7,
          },
        },
      }],
    });

    expect(dispatcher.sharedScene3DProcessor.options.collectActiveSplatEffectors(1920, 1080)).toHaveLength(0);

    dispatcher.setRenderTimeOverride(5.5);
    const effectors = dispatcher.sharedScene3DProcessor.options.collectActiveSplatEffectors(1920, 1080);

    expect(effectors).toHaveLength(1);
    expect(effectors[0]).toMatchObject({
      clipId: 'effector-1',
      mode: 'swirl',
      strength: 55,
      falloff: 1.2,
      speed: 2,
      seed: 7,
      time: 0.5,
      position: {
        x: 0.4444444444444444,
        y: 0.5,
        z: 3,
      },
      rotation: {
        x: 10,
        y: 20,
        z: 30,
      },
      scale: {
        x: 0.4,
        y: 0.6,
        z: 0.8,
      },
      radius: 0.8,
    });
  });

  it('routes native gaussian splats through the shared scene renderer with a viewport-local camera and effectors during playback', () => {
    const { dispatcher, deps } = createDispatcher(true);
    deps.sceneRenderer = {
      isInitialized: true,
      hasProjectedStrandEffects: vi.fn(() => false),
      renderScene: vi.fn(() => ({ label: 'shared-scene-view' })),
    };

    useTimelineStore.setState({
      playheadPosition: 0.25,
      tracks: [{
        id: 'track-1',
        type: 'video',
        visible: true,
      }],
      clips: [{
        id: 'effector-1',
        trackId: 'track-1',
        startTime: 0,
        duration: 1,
        transform: {
          position: { x: 0.1, y: -0.2, z: 1.5 },
          scale: { x: 0.5, y: 0.4, z: 0.75 },
          rotation: { x: 10, y: 20, z: 30 },
          opacity: 1,
          blendMode: 'normal',
        },
        source: {
          type: 'splat-effector',
          splatEffectorSettings: {
            mode: 'swirl',
            strength: 45,
            falloff: 1.5,
            speed: 1.25,
            seed: 9,
          },
        },
      }],
    });

    const layerData = [
      {
        layer: {
          id: 'native-splat-layer',
          sourceClipId: 'native-splat-clip',
          name: 'Native Splat',
          visible: true,
          opacity: 1,
          blendMode: 'normal',
          is3D: true,
          position: { x: 0.25, y: -0.5, z: 3 },
          scale: { x: 2, y: 1.5, z: 0.75 },
          rotation: { x: 0.1, y: -0.2, z: 0.3 },
          source: {
            type: 'gaussian-splat',
            gaussianSplatUrl: 'blob:native-splat',
            gaussianSplatFileName: 'native.ply',
            gaussianSplatSettings: {
              render: {
                useNativeRenderer: true,
                backgroundColor: 'transparent',
                maxSplats: 0,
                sortFrequency: 1,
              },
            },
            mediaTime: 1.25,
          },
        },
        isVideo: false,
        externalTexture: null,
        textureView: null,
        sourceWidth: 1920,
        sourceHeight: 1080,
      },
    ] as unknown as LayerRenderData[];

    dispatcher.sharedScene3DProcessor.process3DLayers(layerData, {} as GPUDevice, 477, 696, {
      position: { x: 2, y: 3, z: 4 },
      target: { x: 0, y: 0, z: 0 },
      up: { x: 0, y: 1, z: 0 },
      fov: 60,
      near: 0.1,
      far: 1000,
      applyDefaultDistance: false,
    }, 'preview-target');

    expect(deps.sceneRenderer.renderScene).toHaveBeenCalledTimes(1);
    const [deviceArg, layers3D, camera, effectors, isRealtimePlayback] =
      deps.sceneRenderer.renderScene.mock.calls[0];
    expect(deviceArg).toEqual({});
    expect(layers3D).toHaveLength(1);
    expect(layers3D[0]).toMatchObject({
      kind: 'splat',
      layerId: 'native-splat-layer',
      clipId: 'native-splat-clip',
    });
    expect(layers3D[0].worldMatrix).toBeInstanceOf(Float32Array);
    expect(layers3D[0].worldMatrix[12]).toBeCloseTo(0.25);
    expect(layers3D[0].worldMatrix[13]).toBeCloseTo(-0.5);
    expect(layers3D[0].worldMatrix[14]).toBeCloseTo(3);
    expect(camera.cameraPosition).toEqual({ x: 2, y: 3, z: 4 });
    expect(camera.viewport).toEqual({ width: 477, height: 696 });
    expect(effectors).toHaveLength(1);
    expect(effectors[0]).toMatchObject({
      clipId: 'effector-1',
      mode: 'swirl',
      strength: 45,
    });
    expect(isRealtimePlayback).toBe(true);

    expect(layerData).toHaveLength(1);
    expect(layerData[0]?.textureView).toEqual({ label: 'shared-scene-view' });
    expect(layerData[0]?.layer.id).toBe('__scene_3d__');
    expect(layerData[0]?.layer.position).toEqual({ x: 0, y: 0, z: 0 });
    expect(layerData[0]?.layer.scale).toEqual({ x: 1, y: 1 });
    expect(layerData[0]?.layer.rotation).toEqual({ x: 0, y: 0, z: 0 });
  });

  it('uses the preview scene-handle toggle for the native scene gizmo pass', () => {
    const { dispatcher, deps } = createDispatcher(false);
    deps.sceneRenderer = {
      isInitialized: true,
      hasProjectedStrandEffects: vi.fn(() => false),
      renderScene: vi.fn(() => ({ label: 'shared-scene-view' })),
      getGizmoOverlayView: vi.fn(() => ({ label: 'scene-gizmo-view' })),
    };

    useTimelineStore.setState({
      selectedClipIds: new Set(['native-splat-clip']),
      primarySelectedClipId: 'native-splat-clip',
      clips: [{
        id: 'native-splat-clip',
        trackId: 'track-1',
        startTime: 0,
        duration: 1,
        transform: {
          position: { x: 0, y: 0, z: 0 },
          scale: { x: 1, y: 1, z: 1 },
          rotation: { x: 0, y: 0, z: 0 },
          opacity: 1,
          blendMode: 'normal',
        },
        source: { type: 'gaussian-splat' },
      }],
    });

    const createLayerData = () => [
      {
        layer: {
          id: 'native-splat-layer',
          sourceClipId: 'native-splat-clip',
          name: 'Native Splat',
          visible: true,
          opacity: 1,
          blendMode: 'normal',
          is3D: true,
          position: { x: 0, y: 0, z: 0 },
          scale: { x: 1, y: 1, z: 1 },
          rotation: { x: 0, y: 0, z: 0 },
          source: {
            type: 'gaussian-splat',
            gaussianSplatUrl: 'blob:native-splat',
            gaussianSplatFileName: 'native.ply',
            gaussianSplatSettings: {
              render: {
                useNativeRenderer: true,
              },
            },
          },
        },
        isVideo: false,
        externalTexture: null,
        textureView: null,
        sourceWidth: 1920,
        sourceHeight: 1080,
      },
    ] as unknown as LayerRenderData[];

    useEngineStore.getState().setSceneGizmoVisible(true);
    const layerDataWithGizmo = createLayerData();
    dispatcher.sharedScene3DProcessor.process3DLayers(layerDataWithGizmo, {} as GPUDevice, 1920, 1080);
    expect(deps.sceneRenderer.renderScene.mock.calls[0][5]).toMatchObject({
      clipId: 'native-splat-clip',
    });
    expect(layerDataWithGizmo).toHaveLength(2);
    expect(layerDataWithGizmo[0]?.layer.id).toBe('__scene_3d__');
    expect(layerDataWithGizmo[1]).toMatchObject({
      layer: { id: '__scene_gizmo__', effects: [] },
      textureView: { label: 'scene-gizmo-view' },
    });

    deps.sceneRenderer.renderScene.mockClear();
    useTimelineStore.setState({ isPlaying: true });
    dispatcher.sharedScene3DProcessor.process3DLayers(createLayerData(), {} as GPUDevice, 1920, 1080);
    expect(deps.sceneRenderer.renderScene.mock.calls[0][5]).toBeNull();

    deps.sceneRenderer.renderScene.mockClear();
    useEngineStore.getState().setSceneOverlayActive('edit-preview', true);
    dispatcher.sharedScene3DProcessor.process3DLayers(createLayerData(), {} as GPUDevice, 1920, 1080);
    expect(deps.sceneRenderer.renderScene.mock.calls[0][5]).toMatchObject({
      clipId: 'native-splat-clip',
    });

    useEngineStore.getState().setSceneOverlayActive('edit-preview', false);
    useTimelineStore.setState({ isPlaying: false });

    deps.sceneRenderer.renderScene.mockClear();
    dispatcher.sharedScene3DProcessor.process3DLayers(createLayerData(), {} as GPUDevice, 477, 696, {
      position: { x: 2, y: 3, z: 4 },
      target: { x: 0, y: 0, z: 0 },
      up: { x: 0, y: 1, z: 0 },
      fov: 50,
      near: 0.1,
      far: 1000,
    });
    expect(deps.sceneRenderer.renderScene.mock.calls[0][5]).toMatchObject({
      clipId: 'native-splat-clip',
    });

    deps.sceneRenderer.renderScene.mockClear();
    useEngineStore.getState().setSceneGizmoVisible(false);
    dispatcher.sharedScene3DProcessor.process3DLayers(createLayerData(), {} as GPUDevice, 1920, 1080);
    expect(deps.sceneRenderer.renderScene.mock.calls[0][5]).toBeNull();
  });

  it('hides a selected camera gizmo while that camera drives the preview view', () => {
    const { dispatcher, deps } = createDispatcher(false);
    deps.sceneRenderer = {
      isInitialized: true,
      hasProjectedStrandEffects: vi.fn(() => false),
      renderScene: vi.fn(() => ({ label: 'shared-scene-view' })),
      getGizmoOverlayView: vi.fn(() => ({ label: 'scene-gizmo-view' })),
    };

    const cameraClip = {
      id: 'camera-clip',
      trackId: 'track-camera',
      startTime: 0,
      duration: 10,
      transform: {
        position: { x: 0, y: 0, z: 5 },
        scale: { x: 1, y: 1, z: 1 },
        rotation: { x: 0, y: 0, z: 0 },
        opacity: 1,
        blendMode: 'normal',
      },
      source: {
        type: 'camera',
        cameraSettings: { fov: 60, near: 0.1, far: 1000 },
      },
    } as const;
    useTimelineStore.setState({
      selectedClipIds: new Set([cameraClip.id]),
      primarySelectedClipId: cameraClip.id,
      clips: [cameraClip],
    });
    useEngineStore.setState({
      sceneNavClipId: cameraClip.id,
      sceneGizmoVisible: true,
      previewCameraOverride: null,
    });

    const createLayerData = () => [{
      layer: {
        id: 'native-splat-layer',
        sourceClipId: 'native-splat-clip',
        name: 'Native Splat',
        visible: true,
        opacity: 1,
        blendMode: 'normal',
        is3D: true,
        position: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        rotation: { x: 0, y: 0, z: 0 },
        source: {
          type: 'gaussian-splat',
          gaussianSplatUrl: 'blob:native-splat',
          gaussianSplatFileName: 'native.ply',
        },
      },
      isVideo: false,
      externalTexture: null,
      textureView: null,
      sourceWidth: 1920,
      sourceHeight: 1080,
    }] as unknown as LayerRenderData[];

    dispatcher.sharedScene3DProcessor.process3DLayers(createLayerData(), {} as GPUDevice, 1920, 1080);
    expect(deps.sceneRenderer.renderScene.mock.calls[0][5]).toBeNull();

    deps.sceneRenderer.renderScene.mockClear();
    dispatcher.sharedScene3DProcessor.process3DLayers(createLayerData(), {} as GPUDevice, 1920, 1080, {
      position: { x: 8, y: 6, z: 10 },
      target: { x: 0, y: 0, z: 0 },
      up: { x: 0, y: 1, z: 0 },
      fov: 50,
      near: 0.1,
      far: 1000,
    });
    expect(deps.sceneRenderer.renderScene.mock.calls[0][5]).toMatchObject({
      clipId: cameraClip.id,
    });
  });

  it('draws again once the scene renderer exists, so a paused 3D scene returns after a GPU loss', async () => {
    const { dispatcher, deps } = createDispatcher(false);
    deps.sceneRenderer = null;
    const layerData = [{ layer: { id: 'cube', is3D: true, source: { type: 'model' } } }] as unknown as LayerRenderData[];

    dispatcher.sharedScene3DProcessor.process3DLayers(layerData, {} as GPUDevice, 1920, 1080);

    // The frame itself goes out without the 3D layer.
    expect(layerData).toHaveLength(0);
    await vi.waitFor(() => expect(deps.renderLoop.requestRender).toHaveBeenCalled(), { timeout: 20_000 });
    expect(deps.sceneRenderer).not.toBeNull();
  }, 30_000);

  it('routes pure native gaussian-splat scenes through the shared scene renderer', () => {
    const { dispatcher, deps } = createDispatcher(false);
    deps.sceneRenderer = {
      isInitialized: true,
      hasProjectedStrandEffects: vi.fn(() => false),
      renderScene: vi.fn(() => ({ label: 'shared-scene-view' })),
    };
    const colorCorrection = createRuntimeColorGrade();

    const layerData = [
      {
        layer: {
          id: 'native-splat-layer',
          sourceClipId: 'native-splat-clip',
          name: 'Native Splat',
          visible: true,
          opacity: 0.75,
          blendMode: 'screen',
          effects: [{ id: 'fx-1' }],
          colorCorrection,
          is3D: true,
          position: { x: 0.5, y: -0.25, z: 2 },
          scale: { x: 1, y: 1, z: 1 },
          rotation: { x: 0, y: 0, z: 0 },
          source: {
            type: 'gaussian-splat',
            gaussianSplatUrl: 'blob:native-splat',
            gaussianSplatFileName: 'native.ply',
            gaussianSplatSettings: {
              render: {
                useNativeRenderer: true,
              },
            },
          },
        },
        isVideo: false,
        externalTexture: null,
        textureView: null,
        sourceWidth: 1920,
        sourceHeight: 1080,
      },
    ] as unknown as LayerRenderData[];

    dispatcher.sharedScene3DProcessor.process3DLayers(layerData, {} as GPUDevice, 1920, 1080);

    expect(deps.sceneRenderer.renderScene).toHaveBeenCalledTimes(1);
    const [deviceArg, layers3D] = deps.sceneRenderer.renderScene.mock.calls[0];
    expect(deviceArg).toEqual({});
    expect(layers3D).toHaveLength(1);
    expect(layers3D[0]).toMatchObject({
      kind: 'splat',
      layerId: 'native-splat-layer',
      clipId: 'native-splat-clip',
    });

    expect(layerData).toHaveLength(1);
    expect(layerData[0]?.textureView).toEqual({ label: 'shared-scene-view' });
    expect(layerData[0]?.layer.id).toBe('__scene_3d__');
    expect(layerData[0]?.layer.opacity).toBeCloseTo(0.75);
    expect(layerData[0]?.layer.blendMode).toBe('screen');
    expect(layerData[0]?.layer.colorCorrection).toBe(colorCorrection);
  });

  it('composites a landscape 3D editor target without reapplying portrait composition aspect', () => {
    const { dispatcher, deps } = createDispatcher(false);
    deps.sceneRenderer = {
      isInitialized: true,
      hasProjectedStrandEffects: vi.fn(() => false),
      renderScene: vi.fn(() => ({ label: 'shared-scene-view' })),
    };
    const layerData = [{
      layer: {
        id: 'native-plane-layer',
        sourceClipId: 'native-plane-clip',
        name: 'Native Plane',
        visible: true,
        opacity: 1,
        blendMode: 'normal',
        is3D: true,
        position: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        rotation: { x: 0, y: 0, z: 0 },
        source: { type: 'image', textCanvas: document.createElement('canvas') },
      },
      isVideo: false,
      externalTexture: null,
      textureView: null,
      sourceWidth: 576,
      sourceHeight: 1024,
    }] as unknown as LayerRenderData[];

    dispatcher.sharedScene3DProcessor.process3DLayers(
      layerData,
      {} as GPUDevice,
      595,
      327,
      1080,
      1920,
      {
        position: { x: 0, y: 0, z: 3 },
        target: { x: 0, y: 0, z: 0 },
        up: { x: 0, y: 1, z: 0 },
        fov: 50,
        near: 0.1,
        far: 100,
        applyDefaultDistance: false,
      },
      '3d-preview-front',
    );

    expect(layerData[0]?.sourceWidth).toBe(595);
    expect(layerData[0]?.sourceHeight).toBe(327);
    expect(layerData[0]?.layer.scale.x * (595 / 1080)).toBeCloseTo(1);
    expect(layerData[0]?.layer.scale.y * (595 / 1080)).toBeCloseTo(1);
  });

  it('does not substitute a nearby loaded gaussian-splat sequence frame while the playhead is dragged', () => {
    const { dispatcher, deps } = createDispatcher(false);
    deps.sceneRenderer = {
      isInitialized: true,
      hasProjectedStrandEffects: vi.fn(() => false),
      renderScene: vi.fn(() => ({ label: 'shared-scene-sequence-view' })),
    };
    useTimelineStore.setState({ isDraggingPlayhead: true });
    mockGaussianSplatRenderer.hasScene.mockImplementation((sceneKey: string) =>
      sceneKey === 'frame_0004.ply',
    );
    const ensureSpy = vi.spyOn(dispatcher, 'ensureGaussianSplatSceneLoaded').mockResolvedValue(true);

    const layerData = [{
      layer: {
        id: 'splat-sequence-layer',
        sourceClipId: 'splat-sequence-clip',
        name: 'PLY Sequence',
        visible: true,
        opacity: 1,
        blendMode: 'normal',
        is3D: true,
        position: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        rotation: { x: 0, y: 0, z: 0 },
        source: {
          type: 'gaussian-splat',
          mediaTime: 5,
          gaussianSplatRuntimeKey: 'frame_0005.ply',
          gaussianSplatUrl: 'blob:frame-5',
          gaussianSplatFileName: 'frame_0005.ply',
          gaussianSplatSequence: {
            frameCount: 6,
            fps: 1,
            frames: Array.from({ length: 6 }, (_, index) => ({
              name: `frame_000${index}.ply`,
              splatUrl: `blob:frame-${index}`,
            })),
          },
          gaussianSplatSettings: {
            render: {
              useNativeRenderer: true,
            },
          },
        },
      },
      isVideo: false,
      externalTexture: null,
      textureView: null,
      sourceWidth: 1920,
      sourceHeight: 1080,
    }] as unknown as LayerRenderData[];

    dispatcher.sharedScene3DProcessor.process3DLayers(layerData, {} as GPUDevice, 1920, 1080);

    expect(ensureSpy).toHaveBeenCalledWith(expect.objectContaining({
      sceneKey: 'frame_0005.ply|preview-lod-65536',
      url: 'blob:frame-5',
      maxSplats: 65536,
      showProgress: false,
    }));
    const [, layers3D] = deps.sceneRenderer.renderScene.mock.calls[0];
    expect(layers3D[0]).toMatchObject({
      kind: 'splat',
      gaussianSplatRuntimeKey: 'frame_0005.ply|preview-lod-65536',
      gaussianSplatUrl: 'blob:frame-5',
      gaussianSplatFileName: 'frame_0005.ply',
    });
    expect(layerData[0]?.textureView).toEqual({ label: 'shared-scene-sequence-view' });
  });

  it('uses a downsampled exact-frame scene key for realtime gaussian-splat sequence playback', () => {
    const { dispatcher, deps } = createDispatcher(true);
    deps.sceneRenderer = {
      isInitialized: true,
      hasProjectedStrandEffects: vi.fn(() => false),
      renderScene: vi.fn(() => ({ label: 'shared-scene-sequence-view' })),
    };
    useTimelineStore.setState({
      isDraggingPlayhead: false,
      playbackSpeed: 1,
    });
    mockGaussianSplatRenderer.hasScene.mockImplementation((sceneKey: string) =>
      sceneKey === 'frame_0005.ply|preview-lod-65536',
    );
    const ensureSpy = vi.spyOn(dispatcher, 'ensureGaussianSplatSceneLoaded').mockResolvedValue(true);

    const layerData = [{
      layer: {
        id: 'splat-sequence-layer',
        sourceClipId: 'splat-sequence-clip',
        name: 'PLY Sequence',
        visible: true,
        opacity: 1,
        blendMode: 'normal',
        is3D: true,
        position: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        rotation: { x: 0, y: 0, z: 0 },
        source: {
          type: 'gaussian-splat',
          mediaTime: 5,
          gaussianSplatRuntimeKey: 'frame_0005.ply',
          gaussianSplatUrl: 'blob:frame-5',
          gaussianSplatFileName: 'frame_0005.ply',
          gaussianSplatSequence: {
            frameCount: 7,
            fps: 1,
            frames: Array.from({ length: 7 }, (_, index) => ({
              name: `frame_000${index}.ply`,
              splatUrl: `blob:frame-${index}`,
            })),
          },
          gaussianSplatSettings: {
            render: {
              useNativeRenderer: true,
            },
          },
        },
      },
      isVideo: false,
      externalTexture: null,
      textureView: null,
      sourceWidth: 1920,
      sourceHeight: 1080,
    }] as unknown as LayerRenderData[];

    dispatcher.sharedScene3DProcessor.process3DLayers(layerData, {} as GPUDevice, 1920, 1080);

    const [, layers3D] = deps.sceneRenderer.renderScene.mock.calls[0];
    expect(layers3D[0]).toMatchObject({
      gaussianSplatRuntimeKey: 'frame_0005.ply|preview-lod-65536',
      gaussianSplatUrl: 'blob:frame-5',
      gaussianSplatSettings: expect.objectContaining({
        render: expect.objectContaining({
          maxSplats: 65536,
        }),
      }),
    });
    expect(ensureSpy).toHaveBeenCalledWith(expect.objectContaining({
      sceneKey: 'frame_0006.ply|preview-lod-65536',
      maxSplats: 65536,
      showProgress: false,
    }));
  });

  it('loads a settled gaussian-splat sequence target in the background when a previous exact frame is held', () => {
    const { dispatcher, deps } = createDispatcher(false);
    deps.sceneRenderer = {
      isInitialized: true,
      hasProjectedStrandEffects: vi.fn(() => false),
      renderScene: vi.fn()
        .mockReturnValueOnce({ label: 'shared-scene-frame-1' })
        .mockReturnValueOnce(null),
    };
    mockGaussianSplatRenderer.hasScene.mockImplementation((sceneKey: string) =>
      sceneKey === 'frame_0000.ply|preview-lod-65536' ||
      sceneKey === 'frame_0001.ply|preview-lod-65536',
    );
    const ensureSpy = vi.spyOn(dispatcher, 'ensureGaussianSplatSceneLoaded').mockResolvedValue(true);

    const createLayerData = (frameIndex: number) => [{
      layer: {
        id: 'splat-sequence-layer',
        sourceClipId: 'splat-sequence-clip',
        name: 'PLY Sequence',
        visible: true,
        opacity: 1,
        blendMode: 'normal',
        is3D: true,
        position: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        rotation: { x: 0, y: 0, z: 0 },
        source: {
          type: 'gaussian-splat',
          mediaTime: frameIndex,
          gaussianSplatRuntimeKey: `frame_000${frameIndex}.ply`,
          gaussianSplatUrl: `blob:frame-${frameIndex}`,
          gaussianSplatFileName: `frame_000${frameIndex}.ply`,
          gaussianSplatSequence: {
            frameCount: 5,
            fps: 1,
            frames: Array.from({ length: 5 }, (_, index) => ({
              name: `frame_000${index}.ply`,
              splatUrl: `blob:frame-${index}`,
            })),
          },
          gaussianSplatSettings: {
            render: {
              useNativeRenderer: true,
            },
          },
        },
      },
      isVideo: false,
      externalTexture: null,
      textureView: null,
      sourceWidth: 1920,
      sourceHeight: 1080,
    }] as unknown as LayerRenderData[];

    const firstFrame = createLayerData(1);
    dispatcher.sharedScene3DProcessor.process3DLayers(firstFrame, {} as GPUDevice, 1920, 1080);

    const targetFrame = createLayerData(2);
    dispatcher.sharedScene3DProcessor.process3DLayers(targetFrame, {} as GPUDevice, 1920, 1080);

    const targetCall = ensureSpy.mock.calls
      .map(([request]) => request)
      .find((request) => request.sceneKey === 'frame_0002.ply|preview-lod-65536');
    expect(targetCall).toMatchObject({
      sceneKey: 'frame_0002.ply|preview-lod-65536',
      clipId: 'splat-sequence-clip',
      url: 'blob:frame-2',
      fileName: 'frame_0002.ply',
      showProgress: false,
      maxSplats: 65536,
    });
    const [, layers3D] = deps.sceneRenderer.renderScene.mock.calls[0];
    expect(layers3D[0]).toMatchObject({
      gaussianSplatRuntimeKey: 'frame_0001.ply|preview-lod-65536',
      gaussianSplatUrl: 'blob:frame-1',
    });
    expect(targetFrame[0]?.textureView).toEqual({ label: 'shared-scene-frame-1' });
  });

  it('loads a dragged gaussian-splat sequence target in the background when a previous exact frame is held', () => {
    const { dispatcher, deps } = createDispatcher(false);
    deps.sceneRenderer = {
      isInitialized: true,
      hasProjectedStrandEffects: vi.fn(() => false),
      renderScene: vi.fn()
        .mockReturnValueOnce({ label: 'shared-scene-frame-1' })
        .mockReturnValueOnce(null),
    };
    useTimelineStore.setState({ isDraggingPlayhead: true });
    mockGaussianSplatRenderer.hasScene.mockImplementation((sceneKey: string) =>
      sceneKey === 'frame_0001.ply|preview-lod-65536',
    );
    const ensureSpy = vi.spyOn(dispatcher, 'ensureGaussianSplatSceneLoaded').mockResolvedValue(true);

    const createLayerData = (frameIndex: number) => [{
      layer: {
        id: 'splat-sequence-layer',
        sourceClipId: 'splat-sequence-clip',
        name: 'PLY Sequence',
        visible: true,
        opacity: 1,
        blendMode: 'normal',
        is3D: true,
        position: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        rotation: { x: 0, y: 0, z: 0 },
        source: {
          type: 'gaussian-splat',
          mediaTime: frameIndex,
          gaussianSplatRuntimeKey: `frame_000${frameIndex}.ply`,
          gaussianSplatUrl: `blob:frame-${frameIndex}`,
          gaussianSplatFileName: `frame_000${frameIndex}.ply`,
          gaussianSplatSequence: {
            frameCount: 5,
            fps: 1,
            frames: Array.from({ length: 5 }, (_, index) => ({
              name: `frame_000${index}.ply`,
              splatUrl: `blob:frame-${index}`,
            })),
          },
          gaussianSplatSettings: {
            render: {
              useNativeRenderer: true,
            },
          },
        },
      },
      isVideo: false,
      externalTexture: null,
      textureView: null,
      sourceWidth: 1920,
      sourceHeight: 1080,
    }] as unknown as LayerRenderData[];

    const firstFrame = createLayerData(1);
    dispatcher.sharedScene3DProcessor.process3DLayers(firstFrame, {} as GPUDevice, 1920, 1080);

    const draggedFrame = createLayerData(2);
    dispatcher.sharedScene3DProcessor.process3DLayers(draggedFrame, {} as GPUDevice, 1920, 1080);

    expect(ensureSpy).toHaveBeenCalledWith(expect.objectContaining({
      sceneKey: 'frame_0002.ply|preview-lod-65536',
      clipId: 'splat-sequence-clip',
      url: 'blob:frame-2',
      fileName: 'frame_0002.ply',
      showProgress: false,
      maxSplats: 65536,
    }));
    expect(draggedFrame[0]?.textureView).toEqual({ label: 'shared-scene-frame-1' });
  });

  it('holds the previous shared splat sequence texture when the next playback frame is not renderable yet', () => {
    const { dispatcher, deps } = createDispatcher(true);
    deps.sceneRenderer = {
      isInitialized: true,
      hasProjectedStrandEffects: vi.fn(() => false),
      renderScene: vi.fn()
        .mockReturnValueOnce({ label: 'shared-scene-frame-0' })
        .mockReturnValueOnce(null),
    };
    mockGaussianSplatRenderer.hasScene.mockReturnValue(true);

    const createLayerData = (frameIndex: number) => [{
      layer: {
        id: 'splat-sequence-layer',
        sourceClipId: 'splat-sequence-clip',
        name: 'PLY Sequence',
        visible: true,
        opacity: 1,
        blendMode: 'normal',
        is3D: true,
        position: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        rotation: { x: 0, y: 0, z: 0 },
        source: {
          type: 'gaussian-splat',
          mediaTime: frameIndex,
          gaussianSplatRuntimeKey: `frame_000${frameIndex}.ply`,
          gaussianSplatUrl: `blob:frame-${frameIndex}`,
          gaussianSplatFileName: `frame_000${frameIndex}.ply`,
          gaussianSplatSequence: {
            frameCount: 2,
            fps: 1,
            frames: Array.from({ length: 2 }, (_, index) => ({
              name: `frame_000${index}.ply`,
              splatUrl: `blob:frame-${index}`,
            })),
          },
          gaussianSplatSettings: {
            render: {
              useNativeRenderer: true,
            },
          },
        },
      },
      isVideo: false,
      externalTexture: null,
      textureView: null,
      sourceWidth: 1920,
      sourceHeight: 1080,
    }] as unknown as LayerRenderData[];

    const firstFrame = createLayerData(0);
    dispatcher.sharedScene3DProcessor.process3DLayers(firstFrame, {} as GPUDevice, 1920, 1080);
    expect(firstFrame[0]?.textureView).toEqual({ label: 'shared-scene-frame-0' });

    const missingFrame = createLayerData(1);
    dispatcher.sharedScene3DProcessor.process3DLayers(missingFrame, {} as GPUDevice, 1920, 1080);

    expect(deps.sceneRenderer.renderScene).toHaveBeenCalledTimes(2);
    expect(missingFrame).toHaveLength(1);
    expect(missingFrame[0]?.layer.id).toBe('__scene_3d__');
    expect(missingFrame[0]?.textureView).toEqual({ label: 'shared-scene-frame-0' });
  });

  it('renders the requested sequence frame during forward playback instead of jumping to a loaded neighbor', () => {
    const { dispatcher, deps } = createDispatcher(true);
    deps.sceneRenderer = {
      isInitialized: true,
      hasProjectedStrandEffects: vi.fn(() => false),
      renderScene: vi.fn(() => ({ label: 'shared-scene-sequence-view' })),
    };
    useTimelineStore.setState({
      isDraggingPlayhead: false,
      playbackSpeed: 1,
    });
    mockGaussianSplatRenderer.hasScene.mockImplementation((sceneKey: string) =>
      sceneKey === 'frame_0002.ply' || sceneKey === 'frame_0006.ply',
    );
    vi.spyOn(dispatcher, 'ensureGaussianSplatSceneLoaded').mockResolvedValue(true);

    const layerData = [{
      layer: {
        id: 'splat-sequence-layer',
        sourceClipId: 'splat-sequence-clip',
        name: 'PLY Sequence',
        visible: true,
        opacity: 1,
        blendMode: 'normal',
        is3D: true,
        position: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        rotation: { x: 0, y: 0, z: 0 },
        source: {
          type: 'gaussian-splat',
          mediaTime: 5,
          gaussianSplatRuntimeKey: 'frame_0005.ply',
          gaussianSplatUrl: 'blob:frame-5',
          gaussianSplatFileName: 'frame_0005.ply',
          gaussianSplatSequence: {
            frameCount: 7,
            fps: 1,
            frames: Array.from({ length: 7 }, (_, index) => ({
              name: `frame_000${index}.ply`,
              splatUrl: `blob:frame-${index}`,
            })),
          },
          gaussianSplatSettings: {
            render: {
              useNativeRenderer: true,
            },
          },
        },
      },
      isVideo: false,
      externalTexture: null,
      textureView: null,
      sourceWidth: 1920,
      sourceHeight: 1080,
    }] as unknown as LayerRenderData[];

    dispatcher.sharedScene3DProcessor.process3DLayers(layerData, {} as GPUDevice, 1920, 1080);

    const [, layers3D] = deps.sceneRenderer.renderScene.mock.calls[0];
    expect(layers3D[0]).toMatchObject({
      gaussianSplatRuntimeKey: 'frame_0005.ply|preview-lod-65536',
      gaussianSplatUrl: 'blob:frame-5',
    });
  });

  it('routes plane plus primitive plus native gaussian-splat scenes through the shared scene renderer once native assets are ready', () => {
    const { dispatcher, deps } = createDispatcher(false);
    deps.sceneRenderer = {
      isInitialized: true,
      hasProjectedStrandEffects: vi.fn(() => false),
      renderScene: vi.fn(() => ({ label: 'shared-scene-mixed-view' })),
    };

    const layerData = [
      {
        layer: {
          id: 'video-plane',
          sourceClipId: 'video-plane-clip',
          name: 'Video Plane',
          visible: true,
          opacity: 1,
          blendMode: 'normal',
          is3D: true,
          position: { x: 0, y: 0, z: 0 },
          scale: { x: 1, y: 1, z: 1 },
          rotation: { x: 0, y: 0, z: 0 },
          source: {
            type: 'video',
            videoElement: {
              readyState: 4,
              videoWidth: 1920,
              videoHeight: 1080,
            },
          },
        },
        isVideo: true,
        externalTexture: null,
        textureView: { label: 'plane-layer-view' },
        sourceWidth: 1920,
        sourceHeight: 1080,
      },
      {
        layer: {
          id: 'cube-mesh',
          sourceClipId: 'cube-mesh-clip',
          name: 'Cube Mesh',
          visible: true,
          opacity: 1,
          blendMode: 'normal',
          is3D: true,
          position: { x: -0.5, y: 0.25, z: 0.75 },
          scale: { x: 1, y: 1, z: 1 },
          rotation: { x: 0, y: 0, z: 0 },
          source: {
            type: 'model',
            meshType: 'cube',
          },
        },
        isVideo: false,
        externalTexture: null,
        textureView: null,
        sourceWidth: 100,
        sourceHeight: 100,
      },
      {
        layer: {
          id: 'native-splat-layer',
          sourceClipId: 'native-splat-clip',
          name: 'Native Splat',
          visible: true,
          opacity: 0.8,
          blendMode: 'screen',
          effects: [{ id: 'fx-1' }],
          is3D: true,
          position: { x: 0.25, y: 0, z: 2 },
          scale: { x: 1, y: 1, z: 1 },
          rotation: { x: 0, y: 0, z: 0 },
          source: {
            type: 'gaussian-splat',
            gaussianSplatUrl: 'blob:native-splat',
            gaussianSplatFileName: 'native.ply',
            gaussianSplatSettings: {
              render: {
                useNativeRenderer: true,
              },
            },
          },
        },
        isVideo: false,
        externalTexture: null,
        textureView: null,
        sourceWidth: 1920,
        sourceHeight: 1080,
      },
    ] as unknown as LayerRenderData[];

    dispatcher.sharedScene3DProcessor.process3DLayers(layerData, {} as GPUDevice, 1920, 1080);

    expect(deps.sceneRenderer.renderScene).toHaveBeenCalledTimes(1);
    const [, layers3D] = deps.sceneRenderer.renderScene.mock.calls[0];
    expect(layers3D).toHaveLength(3);
    expect(layers3D.map((layer: { kind: string }) => layer.kind)).toEqual(['plane', 'primitive', 'splat']);

    expect(layerData).toHaveLength(1);
    expect(layerData[0]?.textureView).toEqual({ label: 'shared-scene-mixed-view' });
    expect(layerData[0]?.layer.id).toBe('__scene_3d__');
    expect(layerData[0]?.layer.opacity).toBe(1);
    expect(layerData[0]?.layer.blendMode).toBe('normal');
  });

  it('uses a renderable default camera for 3D video planes', () => {
    const { dispatcher, deps } = createDispatcher(false);
    deps.sceneRenderer = {
      isInitialized: true,
      hasProjectedStrandEffects: vi.fn(() => false),
      renderScene: vi.fn(() => ({ label: 'shared-scene-video-view' })),
    };

    const layerData = [
      {
        layer: {
          id: 'video-plane',
          sourceClipId: 'video-plane-clip',
          name: 'Video Plane',
          visible: true,
          opacity: 1,
          blendMode: 'normal',
          effects: [
            {
              id: 'analog-fx',
              name: 'Analog Signal Lab',
              type: 'analog-signal-lab',
              enabled: true,
              params: {},
            },
            {
              id: 'grain-fx',
              name: 'Grain',
              type: 'grain',
              enabled: true,
              params: {},
            },
          ],
          is3D: true,
          position: { x: 0, y: 0, z: 0 },
          scale: { x: 1, y: 1, z: 1 },
          rotation: { x: 0, y: 0, z: 0 },
          source: {
            type: 'video',
            videoElement: {
              readyState: 4,
              videoWidth: 1920,
              videoHeight: 1080,
            },
          },
        },
        isVideo: true,
        externalTexture: null,
        textureView: { label: 'plane-layer-view' },
        sourceWidth: 1920,
        sourceHeight: 1080,
      },
    ] as unknown as LayerRenderData[];

    dispatcher.sharedScene3DProcessor.process3DLayers(layerData, {} as GPUDevice, 1920, 1080);

    expect(deps.sceneRenderer.renderScene).toHaveBeenCalledTimes(1);
    const [, layers3D, camera] = deps.sceneRenderer.renderScene.mock.calls[0];
    const defaultDistance = getSharedSceneDefaultCameraDistance(50);
    expect(layers3D).toHaveLength(1);
    expect(layers3D[0]).toMatchObject({
      kind: 'plane',
      layerId: 'video-plane',
      clipId: 'video-plane-clip',
      layerSpaceEffects: [{ id: 'analog-fx', type: 'analog-signal-lab' }],
    });
    expect(camera.cameraPosition).toEqual({ x: 0, y: 0, z: defaultDistance });
    expect(camera.cameraTarget).toEqual({ x: 0, y: 0, z: 0 });
    expect(camera.viewMatrix[14]).toBeCloseTo(-defaultDistance);
    expect(layerData[0]?.textureView).toEqual({ label: 'shared-scene-video-view' });
    expect(layerData[0]?.layer.effects.map((effect) => effect.type)).toEqual(['grain']);
  });

  it('routes 3D text plus native gaussian-splat scenes through the shared scene renderer once native assets are ready', () => {
    const { dispatcher, deps } = createDispatcher(false);
    deps.sceneRenderer = {
      isInitialized: true,
      hasProjectedStrandEffects: vi.fn(() => false),
      renderScene: vi.fn(() => ({ label: 'shared-scene-text-view' })),
    };

    const layerData = [
      {
        layer: {
          id: 'headline-text',
          sourceClipId: 'headline-text-clip',
          name: 'Headline Text',
          visible: true,
          opacity: 1,
          blendMode: 'normal',
          is3D: true,
          position: { x: 0, y: 0, z: 0 },
          scale: { x: 1, y: 1, z: 1 },
          rotation: { x: 0, y: 0, z: 0 },
          source: {
            type: 'model',
            meshType: 'text3d',
            text3DProperties: {
              text: 'Native',
              fontFamily: 'helvetiker',
              fontWeight: 'bold',
              size: 0.42,
              depth: 0.14,
              color: '#ffffff',
              letterSpacing: 0.02,
              lineHeight: 1.15,
              textAlign: 'center',
              curveSegments: 8,
              bevelEnabled: true,
              bevelThickness: 0.02,
              bevelSize: 0.01,
              bevelSegments: 2,
            },
          },
        },
        isVideo: false,
        externalTexture: null,
        textureView: null,
        sourceWidth: 100,
        sourceHeight: 100,
      },
      {
        layer: {
          id: 'native-splat-layer',
          sourceClipId: 'native-splat-clip',
          name: 'Native Splat',
          visible: true,
          opacity: 0.8,
          blendMode: 'screen',
          effects: [{ id: 'fx-1' }],
          is3D: true,
          position: { x: 0.25, y: 0, z: 2 },
          scale: { x: 1, y: 1, z: 1 },
          rotation: { x: 0, y: 0, z: 0 },
          source: {
            type: 'gaussian-splat',
            gaussianSplatUrl: 'blob:native-splat',
            gaussianSplatFileName: 'native.ply',
            gaussianSplatSettings: {
              render: {
                useNativeRenderer: true,
              },
            },
          },
        },
        isVideo: false,
        externalTexture: null,
        textureView: null,
        sourceWidth: 1920,
        sourceHeight: 1080,
      },
    ] as unknown as LayerRenderData[];

    dispatcher.sharedScene3DProcessor.process3DLayers(layerData, {} as GPUDevice, 1920, 1080);

    expect(deps.sceneRenderer.renderScene).toHaveBeenCalledTimes(1);
    const [, layers3D] = deps.sceneRenderer.renderScene.mock.calls[0];
    expect(layers3D).toHaveLength(2);
    expect(layers3D.map((layer: { kind: string }) => layer.kind)).toEqual(['text3d', 'splat']);

    expect(layerData).toHaveLength(1);
    expect(layerData[0]?.textureView).toEqual({ label: 'shared-scene-text-view' });
    expect(layerData[0]?.layer.id).toBe('__scene_3d__');
  });

  it('routes imported models plus native gaussian-splat scenes through the shared scene renderer', () => {
    const { dispatcher, deps } = createDispatcher(false);
    deps.sceneRenderer = {
      isInitialized: true,
      hasProjectedStrandEffects: vi.fn(() => false),
      renderScene: vi.fn(() => ({ label: 'shared-scene-model-view' })),
    };

    const layerData = [
      {
        layer: {
          id: 'hero-model',
          sourceClipId: 'hero-model-clip',
          name: 'Hero Model',
          visible: true,
          opacity: 1,
          blendMode: 'normal',
          is3D: true,
          position: { x: -0.2, y: 0.1, z: 0.5 },
          scale: { x: 1, y: 1, z: 1 },
          rotation: { x: 0, y: 0, z: 0 },
          source: {
            type: 'model',
            modelUrl: 'blob:hero-model',
            file: new File(['model'], 'hero.glb'),
          },
        },
        isVideo: false,
        externalTexture: null,
        textureView: null,
        sourceWidth: 100,
        sourceHeight: 100,
      },
      {
        layer: {
          id: 'native-splat-layer',
          sourceClipId: 'native-splat-clip',
          name: 'Native Splat',
          visible: true,
          opacity: 0.8,
          blendMode: 'screen',
          effects: [{ id: 'fx-1' }],
          is3D: true,
          position: { x: 0.25, y: 0, z: 2 },
          scale: { x: 1, y: 1, z: 1 },
          rotation: { x: 0, y: 0, z: 0 },
          source: {
            type: 'gaussian-splat',
            gaussianSplatUrl: 'blob:native-splat',
            gaussianSplatFileName: 'native.ply',
            gaussianSplatSettings: {
              render: {
                useNativeRenderer: true,
              },
            },
          },
        },
        isVideo: false,
        externalTexture: null,
        textureView: null,
        sourceWidth: 1920,
        sourceHeight: 1080,
      },
    ] as unknown as LayerRenderData[];

    dispatcher.sharedScene3DProcessor.process3DLayers(layerData, {} as GPUDevice, 1920, 1080);

    expect(deps.sceneRenderer.renderScene).toHaveBeenCalledTimes(1);
    const [, layers3D] = deps.sceneRenderer.renderScene.mock.calls[0];
    expect(layers3D).toHaveLength(2);
    expect(layers3D.map((layer: { kind: string }) => layer.kind)).toEqual(['model', 'splat']);
    expect(layers3D[0]).toMatchObject({
      kind: 'model',
      modelUrl: 'blob:hero-model',
      modelFileName: 'hero.glb',
    });

    expect(layerData).toHaveLength(1);
    expect(layerData[0]?.textureView).toEqual({ label: 'shared-scene-model-view' });
    expect(layerData[0]?.layer.id).toBe('__scene_3d__');
  });

  it('waits for nested 3D and splat assets before precise export rendering', async () => {
    const { dispatcher, deps } = createDispatcher(false);

    vi.spyOn(dispatcher, 'ensureSceneRendererInitialized').mockResolvedValue(true);
    vi.spyOn(dispatcher, 'preloadSceneModelAsset').mockResolvedValue(true);
    vi.spyOn(dispatcher, 'ensureGaussianSplatSceneLoaded').mockResolvedValue(true);

    await dispatcher.ensureExportLayersReady([
      {
        id: 'native-splat',
        name: 'Native Splat',
        sourceClipId: 'native-splat',
        visible: true,
        opacity: 1,
        is3D: true,
        source: {
          type: 'gaussian-splat',
          gaussianSplatUrl: 'blob:native-splat',
          gaussianSplatFileName: 'native.splat',
          gaussianSplatSettings: {
            render: {
              useNativeRenderer: true,
            },
          },
        },
      },
      {
        id: 'nested-comp',
        name: 'Nested Comp',
        visible: true,
        opacity: 1,
        source: {
          type: 'image',
          nestedComposition: {
            compositionId: 'comp-1',
            width: 1920,
            height: 1080,
            layers: [
              {
                id: 'nested-model',
                name: 'Hero Model',
                visible: true,
                opacity: 1,
                is3D: true,
                source: {
                  type: 'model',
                  modelUrl: 'blob:model-1',
                },
              },
              {
                id: 'nested-splat',
                name: 'Nested Splat',
                visible: true,
                opacity: 1,
                is3D: true,
                source: {
                  type: 'gaussian-splat',
                  gaussianSplatUrl: 'blob:media-splat',
                  gaussianSplatFileName: 'media-backed.splat',
                  gaussianSplatFileHash: 'media-hash-1',
                  gaussianSplatSettings: {
                    render: {
                      useNativeRenderer: false,
                      maxSplats: 0,
                    },
                  },
                },
              },
            ],
          },
        },
      },
    ] as unknown as Layer[]);

    expect(dispatcher.ensureSceneRendererInitialized).toHaveBeenCalledWith(1920, 1080);
    expect(dispatcher.preloadSceneModelAsset).toHaveBeenCalledWith('blob:model-1', 'Hero Model');
    expect(dispatcher.ensureGaussianSplatSceneLoaded).toHaveBeenCalledWith(
      expect.objectContaining({
        sceneKey: 'native-splat',
        clipId: 'native-splat',
        url: 'blob:native-splat',
        fileName: 'native.splat',
        showProgress: false,
      }),
    );
    expect(dispatcher.ensureGaussianSplatSceneLoaded).toHaveBeenCalledWith(
      expect.objectContaining({
        sceneKey: 'nested-splat',
        clipId: 'nested-splat',
        fileName: 'media-backed.splat',
        url: 'blob:media-splat',
        showProgress: false,
      }),
    );
    expect(deps.renderTargetManager.getResolution).toHaveBeenCalled();
  });

  it('waits for native sequence scene loading for sequence layers during precise export', async () => {
    const { dispatcher } = createDispatcher(false);

    vi.spyOn(dispatcher, 'ensureSceneRendererInitialized').mockResolvedValue(true);
    vi.spyOn(dispatcher, 'ensureGaussianSplatSceneLoaded').mockResolvedValue(true);

    await dispatcher.ensureExportLayersReady([
      {
        id: 'three-sequence',
        name: 'Three Sequence',
        visible: true,
        opacity: 1,
        is3D: true,
        source: {
          type: 'gaussian-splat',
          gaussianSplatUrl: 'blob:sequence-frame-1',
          gaussianSplatFileName: 'frame_0001.ply',
          gaussianSplatSequence: {
            frameCount: 2,
            fps: 24,
            sharedBounds: {
              min: [-1, -1, -1],
              max: [1, 1, 1],
            },
            frames: [],
          },
          gaussianSplatSettings: {
            render: {
              useNativeRenderer: false,
              maxSplats: 0,
            },
          },
        },
      },
    ] as unknown as Layer[]);

    expect(dispatcher.ensureGaussianSplatSceneLoaded).toHaveBeenCalledWith(
      expect.objectContaining({
        sceneKey: 'three-sequence',
        clipId: 'three-sequence',
        fileName: 'frame_0001.ply',
        url: 'blob:sequence-frame-1',
        showProgress: false,
      }),
    );
  });

  it('waits for native sequence scenes by runtime key during precise export', async () => {
    const { dispatcher } = createDispatcher(false);

    vi.spyOn(dispatcher, 'ensureSceneRendererInitialized').mockResolvedValue(true);
    vi.spyOn(dispatcher, 'ensureGaussianSplatSceneLoaded').mockResolvedValue(true);

    await dispatcher.ensureExportLayersReady([
      {
        id: 'native-sequence',
        name: 'Native Sequence',
        sourceClipId: 'native-sequence',
        visible: true,
        opacity: 1,
        is3D: true,
        source: {
          type: 'gaussian-splat',
          gaussianSplatUrl: 'blob:sequence-frame-2',
          gaussianSplatFileName: 'frame_0002.ply',
          gaussianSplatRuntimeKey: 'sequence/frame-0002',
          gaussianSplatSequence: {
            frameCount: 2,
            fps: 24,
            frames: [],
          },
          gaussianSplatSettings: {
            render: {
              useNativeRenderer: true,
              maxSplats: 0,
            },
          },
        },
      },
    ] as unknown as Layer[]);

    expect(dispatcher.ensureSceneRendererInitialized).toHaveBeenCalledWith(1920, 1080);
    expect(dispatcher.ensureGaussianSplatSceneLoaded).toHaveBeenCalledWith(
      expect.objectContaining({
        sceneKey: 'sequence/frame-0002',
        clipId: 'native-sequence',
        url: 'blob:sequence-frame-2',
        fileName: 'frame_0002.ply',
        showProgress: false,
      }),
    );
  });

  it('does not collapse sequence export readiness to mediaFileId across different frame runtimes', async () => {
    const { dispatcher } = createDispatcher(false);

    vi.spyOn(dispatcher, 'ensureSceneRendererInitialized').mockResolvedValue(true);
    vi.spyOn(dispatcher, 'ensureGaussianSplatSceneLoaded').mockResolvedValue(true);

    const makeLayer = (runtimeKey: string, url: string) => ({
      id: `three-sequence-${runtimeKey}`,
      name: 'Three Sequence',
      visible: true,
      opacity: 1,
      is3D: true,
      source: {
        type: 'gaussian-splat',
        mediaFileId: 'media-sequence-1',
        gaussianSplatUrl: url,
        gaussianSplatFileName: 'frame_0001.ply',
        gaussianSplatRuntimeKey: runtimeKey,
        gaussianSplatSequence: {
          frameCount: 2,
          fps: 24,
          frames: [],
        },
        gaussianSplatSettings: {
          render: {
            useNativeRenderer: false,
            maxSplats: 0,
          },
        },
      },
    });

    await dispatcher.ensureExportLayersReady([makeLayer('sequence/frame-0001', 'blob:sequence-frame-1')] as unknown as Layer[]);
    await dispatcher.ensureExportLayersReady([makeLayer('sequence/frame-0002', 'blob:sequence-frame-2')] as unknown as Layer[]);

    expect(dispatcher.ensureGaussianSplatSceneLoaded).toHaveBeenCalledTimes(2);
    expect(dispatcher.ensureGaussianSplatSceneLoaded).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        sceneKey: 'sequence/frame-0001',
        clipId: 'three-sequence-sequence/frame-0001',
        url: 'blob:sequence-frame-1',
      }),
    );
    expect(dispatcher.ensureGaussianSplatSceneLoaded).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        sceneKey: 'sequence/frame-0002',
        clipId: 'three-sequence-sequence/frame-0002',
        url: 'blob:sequence-frame-2',
      }),
    );
  });

  it('fails precise export when a required asset does not become ready', async () => {
    const { dispatcher } = createDispatcher(false);

    vi.spyOn(dispatcher, 'ensureSceneRendererInitialized').mockResolvedValue(true);
    vi.spyOn(dispatcher, 'preloadSceneModelAsset').mockResolvedValue(false);

    await expect(dispatcher.ensureExportLayersReady([
      {
        id: 'model-layer',
        name: 'Broken Model',
        visible: true,
        opacity: 1,
        is3D: true,
        source: {
          type: 'model',
          modelUrl: 'blob:broken-model',
        },
      },
    ] as unknown as Layer[])).rejects.toThrow('Precise export asset wait failed: 3D model "Broken Model" was not ready in time');
  });

  it('reuses export readiness cache for repeated frames with the same assets', async () => {
    const { dispatcher } = createDispatcher(false);

    vi.spyOn(dispatcher, 'ensureSceneRendererInitialized').mockResolvedValue(true);
    vi.spyOn(dispatcher, 'preloadSceneModelAsset').mockResolvedValue(true);
    vi.spyOn(dispatcher, 'ensureGaussianSplatSceneLoaded').mockResolvedValue(true);

    const layers = [
      {
        id: 'native-splat',
        name: 'Native Splat',
        sourceClipId: 'native-splat',
        visible: true,
        opacity: 1,
        is3D: true,
        source: {
          type: 'gaussian-splat',
          gaussianSplatUrl: 'blob:native-splat',
          gaussianSplatFileName: 'native.splat',
          gaussianSplatSettings: {
            render: {
              useNativeRenderer: true,
            },
          },
        },
      },
      {
        id: 'model-layer',
        name: 'Hero Model',
        visible: true,
        opacity: 1,
        is3D: true,
        source: {
          type: 'model',
          modelUrl: 'blob:model-1',
        },
      },
      {
        id: 'three-splat',
        name: 'Three Splat',
        visible: true,
        opacity: 1,
        is3D: true,
        source: {
          type: 'gaussian-splat',
          gaussianSplatUrl: 'blob:three-splat',
          gaussianSplatFileHash: 'three-hash',
          gaussianSplatFileName: 'three.splat',
          gaussianSplatSettings: {
            render: {
              useNativeRenderer: false,
              maxSplats: 0,
            },
          },
        },
      },
    ] as unknown as LayerRenderData[];

    await dispatcher.ensureExportLayersReady(layers);
    await dispatcher.ensureExportLayersReady(layers);

    expect(dispatcher.ensureSceneRendererInitialized).toHaveBeenCalledTimes(1);
    expect(dispatcher.preloadSceneModelAsset).toHaveBeenCalledTimes(1);
    expect(dispatcher.ensureGaussianSplatSceneLoaded).toHaveBeenCalledTimes(2);
  });
});
