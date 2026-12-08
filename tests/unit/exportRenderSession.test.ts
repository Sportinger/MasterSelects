import { recordGpuStartupFailure, resetGpuStartupProbeForTests } from '../../src/services/diagnostics/gpuStartupProbe';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Layer } from '../../src/types';
import type { ExportRenderHostPort } from '../../src/engine/export/exportRenderHostPort';
import { recordTemporalPreparation, temporalExportFramesRemaining } from '../../src/effects/time/temporalResourcePreparation';

const mockFactory = vi.hoisted(() => {
  const calls: string[] = [];
  const originalDimensions = { width: 1280, height: 720 };
  const currentDimensions = { ...originalDimensions };
  const videoFrame = {
    displayWidth: 1920,
    displayHeight: 1080,
    codedWidth: 1920,
    codedHeight: 1080,
  };
  const pixels = new Uint8ClampedArray(1920 * 2160 * 4);

  const engine = {
    getOutputDimensions: vi.fn(() => {
      calls.push('getOutputDimensions');
      return { ...currentDimensions };
    }),
    setResolution: vi.fn((width: number, height: number) => {
      calls.push(`setResolution:${width}x${height}`);
      currentDimensions.width = width;
      currentDimensions.height = height;
    }),
    setExporting: vi.fn((exporting: boolean) => {
      calls.push(`setExporting:${exporting}`);
    }),
    initExportCanvas: vi.fn((width: number, height: number, stackedAlpha: boolean) => {
      calls.push(`initExportCanvas:${width}x${height}:${stackedAlpha}`);
      return true;
    }),
    isDeviceValid: vi.fn(() => {
      calls.push('isDeviceValid');
      return true;
    }),
    initialize: vi.fn(async () => {
      calls.push('initialize');
      return true;
    }),
    setRenderTimeOverride: vi.fn((time: number | null) => {
      calls.push(`setRenderTimeOverride:${time}`);
    }),
    ensureExportLayersReady: vi.fn(async () => {
      calls.push('ensureExportLayersReady');
    }),
    render: vi.fn(() => {
      calls.push('render');
    }),
    createVideoFrameFromExport: vi.fn(async (timestamp: number, duration: number) => {
      calls.push(`createVideoFrameFromExport:${timestamp}:${duration}`);
      return videoFrame;
    }),
    readPixels: vi.fn(async () => {
      calls.push('readPixels');
      return pixels;
    }),
    cleanupExportCanvas: vi.fn(() => {
      calls.push('cleanupExportCanvas');
    }),
    requestNewFrameRender: vi.fn(() => {
      calls.push('requestNewFrameRender');
    }),
  };

  const syncExportMaskTextures = vi.fn(() => {
    calls.push('syncExportMaskTextures');
  });

  return {
    calls,
    currentDimensions,
    engine,
    originalDimensions,
    pixels,
    syncExportMaskTextures,
    videoFrame,
  };
});

vi.mock('../../src/engine/WebGPUEngine', () => ({
  engine: mockFactory.engine,
}));

vi.mock('../../src/engine/export/ExportMaskTextures', () => ({
  syncExportMaskTextures: mockFactory.syncExportMaskTextures,
}));

import {
  ExportFrameCaptureUnavailableError,
  ExportRenderSessionImpl,
} from '../../src/engine/export/ExportRenderSessionImpl';

import { reportNativeSceneExportProgress, clearNativeSceneExportProgress } from '../../src/engine/native3d/sceneRenderer/sceneExportProgress';
import { DEFAULT_EXPORT_RENDER_QUALITY } from '../../src/types/renderSettings';

const layers = [{ id: 'layer-a' }] as unknown as Layer[];

function createSession(preferZeroCopy = true): ExportRenderSessionImpl {
  return new ExportRenderSessionImpl({
    runId: 'export-run-a',
    compositionId: 'composition-a',
    width: 1920,
    height: 1080,
    stackedAlpha: true,
    preferZeroCopy,
  });
}

