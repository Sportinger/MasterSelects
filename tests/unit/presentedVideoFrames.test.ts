// A paused preview element's copy is only labelled with a time once the decoder presented that frame.
// After a 4K seek, 'seeked' came seconds before the new frame; copies of the old picture (black on
// Windows) were cached as the target frame and frame tools reported them as ready.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  mayLabelPausedCopy, presentedFrameBasis, presentedFrameCovers, presentedFrameProof,
  PRESENTED_FRAME_REPORT_TIMEOUT_MS, suspendPresentedFrameProof, trackPresentedFrames,
} from '../../src/engine/texture/presentedVideoFrames';
import { LastFrameCache } from '../../src/engine/texture/scrubbingCache/lastFrameCache';
import { setVideoSourceFrameRate } from '../../src/services/videoSourceFrameRate';

function fakeVideo(currentTime: number) {
  let frameCallback: ((now: number, metadata: { mediaTime: number }) => void) | null = null;
  const listeners: Record<string, () => void> = {};
  const video = {
    paused: true, seeking: false, readyState: 4, currentTime, videoWidth: 64, videoHeight: 64, src: 'blob:k4', currentSrc: 'blob:k4',
    requestVideoFrameCallback(callback: typeof frameCallback) { frameCallback = callback; return 1; },
    addEventListener(name: string, listener: () => void) { listeners[name] = listener; },
  };
  const element = video as unknown as HTMLVideoElement;
  setVideoSourceFrameRate(element, 30);
  return {
    element, video,
    seek(to: number) { video.currentTime = to; video.seeking = true; },
    seeked() { video.seeking = false; listeners.seeked?.(); },
    present(mediaTime: number) { frameCallback?.(performance.now(), { mediaTime }); },
  };
}

afterEach(() => { suspendPresentedFrameProof(false); vi.restoreAllMocks(); });

describe('presented frame proof', () => {
  it('knows nothing about elements the preview did not register (export, other owners)', () => {
    const { element } = fakeVideo(20.5);
    expect(presentedFrameProof(element, 22.6)).toBe('unknown');
    expect(mayLabelPausedCopy(element, 22.6)).toBe(true);
    expect(presentedFrameBasis(element)).toBe('element-time');
  });

  it('takes a standing element at its frame, then holds a seek until the decoder presents the target', () => {
    const v = fakeVideo(20.5);
    trackPresentedFrames(v.element);
    expect(presentedFrameProof(v.element, 20.5)).toBe('proven');
    v.seek(22.6); v.seeked(); // 'seeked' without a presented frame: the 4K case
    expect(presentedFrameProof(v.element, 22.6)).toBe('contradicted');
    expect(mayLabelPausedCopy(v.element, 22.6)).toBe(false);
    // The element shows another picture than its currentTime: no copy may carry any label.
    expect(mayLabelPausedCopy(v.element, 20.5)).toBe(false);
    v.present(22.6);
    expect(presentedFrameProof(v.element, 22.6)).toBe('proven');
    expect(presentedFrameProof(v.element, 22.62)).toBe('proven'); // same frame on the 30 fps grid
    expect(mayLabelPausedCopy(v.element, 22.6)).toBe(true);
    expect(presentedFrameBasis(v.element)).toBe('presented-frame');
  });

  it('leaves playing elements and running exports alone', () => {
    const v = fakeVideo(20.5);
    trackPresentedFrames(v.element);
    v.seek(22.6);
    v.video.paused = false;
    expect(presentedFrameProof(v.element, 22.6)).toBe('unknown');
    v.video.paused = true;
    suspendPresentedFrameProof(true);
    expect(presentedFrameProof(v.element, 22.6)).toBe('unknown');
    expect(mayLabelPausedCopy(v.element, 22.6)).toBe(true);
  });

  it('drops the proof, with a warning, when no frame report follows a seek', () => {
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const v = fakeVideo(20.5);
    trackPresentedFrames(v.element);
    v.seek(22.6); v.seeked();
    expect(presentedFrameProof(v.element, 22.6)).toBe('contradicted');
    now += PRESENTED_FRAME_REPORT_TIMEOUT_MS + 10;
    expect(presentedFrameProof(v.element, 22.6)).toBe('unknown');
    expect(presentedFrameBasis(v.element)).toBe('element-time');
  });

  it('maps a presented frame to the times it stands for', () => {
    const { element } = fakeVideo(0);
    expect(presentedFrameCovers(element, 22.6, 22.6)).toBe(true);
    expect(presentedFrameCovers(element, 22.6, 22.64)).toBe(false); // next frame
    expect(presentedFrameCovers(element, 20.5, 22.6)).toBe(false);
    expect(presentedFrameCovers({}, 22.6, 22.65)).toBe(true); // unknown rate: lenient, seconds still differ
    expect(presentedFrameCovers({}, 20.5, 22.6)).toBe(false);
  });
});

describe('scrub cache copies of a paused seek', () => {
  let copy: ReturnType<typeof vi.fn>;
  let cache: LastFrameCache;
  beforeEach(() => {
    copy = vi.fn();
    const g = globalThis as { GPUTextureUsage?: Record<string, number> };
    g.GPUTextureUsage ??= { TEXTURE_BINDING: 4, COPY_DST: 2, RENDER_ATTACHMENT: 16 };
    const device = {
      limits: { maxTextureDimension2D: 8192 },
      createTexture: () => ({ createView: () => ({}), destroy: vi.fn() }),
      queue: { copyExternalImageToTexture: copy },
    } as unknown as GPUDevice;
    cache = new LastFrameCache(device);
  });

  it('does not store the old picture as the target frame, and does once the target is presented', () => {
    const v = fakeVideo(20.5);
    trackPresentedFrames(v.element);
    v.seek(22.6); v.seeked();
    expect(cache.captureVideoFrameAtTime(v.element, 22.6, 'clip')).toBe(false);
    expect(cache.captureVideoFrame(v.element, 'clip')).toBe(false);
    expect(copy).not.toHaveBeenCalled();
    v.present(22.6);
    expect(cache.captureVideoFrameAtTime(v.element, 22.6, 'clip')).toBe(true);
    expect(cache.getLastFrameNearTime(v.element, 22.6, 0.05, 'clip')?.mediaTime).toBe(22.6);
  });
});
