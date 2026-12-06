import type { MathSceneDefinition, SolidClipSize, TextClipProperties, TimelineClip, TransitionOverlayClipDefinition } from '../../types';
import { markDynamicCanvasUpdated } from '../canvasVersion';
import { markSolidCanvasOwnSize } from './solidClipSize';
import { getTransitionOverlayCanvas } from '../layerBuilder/transitionOverlayCanvases';
import { mathSceneRenderer } from '../mathScene/MathSceneRenderer';
import { textRenderer } from '../textRenderer';
import { getCanvasSourceSize, getTextCanvasFrame, renderFramedTextCanvas } from '../text/textCanvasFrame';
import { redrawTextWhenFontLoads } from '../text/textFontRefresh';

export interface TimelineGeneratedCanvasDimensions {
  width?: number;
  height?: number;
}

export interface TimelineTextCanvasRuntime {
  canvas: HTMLCanvasElement;
  textProperties: TextClipProperties;
}

const DEFAULT_CANVAS_WIDTH = 1920;
const DEFAULT_CANVAS_HEIGHT = 1080;
const sharedImmutableTextCanvases = new WeakSet<HTMLCanvasElement>();

export function markTimelineTextCanvasRuntimeShared(canvas: HTMLCanvasElement): void {
  sharedImmutableTextCanvases.add(canvas);
}

function resolveCanvasDimensions(dimensions?: TimelineGeneratedCanvasDimensions): Required<TimelineGeneratedCanvasDimensions> {
  return {
    width: dimensions?.width || DEFAULT_CANVAS_WIDTH,
    height: dimensions?.height || DEFAULT_CANVAS_HEIGHT,
  };
}

export function getTimelineGeneratedCanvasRuntime(
  clip: Pick<TimelineClip, 'source'> | null | undefined,
): HTMLCanvasElement | null {
  return clip?.source?.textCanvas ?? null;
}

export function getTimelineGeneratedCanvasRuntimeDimensions(
  clip: Pick<TimelineClip, 'source'> | null | undefined,
  fallback?: TimelineGeneratedCanvasDimensions,
): Required<TimelineGeneratedCanvasDimensions> {
  const canvas = getTimelineGeneratedCanvasRuntime(clip);
  const size = canvas ? getCanvasSourceSize(canvas) : undefined;
  return resolveCanvasDimensions({
    width: size?.width ?? fallback?.width,
    height: size?.height ?? fallback?.height,
  });
}