function createInjectedHost(): ExportRenderHostPort {
  return {
    getTelemetry: vi.fn(() => ({
      mode: 'main',
      presentationStrategy: 'main-host-fallback',
      lifecycleOwner: 'exportRenderHostPort',
    })),
    ensureReady: vi.fn(async () => true),
    getOutputDimensions: vi.fn(() => ({ width: 640, height: 360 })),
    setResolution: vi.fn(),
    setExporting: vi.fn(),
    initExportCanvas: vi.fn(() => false),
    isDeviceValid: vi.fn(() => true),
    setRenderTimeOverride: vi.fn(),
    ensureExportLayersReady: vi.fn(async () => undefined),
    render: vi.fn(),
    createVideoFrameFromExport: vi.fn(async () => null),
    readPixels: vi.fn(async () => new Uint8ClampedArray(320 * 180 * 4)),
    cleanupExportCanvas: vi.fn(),
    requestPreviewRender: vi.fn(),
    hasMaskTexture: vi.fn(() => false),
    updateMaskTexture: vi.fn(),
    removeMaskTexture: vi.fn(),
    ensureGaussianSplatSceneLoaded: vi.fn(async () => true),
    ensureSceneRendererInitialized: vi.fn(async () => true),
    preloadSceneModelAsset: vi.fn(async () => true),
  };
}

beforeEach(() => {
  mockFactory.calls.length = 0;
  Object.assign(mockFactory.currentDimensions, mockFactory.originalDimensions);
  vi.clearAllMocks();
});

