import { renderHostPort } from '../../render/renderHostPort';
import { nextPreviewFrame, type PreviewFrameWait } from '../hiddenTabRender';

export async function ensureRenderForDiagnostics(): Promise<{
  requested: boolean;
  waitedMs: number;
  /** How the fresh frame came: an animation frame, a direct render in a hidden tab, or neither. */
  frame: PreviewFrameWait;
}> {
  const startedAt = performance.now();
  renderHostPort.requestRender();

  // Give the render loop a short window to submit at least one fresh frame. A hidden tab gets
  // its frame rendered directly, because the browser pauses animation frames there.
  let frame = await nextPreviewFrame(80);
  if (frame === 'animation-frame') frame = await nextPreviewFrame(80);

  return {
    requested: true,
    waitedMs: Math.round(performance.now() - startedAt),
    frame,
  };
}
