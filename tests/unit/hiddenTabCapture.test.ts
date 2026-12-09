// Captures in a hidden editor tab, where the browser pauses requestAnimationFrame (agents mostly
// drive a background tab). They render directly and never wait for an animation frame.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  renderHostPort: {
    readPixels: vi.fn(),
    getOutputDimensions: vi.fn(() => ({ width: 320, height: 180 })),
    getCaptureCanvas: vi.fn(),
    requestRender: vi.fn(),
    renderFrameNow: vi.fn<() => boolean>(),
  },
}));

vi.mock('../../src/services/render/renderHostPort', () => ({ renderHostPort: mocks.renderHostPort }));

import { RenderLoop } from '../../src/engine/render/RenderLoop';
import { HIDDEN_TAB_NOT_RENDERING, nextPreviewFrame } from '../../src/services/aiTools/hiddenTabRender';
import { ensureRenderForDiagnostics } from '../../src/services/aiTools/handlers/renderOnce';
import { captureStableRenderHostFrame } from '../../src/services/aiTools/previewCapture';
import { captureFrameGrid } from '../../src/services/aiTools/utils';

let visibility: DocumentVisibilityState = 'visible';

beforeEach(() => {
  vi.clearAllMocks();
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  mocks.renderHostPort.readPixels.mockResolvedValue(null);
  mocks.renderHostPort.getCaptureCanvas.mockReturnValue({
    canvas: { width: 320, height: 180, toDataURL: () => 'data:image/png;base64,same' },
    source: 'preview',
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('waiting for a preview frame', () => {
  it('renders directly in a hidden tab instead of waiting for an animation frame', async () => {
    visibility = 'hidden';
    const raf = vi.spyOn(window, 'requestAnimationFrame');
    mocks.renderHostPort.renderFrameNow.mockReturnValue(true);
    await expect(nextPreviewFrame()).resolves.toBe('rendered-directly');
    expect(raf).not.toHaveBeenCalled();

    mocks.renderHostPort.renderFrameNow.mockReturnValue(false);
    await expect(nextPreviewFrame()).resolves.toBe('not-rendered');
  });

  it('stops waiting in a visible tab when no animation frame comes', async () => {
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 0);
    await expect(nextPreviewFrame(20)).resolves.toBe('timed-out');
    expect(mocks.renderHostPort.renderFrameNow).not.toHaveBeenCalled();
  });

  it('ensureRenderForDiagnostics reports the direct render', async () => {
    visibility = 'hidden';
    mocks.renderHostPort.renderFrameNow.mockReturnValue(true);
    await expect(ensureRenderForDiagnostics()).resolves.toMatchObject({ requested: true, frame: 'rendered-directly' });
  });
});

describe('captures in a hidden tab', () => {
  it('captureFrame renders each attempt directly and says so', async () => {
    visibility = 'hidden';
    mocks.renderHostPort.renderFrameNow.mockReturnValue(true);
    const result = await captureStableRenderHostFrame('auto', { settleMs: 0, pollIntervalMs: 10, minimumStableWindowMs: 10, maximumWaitMs: 50 });
    expect(result.capture.success).toBe(true);
    expect(result.hiddenTab).toBe(true);
    expect(mocks.renderHostPort.renderFrameNow).toHaveBeenCalled();
  });

  it('captureFrame fails with a clear error when nothing can draw, instead of returning an old frame', async () => {
    visibility = 'hidden';
    mocks.renderHostPort.renderFrameNow.mockReturnValue(false);
    const result = await captureStableRenderHostFrame('auto', { settleMs: 0 });
    expect(result.capture).toEqual({ success: false, error: HIDDEN_TAB_NOT_RENDERING });
    expect(mocks.renderHostPort.readPixels).not.toHaveBeenCalled();
  });

  it('getFramesAtTimes fails with the same error and puts the playhead back', async () => {
    visibility = 'hidden';
    mocks.renderHostPort.renderFrameNow.mockReturnValue(false);
    const timeline = { playheadPosition: 3, setPlayheadPosition: vi.fn() };
    const result = await captureFrameGrid([1, 2], 2, timeline as never, { settleMs: 50 });
    expect(result).toMatchObject({ success: false, error: HIDDEN_TAB_NOT_RENDERING });
    expect(timeline.setPlayheadPosition).toHaveBeenLastCalledWith(3);
  });
});

describe('RenderLoop.renderNow', () => {
  function createLoop(onRender: () => boolean | void) {
    const stats = { recordRafGap: vi.fn(), resetPerSecondCounters: vi.fn() } as unknown as ConstructorParameters<typeof RenderLoop>[0];
    return new RenderLoop(stats, { isRecovering: () => false, isExporting: () => false, onRender });
  }

  it('draws one frame outside animation frames while the loop runs', () => {
    const onRender = vi.fn(() => true);
    const loop = createLoop(onRender);
    expect(loop.renderNow()).toBe(false);
    expect(onRender).not.toHaveBeenCalled();

    (loop as unknown as { isRunning: boolean }).isRunning = true;
    const epoch = loop.getContentEpoch();
    expect(loop.renderNow()).toBe(true);
    expect(onRender).toHaveBeenCalledWith({ newFrameReady: true, requested: true });
    expect(loop.getContentEpoch()).toBe(epoch + 1);
  });

  it('reports a frame the callback skipped', () => {
    const loop = createLoop(() => false);
    (loop as unknown as { isRunning: boolean }).isRunning = true;
    expect(loop.renderNow()).toBe(false);
  });
});
