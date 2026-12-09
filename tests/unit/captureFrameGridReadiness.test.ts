// getFramesAtTimes asks the readiness check after each seek and reports which frames were not ready.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  renderHostPort: {
    readPixels: vi.fn(),
    getOutputDimensions: vi.fn(() => ({ width: 320, height: 180 })),
    getCaptureCanvas: vi.fn(),
    requestRender: vi.fn(),
    renderFrameNow: vi.fn<() => boolean>(() => true),
  },
}));

vi.mock('../../src/services/render/renderHostPort', () => ({ renderHostPort: mocks.renderHostPort }));

import { captureFrameGrid } from '../../src/services/aiTools/utils';

beforeEach(() => {
  vi.clearAllMocks();
  // A hidden tab renders directly, so the test needs no animation frames.
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  mocks.renderHostPort.readPixels.mockResolvedValue(null);
  mocks.renderHostPort.getCaptureCanvas.mockReturnValue({
    canvas: { width: 320, height: 180, toDataURL: () => 'data:image/png;base64,AAAA' },
    source: 'preview',
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    fillRect: vi.fn(), fillText: vi.fn(), drawImage: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,GRID');
  vi.stubGlobal('Image', class { onload?: () => void; set src(_v: string) { queueMicrotask(() => this.onload?.()); } });
});

describe('getFramesAtTimes frame readiness', () => {
  it('waits for every frame and names the ones whose video layer was not ready', async () => {
    const timeline = { playheadPosition: 0, setPlayheadPosition: vi.fn() };
    const waitForFrame = vi.fn(async (time: number) => time === 3.6
      ? { ready: false, missingLayers: [{ clipId: 'b', reason: 'not-drawn' }], reason: 'timeout' }
      : { ready: true, missingLayers: [] });
    const result = await captureFrameGrid([1, 3.6], 2, timeline as never, { settleMs: 50, waitForFrame });
    expect(waitForFrame.mock.calls.map(call => call[0])).toEqual([1, 3.6]);
    expect(result.success).toBe(true);
    expect(result.data).toMatchObject({
      frameReady: [{ time: 1, ready: true }, { time: 3.6, ready: false, reason: 'timeout' }],
      warning: expect.stringContaining('3.60s (timeout)'),
    });
  });

  it('adds nothing when no readiness check is given', async () => {
    const result = await captureFrameGrid([1], 1, { playheadPosition: 0, setPlayheadPosition: vi.fn() } as never, { settleMs: 50 });
    expect(result.data).not.toHaveProperty('frameReady');
    expect(result.data).not.toHaveProperty('warning');
  });
});
