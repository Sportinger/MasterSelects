import { afterEach, describe, expect, it, vi } from 'vitest';
import { RenderLoop } from '../../src/engine/render/RenderLoop';
import { markEditorInputActivity } from '../../src/services/render/editorInputActivity';

vi.mock('../../src/services/logger', () => ({
  Logger: { create: vi.fn(() => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() })) },
}));

// MessageChannel stand-in: messages run when the test says the frame has painted.
class TestChannel {
  static queue: Array<() => void> = [];
  port1: { onmessage: ((event: MessageEvent) => void) | null } = { onmessage: null };
  port2 = { postMessage: (data: unknown) => { TestChannel.queue.push(() => this.port1.onmessage?.({ data } as MessageEvent)); } };
}
const paint = () => { const pending = TestChannel.queue.splice(0); pending.forEach((run) => run()); };

function startLoop(renderCostMs: number) {
  const callbacks: FrameRequestCallback[] = [];
  let clock = 1000;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { callbacks.push(callback); return callbacks.length; });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.stubGlobal('MessageChannel', TestChannel);
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  const onRender = vi.fn(() => { clock += renderCostMs; return true; });
  const loop = new RenderLoop({ recordRafGap: vi.fn(), resetPerSecondCounters: vi.fn() } as never, {
    onRender,
    isRecovering: () => false,
    isExporting: () => false,
  });
  const tick = (ms = 16) => { clock += ms; callbacks.shift()!(clock); };
  loop.start();
  tick(); tick(1500); tick(); paint();
  onRender.mockClear();
  return { loop, onRender, tick };
}

afterEach(() => { TestChannel.queue = []; vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('RenderLoop: heavy paused renders run after the paint', () => {
  it('keeps cheap paused renders inside the frame', () => {
    const { loop, onRender, tick } = startLoop(8);
    try {
      loop.requestRender(); tick();
      expect(onRender).toHaveBeenCalledOnce();
      loop.requestRender(); tick();
      expect(onRender).toHaveBeenCalledTimes(2);
    } finally { loop.stop(); }
  });

  it('after a heavy render, renders after the frame paint and serves a request made later in that frame', () => {
    const { loop, onRender, tick } = startLoop(40);
    try {
      loop.requestRender(); tick(); paint();
      expect(onRender).toHaveBeenCalledOnce(); // heavy: from now on renders wait for the paint

      loop.requestRender(); tick();
      expect(onRender).toHaveBeenCalledOnce(); // not inside the frame callback
      paint();
      expect(onRender).toHaveBeenCalledTimes(2);

      // A request from a later frame callback (the MIDI parameter frame) joins that frame's render.
      tick();
      loop.requestRender();
      paint();
      expect(onRender).toHaveBeenCalledTimes(3);
      tick(); paint();
      expect(onRender).toHaveBeenCalledTimes(3);
    } finally { loop.stop(); }
  });

  it('lets MIDI that arrived after the frame callbacks paint before the heavy render', () => {
    const { loop, onRender, tick } = startLoop(40);
    try {
      loop.requestRender(); tick(); paint();
      loop.requestRender(); tick();
      markEditorInputActivity(performance.now() + 1); // MIDI handled after this frame's callbacks
      paint();
      expect(onRender).toHaveBeenCalledOnce(); // yielded once
      tick(); paint();
      expect(onRender).toHaveBeenCalledTimes(2);
    } finally { loop.stop(); }
  });
});
