import { describe, expect, it } from 'vitest';

import { resolvePreviewCanvasBacking } from '../../src/components/preview/previewCanvasBacking';

const UHD = { width: 3840, height: 2160 };

describe('preview canvas backing on Linux software presentation', () => {
  it('backs a small panel of a 4K composition at its shown size instead of 4K', () => {
    expect(resolvePreviewCanvasBacking(UHD, { width: 478, height: 268 }, 1, true)).toEqual({ width: 480, height: 270 });
  });

  it('counts the device pixel ratio up to 2 and the view zoom, in eighth steps of the render size', () => {
    expect(resolvePreviewCanvasBacking(UHD, { width: 900, height: 506 }, 2, true)).toEqual({ width: 1920, height: 1080 });
    expect(resolvePreviewCanvasBacking(UHD, { width: 900, height: 506 }, 3, true)).toEqual({ width: 1920, height: 1080 });
    expect(resolvePreviewCanvasBacking(UHD, { width: 1000, height: 562 }, 1, true)).toEqual({ width: 1440, height: 810 });
    // Small changes (zoom steps, a panel resize by a few pixels) keep the same backing.
    expect(resolvePreviewCanvasBacking(UHD, { width: 1010, height: 568 }, 1, true)).toEqual({ width: 1440, height: 810 });
  });

  it('never exceeds the render size and leaves native presentation untouched', () => {
    expect(resolvePreviewCanvasBacking({ width: 1920, height: 1080 }, { width: 1800, height: 1012 }, 2, true))
      .toEqual({ width: 1920, height: 1080 });
    expect(resolvePreviewCanvasBacking(UHD, { width: 478, height: 268 }, 1, false)).toEqual(UHD);
    expect(resolvePreviewCanvasBacking(UHD, { width: 0, height: 0 }, 1, true)).toEqual(UHD);
  });
});
