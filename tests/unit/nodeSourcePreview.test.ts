import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sourcePreview, withoutPicturePreview } from '../../src/services/nodePreview/sourcePreview';
import { explainEmptyRender } from '../../src/services/nodePreview/previewSources';
import { NO_RENDERED_OUTPUT, nodePreviewTextureTap } from '../../src/services/nodePreview/NodePreviewTextureTap';
import { releaseAllLazyTimelineImageElements } from '../../src/services/timeline/lazyImageElements';
import type { PreviewRequest } from '../../src/services/nodePreview/previewTypes';
import type { TimelineClip } from '../../src/types/timeline';

const request = (time = 1) => ({ key: 'k', revision: '1', clipId: 'clip', time, width: 160, height: 90,
  interval: 100, priority: 0, node: {} }) as PreviewRequest;
const clip = (source: Record<string, unknown>, extra: Partial<TimelineClip> = {}) => ({ id: 'clip', trackId: 'v1', name: 'clip',
  startTime: 0, duration: 5, inPoint: 0, outPoint: 5, effects: [], source, ...extra }) as unknown as TimelineClip;

let outcome: 'load' | 'error';
beforeEach(() => {
  outcome = 'load';
  vi.stubGlobal('Image', class {
    onload?: () => void; onerror?: () => void; complete = false; naturalWidth = 0; naturalHeight = 0;
    set src(_url: string) {
      queueMicrotask(() => {
        if (outcome === 'error') { this.onerror?.(); return; }
        Object.assign(this, { complete: true, naturalWidth: 400, naturalHeight: 200 }); this.onload?.();
      });
    }
    removeAttribute() {}
  });
  vi.stubGlobal('createImageBitmap', vi.fn(async (input: unknown, options: object) => ({ input, ...options })));
});
afterEach(() => { releaseAllLazyTimelineImageElements(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('source card previews', () => {
  it('shows a still that only has a URL through the shared lazy image', async () => {
    const frame = await sourcePreview(request(), clip({ type: 'image', imageUrl: 'blob:still' }), 1);
    expect(frame).toMatchObject({ status: 'live', label: 'Source', aspectRatio: 2, bitmap: { resizeWidth: 160, resizeHeight: 80 } });
  });

  it('says why a still has no picture', async () => {
    outcome = 'error';
    expect(await sourcePreview(request(), clip({ type: 'image', imageUrl: 'blob:broken' }), 1)).toMatchObject({ status: 'missing', label: 'Image could not be decoded' });
    releaseAllLazyTimelineImageElements();
    expect(await sourcePreview(request(), clip({ type: 'image' }), 1)).toMatchObject({ status: 'missing', label: 'Image file unavailable' });
  });

  it('draws solids from their canvas', async () => {
    const textCanvas = Object.assign(document.createElement('canvas'), { width: 320, height: 180 });
    expect(await sourcePreview(request(), clip({ type: 'solid', textCanvas }), 1)).toMatchObject({ status: 'live', bitmap: { input: textCanvas } });
  });

  it('taps the rendered layer for compositions and explains an empty one', async () => {
    const tap = vi.spyOn(nodePreviewTextureTap, 'request').mockImplementation(async (_stage, value) => (
      { key: value.key, revision: value.revision, time: value.time, status: 'missing', label: NO_RENDERED_OUTPUT }));
    const composition = clip({ type: 'video' }, { isComposition: true });
    const frame = await sourcePreview(request(), composition, 1);
    expect(explainEmptyRender(frame, request(1), composition).label).toBe(NO_RENDERED_OUTPUT);
    expect(explainEmptyRender(frame, request(9), composition).label).toBe('Playhead is outside this clip');
    expect(tap).toHaveBeenCalledWith('source:clip', expect.anything());
  });

  it('tells that a camera has no picture instead of waiting for one', async () => {
    const tap = vi.spyOn(nodePreviewTextureTap, 'request');
    expect(await sourcePreview(request(), clip({ type: 'camera' }), 1)).toMatchObject({ status: 'missing', label: 'A camera has no picture' });
    expect(withoutPicturePreview(request(), clip({ type: 'camera' }))?.label).toBe('A camera has no picture');
    expect(tap).not.toHaveBeenCalled();
  });
});