describe('ExportRenderSessionImpl', () => {
  it('does not emit fake 0/0 sampling progress for single-sample raster export', async () => {
    clearNativeSceneExportProgress();
    const host = createInjectedHost(), onSampling = vi.fn();
    const session = new ExportRenderSessionImpl({ runId: 'raster-progress', compositionId: 'composition-a',
      width: 320, height: 180, stackedAlpha: false, preferZeroCopy: false, host });
    await session.begin();
    await session.renderFrame({ time: 0, layers, renderQuality: DEFAULT_EXPORT_RENDER_QUALITY, onSampling });
    expect(host.readPixels).toHaveBeenCalledOnce();
    expect(onSampling).not.toHaveBeenCalled();
    session.dispose();
  });

  it('waits for temporal decoding, rerenders the same frame, and only then captures', async () => {
    const host = createInjectedHost();
    const session = new ExportRenderSessionImpl({ runId: 'temporal', compositionId: 'composition-a',
      width: 320, height: 180, stackedAlpha: false, preferZeroCopy: false, host });
    await session.begin();
    let release!: () => void;
    let entered!: () => void;
    const preparing = new Promise<void>(resolve => { release = resolve; });
    const renderEntered = new Promise<void>(resolve => { entered = resolve; });
    const remaining: (number | undefined)[] = [];
    vi.mocked(host.render).mockImplementationOnce(() => { remaining.push(temporalExportFramesRemaining()); recordTemporalPreparation(preparing); entered(); })
      .mockImplementationOnce(() => { remaining.push(temporalExportFramesRemaining()); });
    const capture = session.renderFrame({ time: 2, layers, timestampMicros: 2000000, durationMicros: 33333, frameStepSeconds: 1 / 30, framesRemaining: 7 });
    await renderEntered;
    expect(host.readPixels).not.toHaveBeenCalled();
    release();
    await capture;
    expect(host.render).toHaveBeenCalledTimes(2);
    expect(vi.mocked(host.render).mock.calls[1]).toEqual(vi.mocked(host.render).mock.calls[0]);
    expect(host.readPixels).toHaveBeenCalledTimes(1);
    expect(remaining).toEqual([7, 7]);
    expect(temporalExportFramesRemaining()).toBeUndefined();
    session.dispose();
  });

  it('waits for geometry at the next shutter slice before capturing its completed samples', async () => {
    const host = createInjectedHost();
    const session = new ExportRenderSessionImpl({ runId: 'shutter', compositionId: 'composition-a',
      width: 320, height: 180, stackedAlpha: false, preferZeroCopy: false, host });
    await session.begin();
    let release!: () => void, entered!: () => void;
    const preparing = new Promise<void>(resolve => { release = resolve; });
    const requested = new Promise<void>(resolve => { entered = resolve; });
    vi.mocked(host.render).mockImplementationOnce(() => {
      reportNativeSceneExportProgress({ frameIndex: 0, samples: 1, targetSamples: 2,
        complete: false, denoising: false, timeOffset: .01 });
    }).mockImplementationOnce(() => {
      recordTemporalPreparation(preparing); entered();
    }).mockImplementationOnce(() => {
      reportNativeSceneExportProgress({ frameIndex: 0, samples: 2, targetSamples: 2,
        complete: true, denoising: false, timeOffset: 0 });
    });
    const layersAtTime = vi.fn(async () => layers), onSampling = vi.fn();
    const capture = session.renderFrame({ time: 2, layers, frameStepSeconds: 1 / 30,
      renderQuality: { ...DEFAULT_EXPORT_RENDER_QUALITY, rasterSubSamples: 2 }, layersAtTime, onSampling });
    await requested;
    expect(host.readPixels).not.toHaveBeenCalled();
    release(); await capture;
    expect(host.render).toHaveBeenCalledTimes(3);
    expect(vi.mocked(host.render).mock.calls[2][1]?.timelineTimeSeconds).toBe(2.01);
    expect(layersAtTime).toHaveBeenCalledWith(2.01);
    expect(onSampling).toHaveBeenLastCalledWith({ stage: 'encoding', samples: 2, targetSamples: 2, denoiseEnabled: false });
    expect(host.readPixels).toHaveBeenCalledTimes(1);
    session.dispose(); clearNativeSceneExportProgress();
  });

  it('rejects a failed temporal resource without capturing a placeholder', async () => {
    const host = createInjectedHost();
    const session = new ExportRenderSessionImpl({ runId: 'temporal-error', compositionId: 'composition-a',
      width: 320, height: 180, stackedAlpha: false, preferZeroCopy: false, host });
    await session.begin();
    vi.mocked(host.render).mockImplementationOnce(() => {
      recordTemporalPreparation(Promise.reject(new Error('source decode failed')));
    });
    await expect(session.renderFrame({ time: 2, layers, timestampMicros: 2000000, durationMicros: 33333 })).rejects.toThrow('source decode failed');
    expect(host.readPixels).not.toHaveBeenCalled();
    session.dispose();
  });

  it('names the missing GPU when the export renderer cannot start', async () => {
    const host = createInjectedHost();
    vi.mocked(host.ensureReady).mockResolvedValue(false);
    const session = new ExportRenderSessionImpl({ runId: 'run', compositionId: 'comp', width: 2, height: 2, stackedAlpha: false, preferZeroCopy: false, host });
    await expect(session.begin()).rejects.toThrow('The export renderer could not start');
    recordGpuStartupFailure('adapter_unavailable');
    await expect(session.begin()).rejects.toThrow(/needs WebGPU.*adapter_unavailable.*hardware acceleration/);
    resetGpuStartupProbeForTests();
  });

  it('begins with the original export setup order', async () => {
    const session = createSession();

    await session.begin();

    expect(session.usesZeroCopy).toBe(true);
    expect(mockFactory.calls).toEqual([
      'isDeviceValid',
      'getOutputDimensions',
      'setResolution:1920x1080',
      'setExporting:true',
      'initExportCanvas:1920x1080:true',
    ]);
  });

  it('renders and captures a zero-copy frame in the original order', async () => {
    const session = createSession();
    await session.begin();
    mockFactory.calls.length = 0;

    const capture = await session.renderFrame({
      time: 1.25,
      layers,
      timestampMicros: 123000,
      durationMicros: 42000,
    });

    expect(capture.kind).toBe('video-frame');
    expect(capture.width).toBe(1920);
    expect(capture.height).toBe(1080);
    expect(mockFactory.syncExportMaskTextures).toHaveBeenCalledWith(
      layers,
      1920,
      1080,
      1.25,
      expect.objectContaining({
        getOutputDimensions: expect.any(Function),
      }),
    );
    expect(mockFactory.engine.render).toHaveBeenCalledWith(layers, expect.objectContaining({
      compositionId: 'composition-a',
      timelineTimeSeconds: 1.25,
      frameHistory: expect.objectContaining({ eventRevision: 1, discontinuity: 'export-start', ownerRevision: expect.any(Number) }),
    }));
    expect(mockFactory.calls).toEqual([
      'isDeviceValid',
      'getOutputDimensions',
      'setRenderTimeOverride:1.25',
      'ensureExportLayersReady',
      'syncExportMaskTextures',
      'render',
      'createVideoFrameFromExport:123000:42000',
    ]);
  });

  it('renders and captures a readback frame in the original order', async () => {
    const session = createSession(false);
    await session.begin();
    mockFactory.calls.length = 0;

    const capture = await session.renderFrame({
      time: 2,
      layers,
      timestampMicros: 200000,
      durationMicros: 33333,
    });

    expect(capture.kind).toBe('rgba-pixels');
    expect(capture.width).toBe(1920);
    expect(capture.height).toBe(2160);
    expect(mockFactory.calls).toEqual([
      'isDeviceValid',
      'getOutputDimensions',
      'setRenderTimeOverride:2',
      'ensureExportLayersReady',
      'syncExportMaskTextures',
      'render',
      'readPixels',
    ]);
  });

  it('packs compositor readback as RGB above alpha without changing source pixels', async () => {
    const host = createInjectedHost();
    const pixels = Uint8ClampedArray.of(40, 80, 120, 64, 10, 20, 30, 255);
    vi.mocked(host.readPixels).mockResolvedValue(pixels);
    const session = new ExportRenderSessionImpl({ runId: 'linux-alpha', compositionId: 'comp',
      width: 2, height: 1, stackedAlpha: true, readbackAlpha: 'opaque', preferZeroCopy: true, host });
    await session.begin();
    expect(session.usesZeroCopy).toBe(false);
    const capture = await session.renderFrame({ time: 0, layers });
    expect(capture.kind).toBe('rgba-pixels');
    if (capture.kind !== 'rgba-pixels') throw new Error('Expected readback');
    expect(capture.height).toBe(2);
    expect([...capture.pixels]).toEqual([40, 80, 120, 255, 10, 20, 30, 255, 64, 64, 64, 255, 255, 255, 255, 255]);
    expect(pixels[3]).toBe(64);
    expect(host.createVideoFrameFromExport).not.toHaveBeenCalled();
  });

  it.each([false, true])('captures opaque readback, including failed canvas capture (%s)', async (canvasCaptureFails) => {
    const host = createInjectedHost();
    const pixels = Uint8ClampedArray.of(12, 9, 6, 32, 220, 210, 180, 255);
    vi.mocked(host.readPixels).mockResolvedValue(pixels);
    vi.mocked(host.initExportCanvas).mockReturnValue(canvasCaptureFails);
    const session = new ExportRenderSessionImpl({ runId: 'opaque-readback', compositionId: 'comp',
      width: 2, height: 1, stackedAlpha: false, readbackAlpha: 'opaque',
      preferZeroCopy: canvasCaptureFails, host });
    await session.begin();
    const capture = await session.renderFrame({ time: 0, layers });
    if (capture.kind !== 'rgba-pixels') throw new Error('Expected readback');
    expect([...capture.pixels]).toEqual([12, 9, 6, 255, 220, 210, 180, 255]);
    expect(pixels[3]).toBe(32);
    session.dispose();
  });

  it('preserves alpha for native-alpha and image consumers by default', async () => {
    const host = createInjectedHost();
    const pixels = Uint8ClampedArray.of(12, 9, 6, 32);
    vi.mocked(host.readPixels).mockResolvedValue(pixels);
    const session = new ExportRenderSessionImpl({ runId: 'alpha-readback', compositionId: 'comp',
      width: 1, height: 1, stackedAlpha: false, preferZeroCopy: false, host });
    await session.begin();
    const capture = await session.renderFrame({ time: 0, layers });
    if (capture.kind !== 'rgba-pixels') throw new Error('Expected readback');
    expect([...capture.pixels]).toEqual([12, 9, 6, 32]);
    session.dispose();
  });

  it('passes an injected export host into mask texture sync', async () => {
    const host = createInjectedHost();
    const session = new ExportRenderSessionImpl({
      runId: 'export-run-host',
      compositionId: 'composition-host',
      width: 320,
      height: 180,
      stackedAlpha: false,
      preferZeroCopy: false,
      host,
    });
    await session.begin();

    await session.renderFrame({
      time: 5,
      layers,
      timestampMicros: 500000,
      durationMicros: 33333,
    });

    expect(mockFactory.syncExportMaskTextures).toHaveBeenCalledWith(layers, 320, 180, 5, host);
    expect(host.render).toHaveBeenCalledWith(layers, expect.objectContaining({
      compositionId: 'composition-host',
      timelineTimeSeconds: 5,
      frameHistory: expect.objectContaining({ eventRevision: 1, discontinuity: 'export-start', ownerRevision: expect.any(Number) }),
    }));
  });

  it('emits one export-start boundary and stable monotonic history identity per isolated session', async () => {
    const hostA = createInjectedHost();
    const sessionA = new ExportRenderSessionImpl({
      runId: 'export-run-history-a', compositionId: 'composition-history-a', width: 320, height: 180,
      stackedAlpha: false, preferZeroCopy: false, host: hostA,
    });
    await sessionA.begin();
    await sessionA.renderFrame({ time: 0, layers, timestampMicros: 0, durationMicros: 33333 });
    await sessionA.renderFrame({ time: 1 / 30, layers, timestampMicros: 33333, durationMicros: 33333 });

    const contextsA = vi.mocked(hostA.render).mock.calls.map(call => call[1]);
    expect(contextsA.map(context => context.compositionId)).toEqual(['composition-history-a', 'composition-history-a']);
    expect(contextsA[0].frameHistory).toMatchObject({ eventRevision: 1, discontinuity: 'export-start' });
    expect(contextsA[1].frameHistory).toMatchObject({ eventRevision: 2 });
    expect(contextsA[1].frameHistory).not.toHaveProperty('discontinuity');
    expect(contextsA[1].frameHistory?.ownerRevision).toBe(contextsA[0].frameHistory?.ownerRevision);

    const hostB = createInjectedHost();
    const sessionB = new ExportRenderSessionImpl({
      runId: 'export-run-history-b', compositionId: 'composition-history-b', width: 320, height: 180,
      stackedAlpha: false, preferZeroCopy: false, host: hostB,
    });
    await sessionB.begin();
    await sessionB.renderFrame({ time: 0, layers, timestampMicros: 0, durationMicros: 33333 });
    const contextB = vi.mocked(hostB.render).mock.calls[0][1];
    expect(contextB.compositionId).toBe('composition-history-b');
    expect(contextB.frameHistory).toMatchObject({ eventRevision: 1, discontinuity: 'export-start' });
    expect(contextB.frameHistory?.ownerRevision).not.toBe(contextsA[0].frameHistory?.ownerRevision);
  });

  it('retries a deferred nested composition render before capture', async () => {
    const host = createInjectedHost();
    vi.mocked(host.render)
      .mockImplementationOnce(() => {
        throw new Error('Export frame deferred because a nested composition was not ready');
      })
      .mockImplementationOnce(() => undefined);
    const session = new ExportRenderSessionImpl({
      runId: 'export-run-nested-retry',
      compositionId: 'composition-nested',
      width: 320,
      height: 180,
      stackedAlpha: false,
      preferZeroCopy: false,
      host,
    });
    await session.begin();

    const capture = await session.renderFrame({
      time: 5,
      layers,
      timestampMicros: 500000,
      durationMicros: 33333,
    });

    expect(capture.kind).toBe('rgba-pixels');
    expect(host.render).toHaveBeenCalledTimes(2);
    const retryContexts = vi.mocked(host.render).mock.calls.map(call => call[1]);
    expect(retryContexts[0].frameHistory).toMatchObject({ eventRevision: 1, discontinuity: 'export-start' });
    expect(retryContexts[1].frameHistory).toMatchObject({ eventRevision: 1, discontinuity: 'export-start' });
    expect(retryContexts[1].frameHistory?.ownerRevision).toBe(retryContexts[0].frameHistory?.ownerRevision);
    expect(host.ensureExportLayersReady).toHaveBeenCalledTimes(2);
    expect(host.readPixels).toHaveBeenCalledTimes(1);
  });

  it('keeps retrying a deeply nested frame beyond the old three-turn limit', async () => {
    const host = createInjectedHost();
    let attempts = 0;
    vi.mocked(host.render).mockImplementation(() => {
      attempts += 1;
      if (attempts <= 6) {
        throw new Error('Export frame deferred because a nested composition was not ready');
      }
    });
    const session = new ExportRenderSessionImpl({
      runId: 'export-run-deep-nested-retry',
      compositionId: 'composition-deep-nested',
      width: 320,
      height: 180,
      stackedAlpha: false,
      preferZeroCopy: false,
      host,
    });
    await session.begin();

    const capture = await session.renderFrame({
      time: 5,
      layers,
      timestampMicros: 500000,
      durationMicros: 33333,
    });

    expect(capture.kind).toBe('rgba-pixels');
    expect(host.render).toHaveBeenCalledTimes(7);
    expect(host.ensureExportLayersReady).toHaveBeenCalledTimes(7);
  });

  it('revalidates the export host once before rendering a frame', async () => {
    let valid = false;
    const host = createInjectedHost();
    vi.mocked(host.isDeviceValid).mockImplementation(() => valid);
    vi.mocked(host.ensureReady).mockImplementation(async () => {
      valid = true;
      return true;
    });
    const session = new ExportRenderSessionImpl({
      runId: 'export-run-recover',
      compositionId: 'composition-recover',
      width: 320,
      height: 180,
      stackedAlpha: false,
      preferZeroCopy: false,
      host,
    });
    await session.begin();
    valid = false;
    vi.mocked(host.ensureReady).mockClear();

    const capture = await session.renderFrame({
      time: 2,
      layers,
      timestampMicros: 200000,
      durationMicros: 33333,
    });

    expect(capture.kind).toBe('rgba-pixels');
    expect(host.ensureReady).toHaveBeenCalledTimes(1);
    expect(host.render).toHaveBeenCalledWith(layers, expect.objectContaining({
      compositionId: 'composition-recover',
      timelineTimeSeconds: 2,
      frameHistory: expect.objectContaining({ eventRevision: 1, discontinuity: 'export-start', ownerRevision: expect.any(Number) }),
    }));
  });

  it('restores export dimensions before rendering after preview changes resolution', async () => {
    const host = createInjectedHost();
    let dimensions = { width: 640, height: 360 };
    vi.mocked(host.getOutputDimensions).mockImplementation(() => ({ ...dimensions }));
    vi.mocked(host.setResolution).mockImplementation((width, height) => {
      dimensions = { width, height };
    });
    const session = new ExportRenderSessionImpl({
      runId: 'resolution-restore', compositionId: 'composition-a', width: 320, height: 180,
      stackedAlpha: false, preferZeroCopy: false, host,
    });
    await session.begin();
    dimensions = { width: 1920, height: 1080 };

    const capture = await session.renderFrame({ time: 1, layers, timestampMicros: 0, durationMicros: 33333 });

    expect(capture.kind).toBe('rgba-pixels');
    expect(host.setResolution).toHaveBeenCalledTimes(2);
    expect(dimensions).toEqual({ width: 320, height: 180 });
    expect(vi.mocked(host.setResolution).mock.invocationCallOrder[1])
      .toBeLessThan(vi.mocked(host.render).mock.invocationCallOrder[0]);
  });

  it('reports the active export host when frame render cannot recover', async () => {
    const host = createInjectedHost();
    vi.mocked(host.getTelemetry).mockReturnValue({
      mode: 'worker-software',
      presentationStrategy: 'worker-software-readback',
      lifecycleOwner: 'exportRenderHostPort',
    });
    vi.mocked(host.isDeviceValid).mockReturnValue(false);
    vi.mocked(host.ensureReady).mockResolvedValueOnce(true);
    const session = new ExportRenderSessionImpl({
      runId: 'export-run-invalid',
      compositionId: 'composition-invalid',
      width: 320,
      height: 180,
      stackedAlpha: false,
      preferZeroCopy: false,
      host,
    });
    await session.begin();
    vi.mocked(host.ensureReady).mockReset();
    vi.mocked(host.ensureReady).mockResolvedValue(false);

    await expect(session.renderFrame({
      time: 2,
      layers,
      timestampMicros: 200000,
      durationMicros: 33333,
    })).rejects.toThrow('worker-software/worker-software-readback');
    expect(host.render).not.toHaveBeenCalled();
  });

  it('falls back to readback when zero-copy VideoFrame capture is unavailable', async () => {
    const session = createSession();
    await session.begin();
    mockFactory.calls.length = 0;
    mockFactory.engine.createVideoFrameFromExport.mockImplementationOnce(async (timestamp: number, duration: number) => {
      mockFactory.calls.push(`createVideoFrameFromExport:${timestamp}:${duration}`);
      return null;
    });

    const capture = await session.renderFrame({
      time: 3,
      layers,
      timestampMicros: 300000,
      durationMicros: 33333,
    });

    expect(capture.kind).toBe('rgba-pixels');
    expect(capture.width).toBe(1920);
    expect(capture.height).toBe(2160);
    expect(mockFactory.calls).toEqual([
      'isDeviceValid',
      'getOutputDimensions',
      'setRenderTimeOverride:3',
      'ensureExportLayersReady',
      'syncExportMaskTextures',
      'render',
      'createVideoFrameFromExport:300000:33333',
      'isDeviceValid',
      'readPixels',
    ]);
  });

  it('throws when both zero-copy and readback capture are unavailable', async () => {
    const session = createSession();
    await session.begin();
    mockFactory.calls.length = 0;
    mockFactory.engine.createVideoFrameFromExport.mockResolvedValueOnce(null);
    mockFactory.engine.readPixels.mockResolvedValueOnce(null);

    await expect(session.renderFrame({
      time: 4,
      layers,
      timestampMicros: 400000,
      durationMicros: 33333,
    })).rejects.toBeInstanceOf(ExportFrameCaptureUnavailableError);
  });

  it('disposes with the original restore order and is idempotent', async () => {
    const session = createSession();
    await session.begin();
    mockFactory.calls.length = 0;

    session.dispose();
    session.dispose();

    expect(mockFactory.calls).toEqual([
      'setRenderTimeOverride:null',
      'cleanupExportCanvas',
      'setExporting:false',
      'setResolution:1280x720',
      'requestNewFrameRender',
    ]);
  });

  it('cancels by aborting the signal and restoring the engine state', async () => {
    const session = createSession();
    await session.begin();
    mockFactory.calls.length = 0;

    session.cancel('stop-export');

    expect(session.signal.aborted).toBe(true);
    expect(session.signal.reason).toBe('stop-export');
    expect(mockFactory.calls).toEqual([
      'setRenderTimeOverride:null',
      'cleanupExportCanvas',
      'setExporting:false',
      'setResolution:1280x720',
      'requestNewFrameRender',
    ]);
  });
});
