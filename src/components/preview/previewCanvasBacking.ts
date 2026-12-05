import { prefersSoftwarePreviewPresentation } from '../../utils/canvasPlatform';

interface Size {
  width: number;
  height: number;
}

/** Device pixel ratio counted for the backing store of a software-presented preview. */
export const PREVIEW_BACKING_MAX_DEVICE_PIXEL_RATIO = 2;
/** The backing scale moves in these steps, so zooming and panel resizes rarely resize the canvas. */
export const PREVIEW_BACKING_SCALE_STEP = 1 / 8;

/**
 * Backing-store size of a preview canvas.
 *
 * Linux software presentation reads every presented frame back from the GPU and paints it on the
 * main thread, so its cost follows the backing size. Backed at composition size, a 4K panel shown
 * 900 px wide read back and painted 33 MB per frame. There the backing follows the size the canvas
 * is shown at (CSS size times view zoom times device pixel ratio, the ratio capped at 2), rounded
 * up to steps of an eighth of the render size and never above it. Native GPU presentation keeps
 * the render size: the compositor scales it for free.
 */
export function resolvePreviewCanvasBacking(
  render: Size,
  displayed: Size,
  devicePixelRatio: number,
  softwarePresentation: boolean = prefersSoftwarePreviewPresentation(),
): Size {
  if (!softwarePresentation || render.width <= 0 || render.height <= 0) return render;
  const ratio = Math.min(PREVIEW_BACKING_MAX_DEVICE_PIXEL_RATIO, Math.max(1, Number.isFinite(devicePixelRatio) ? devicePixelRatio : 1));
  const scale = Math.max(displayed.width * ratio / render.width, displayed.height * ratio / render.height);
  if (!(scale > 0) || scale >= 1) return render;
  const stepped = Math.min(1, Math.ceil(scale / PREVIEW_BACKING_SCALE_STEP) * PREVIEW_BACKING_SCALE_STEP);
  return {
    width: Math.max(1, Math.round(render.width * stepped)),
    height: Math.max(1, Math.round(render.height * stepped)),
  };
}

export function currentDevicePixelRatio(): number {
  return typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
}
