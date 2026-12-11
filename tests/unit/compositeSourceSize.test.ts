import { describe, expect, it } from 'vitest';
import { resolveCachedScrubFrameSize, resolveCompositeSourceSize } from '../../src/engine/render/compositeSourceSize';
import type { Layer } from '../../src/types/layers';
import { markCanvasDisplaySize } from '../../src/utils/canvasDisplaySize';

function data(source: Partial<NonNullable<Layer['source']>> | null, sourceWidth: number, sourceHeight: number) {
  return { layer: { source } as Layer, sourceWidth, sourceHeight };
}

const reference = { width: 352, height: 224 };

describe('resolveCompositeSourceSize', () => {
  it('rejects a 0x0 collected size so the compositor never computes a NaN aspect (NESTED_SMALL_COMP_PREVIEW)', () => {
    expect(resolveCompositeSourceSize(data({ type: 'video' }, 0, 0), reference, false)).toBeNull();
    expect(resolveCompositeSourceSize(data({ type: 'video' }, Number.NaN, 224), reference, false)).toBeNull();
  });

  it('prefers valid intrinsic metadata and ignores invalid intrinsic values', () => {
    expect(resolveCompositeSourceSize(data({ type: 'video', intrinsicWidth: 1920, intrinsicHeight: 1080 }, 960, 540), reference, false))
      .toEqual({ width: 1920, height: 1080 });
    expect(resolveCompositeSourceSize(data({ type: 'video', intrinsicWidth: 0, intrinsicHeight: Number.NaN }, 352, 224), reference, false))
      .toEqual({ width: 352, height: 224 });
  });

  it('uses the rendered size of canvas-backed sources and the reference size for adjustment layers', () => {
    const canvasElement = document.createElement('canvas');
    expect(resolveCompositeSourceSize(data({ type: 'video', canvasElement, intrinsicWidth: 1920, intrinsicHeight: 1080 }, 1080, 1920), reference, false))
      .toEqual({ width: 1080, height: 1920 });
    expect(resolveCompositeSourceSize(data({ type: 'motion-adjustment' }, 0, 0), reference, true)).toEqual(reference);
  });
});

describe('resolveCachedScrubFrameSize', () => {
  const layer = (source: Partial<NonNullable<Layer['source']>> | null) => ({ source } as Layer);
  it('prefers the element size, then the layer intrinsic size, then the cached texture size', () => {
    expect(resolveCachedScrubFrameSize({ videoWidth: 1920, videoHeight: 1080 }, layer({ type: 'video', intrinsicWidth: 1280, intrinsicHeight: 720 }), { width: 960, height: 540 }))
      .toEqual({ width: 1920, height: 1080 });
    expect(resolveCachedScrubFrameSize({ videoWidth: 0, videoHeight: 0 }, layer({ type: 'video', intrinsicWidth: 1280, intrinsicHeight: 720 }), { width: 960, height: 540 }))
      .toEqual({ width: 1280, height: 720 });
    expect(resolveCachedScrubFrameSize({ videoWidth: 0, videoHeight: 0 }, layer({ type: 'video' }), { width: 960, height: 540 }))
      .toEqual({ width: 960, height: 540 });
  });
  it('places a downscaled cached texture with the source size recorded at capture, not the texture size', () => {
    // 1080p frame cached at the 960 px cache dimension; nested layers carry no intrinsic size.
    expect(resolveCachedScrubFrameSize({ videoWidth: 0, videoHeight: 0 }, layer({ type: 'video' }),
      { width: 960, height: 540, sourceWidth: 1920, sourceHeight: 1080 })).toEqual({ width: 1920, height: 1080 });
    expect(resolveCachedScrubFrameSize({ videoWidth: 0, videoHeight: 0 }, layer({ type: 'video', intrinsicWidth: 3840, intrinsicHeight: 2160 }),
      { width: 960, height: 540, sourceWidth: 1920, sourceHeight: 1080 })).toEqual({ width: 3840, height: 2160 });
  });
  it('returns null only when no positive size exists at all', () => {
    expect(resolveCachedScrubFrameSize({ videoWidth: 0, videoHeight: 0 }, layer({ type: 'video', intrinsicWidth: 0 }), { width: 0, height: 540 })).toBeNull();
    expect(resolveCachedScrubFrameSize({ videoWidth: 0, videoHeight: 0 }, null, null)).toBeNull();
  });

  it('X23: places a generated canvas drawn below its display size (transition overlay) at that display size', () => {
    const textCanvas = document.createElement('canvas');
    textCanvas.width = 960;
    textCanvas.height = 540;
    markCanvasDisplaySize(textCanvas, { width: 1920, height: 1080 });
    expect(resolveCompositeSourceSize(data({ type: 'text', textCanvas }, 960, 540), reference, false))
      .toEqual({ width: 1920, height: 1080 });
    // Without the mark the canvas is placed at its pixel size, as before.
    markCanvasDisplaySize(textCanvas, undefined);
    expect(resolveCompositeSourceSize(data({ type: 'text', textCanvas }, 960, 540), reference, false))
      .toEqual({ width: 960, height: 540 });
  });
});