function getReusableCanvas(
  currentCanvas: HTMLCanvasElement | null | undefined,
  dimensions?: TimelineGeneratedCanvasDimensions,
): HTMLCanvasElement {
  const { width, height } = resolveCanvasDimensions(dimensions);
  if (currentCanvas && currentCanvas.width === width && currentCanvas.height === height) {
    return currentCanvas;
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export function createTimelineMathSceneCanvasRuntime(params: {
  mathScene: MathSceneDefinition;
  duration: number;
  dimensions?: TimelineGeneratedCanvasDimensions;
}): HTMLCanvasElement {
  const { width, height } = resolveCanvasDimensions(params.dimensions);
  const canvas = mathSceneRenderer.createCanvas(width, height);
  mathSceneRenderer.render(params.mathScene, canvas, 0, params.duration);
  return canvas;
}

export async function createTimelineTextCanvasRuntime(params: {
  textProperties: TextClipProperties;
  dimensions?: TimelineGeneratedCanvasDimensions;
  /** Keep only the pixels the text covers (render-only rasters such as nested clips). */
  cropToContent?: boolean;
}): Promise<TimelineTextCanvasRuntime> {
  const { width, height } = resolveCanvasDimensions(params.dimensions);
  const [
    { textRenderer },
    { googleFontsService },
    { createTextBoundsFromRect, resolveTextBoxRect },
  ] = await Promise.all([
    import('../textRenderer'),
    import('../googleFontsService'),
    import('../textLayout'),
  ]);

  const textProperties = structuredClone(params.textProperties);
  if (textProperties.textBounds?.vertices?.length) {
    textProperties.boxEnabled = true;
  } else if (textProperties.boxEnabled) {
    const box = resolveTextBoxRect(textProperties, width, height);
    textProperties.textBounds = createTextBoundsFromRect(
      box,
      width,
      height,
      undefined,
      { clampToCanvas: false },
    );
  }

  await googleFontsService.loadFont(textProperties.fontFamily, textProperties.fontWeight);
  const canvas = textRenderer.createCanvas(width, height);
  if (params.cropToContent) {
    renderFramedTextCanvas(textProperties, canvas, width, height);
    return { canvas, textProperties };
  }
  canvas.width = width;
  canvas.height = height;
  textRenderer.render(textProperties, canvas);

  return { canvas, textProperties };
}

export function renderTimelineTextCanvasRuntime(params: {
  textProperties: TextClipProperties;
  currentCanvas?: HTMLCanvasElement | null;
  dimensions?: TimelineGeneratedCanvasDimensions;
}): HTMLCanvasElement {
  const canvas = drawTimelineTextCanvasRuntime(params);
  // Synchronous redraws (history, transitions, edits) cannot await a web font.
  redrawTextWhenFontLoads(canvas, params.textProperties, () => {
    drawTimelineTextCanvasRuntime({ ...params, currentCanvas: canvas });
  });
  return canvas;
}

function drawTimelineTextCanvasRuntime(params: {
  textProperties: TextClipProperties;
  currentCanvas?: HTMLCanvasElement | null;
  dimensions?: TimelineGeneratedCanvasDimensions;
}): HTMLCanvasElement {
  const { width, height } = resolveCanvasDimensions(params.dimensions);
  // A cropped raster keeps cropping when it is redrawn for the same source size.
  const frame = getTextCanvasFrame(params.currentCanvas);
  if (frame && frame.frameWidth === width && frame.frameHeight === height) {
    const target = sharedImmutableTextCanvases.has(params.currentCanvas!)
      ? textRenderer.createCanvas(width, height)
      : params.currentCanvas!;
    return renderFramedTextCanvas(params.textProperties, target, width, height);
  }
  const canvas = params.currentCanvas &&
    !sharedImmutableTextCanvases.has(params.currentCanvas) &&
    params.currentCanvas.width === width &&
    params.currentCanvas.height === height
    ? params.currentCanvas
    : textRenderer.createCanvas(width, height);

  // Keep the runtime contract explicit even when a renderer adapter returns a
  // default-sized canvas.
  canvas.width = width;
  canvas.height = height;
  textRenderer.render(params.textProperties, canvas);
  return canvas;
}

/** `size` is the solid's own size (clip.solidSize); without it the canvas has the composition `dimensions`. */
export function createTimelineSolidCanvasRuntime(params: {
  color: string;
  dimensions?: TimelineGeneratedCanvasDimensions;
  size?: SolidClipSize;
}): HTMLCanvasElement {
  const canvas = getReusableCanvas(null, params.size ?? params.dimensions);

  const context = canvas.getContext('2d');
  if (context) {
    context.fillStyle = params.color;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  markSolidCanvasOwnSize(canvas, params.size);
  markDynamicCanvasUpdated(canvas, 'solid');

  return canvas;
}

export function createTimelineTransitionOverlayCanvasRuntime(params: {
  overlay: TransitionOverlayClipDefinition;
  dimensions?: TimelineGeneratedCanvasDimensions;
}): HTMLCanvasElement {
  const canvas = getTransitionOverlayCanvas({
    pattern: params.overlay.pattern,
    color: params.overlay.color,
    centerX: 0.5,
    widthRatio: params.overlay.widthRatio,
    softness: params.overlay.softness,
    angle: params.overlay.angle,
    outputSize: resolveCanvasDimensions(params.dimensions),
  });

  if (canvas) return canvas;
  const fallback = getReusableCanvas(null, params.dimensions);
  markDynamicCanvasUpdated(fallback, 'transition-overlay');
  return fallback;
}

export function renderTimelineSolidCanvasRuntime(params: {
  color: string;
  currentCanvas?: HTMLCanvasElement | null;
  dimensions?: TimelineGeneratedCanvasDimensions;
  size?: SolidClipSize;
}): HTMLCanvasElement {
  const canvas = getReusableCanvas(params.currentCanvas, params.size ?? params.dimensions);
  markSolidCanvasOwnSize(canvas, params.size);
  const context = canvas.getContext('2d');
  if (context) {
    // Clear first: a (semi-)transparent color, as on Blank clips, must not keep the previous fill.
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = params.color;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  markDynamicCanvasUpdated(canvas, 'solid');
  return canvas;
}

export function renderTimelineMathSceneCanvasRuntime(params: {
  mathScene: MathSceneDefinition;
  currentCanvas?: HTMLCanvasElement | null;
  localTime: number;
  duration: number;
  dimensions?: TimelineGeneratedCanvasDimensions;
}): HTMLCanvasElement {
  const { width, height } = resolveCanvasDimensions(params.dimensions);
  const canvas = params.currentCanvas &&
    params.currentCanvas.width === width &&
    params.currentCanvas.height === height
    ? params.currentCanvas
    : mathSceneRenderer.createCanvas(width, height);

  mathSceneRenderer.render(params.mathScene, canvas, params.localTime, params.duration);
  return canvas;
}
