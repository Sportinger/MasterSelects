// Frame captures in a hidden editor tab. The browser pauses requestAnimationFrame there, so the
// render loop draws nothing, and a capture that waits for an animation frame never finishes.
// Agents usually drive a tab in the background, so captures render directly instead and say so.
import { renderHostPort } from '../render/renderHostPort';

export const HIDDEN_TAB_NOT_RENDERING =
  'The editor tab is not visible, so the preview is not rendering, and this render host cannot draw a frame '
  + 'outside its own loop. Bring the editor tab to the front, or use a separate browser window for it, and try again.';

export type PreviewFrameWait = 'animation-frame' | 'rendered-directly' | 'not-rendered' | 'timed-out';

export function isEditorTabHidden(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden';
}

/** Draws one frame now when the tab is hidden; null when the tab is visible and the loop runs. */
export function renderDirectlyIfHidden(): boolean | null {
  if (!isEditorTabHidden()) return null;
  try {
    return renderHostPort.renderFrameNow?.() === true;
  } catch {
    return false;
  }
}

/**
 * Waits for the next presented frame. In a hidden tab it renders one directly instead of waiting
 * for an animation frame that never comes; in a visible tab it waits at most `timeoutMs`.
 */
export function nextPreviewFrame(timeoutMs = 100): Promise<PreviewFrameWait> {
  const direct = renderDirectlyIfHidden();
  if (direct !== null) return Promise.resolve(direct ? 'rendered-directly' : 'not-rendered');
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve('timed-out'), timeoutMs);
    if (typeof requestAnimationFrame !== 'function') return;
    requestAnimationFrame(() => {
      clearTimeout(timer);
      resolve('animation-frame');
    });
  });
}
