import { identifyVideoFrames } from '../engine/render/surfaceVideoFrame';
import { getPlayheadPosition } from '../services/layerBuilder';
import { frameAt } from '../services/collab/stage/stageProtocol';
import { onFrameRendered } from '../services/render/renderedFrames';
import { videoLag } from '../services/collab/stage/videoLag';
import { renderHostPort } from '../services/render/renderHostPort';
import { useTimelineStore } from '../stores/timeline';

const WAIT_MS = 1500;

/**
 * Which timeline frame the drawn picture shows. The playhead may already be further while a decoder still delivers;
 * the number sent with a picture has to name the picture, not the wish.
 */
export class ShownFrame {
  private lag = 0; private time = 0; private reading = false; private newer = false; private missing = false; private since = Date.now();
  private drawn = { lag: 0, time: 0 };
  /** The drawn picture, kept together with its number. */
  readonly canvas = document.createElement('canvas');
  private readonly context = this.canvas.getContext('2d', { alpha: false })!;
  constructor() {
    onFrameRendered(() => this.read());
    // Standing still, the picture has to be the one the host sees, made the same way.
    useTimelineStore.subscribe(state => state.isPlaying, identifyVideoFrames);
  }
  frame(rate: number): number { return Math.max(0, frameAt(this.drawn.time, rate) - Math.round(this.drawn.lag * rate)); }
  /** Every video shows the picture that belongs to the playhead. */
  exact(rate: number): boolean { return !this.missing && Math.abs(this.lag * rate) < 1; }

  private read(): void {
    const lag = videoLag(), now = Date.now();
    // A black gap while a decoder starts is no picture of this frame; after a while it is what there is.
    if (lag !== null) this.since = now; else if (now - this.since < WAIT_MS) { this.missing = true; return; }
    this.missing = lag === null; this.lag = lag ?? 0; this.time = getPlayheadPosition(useTimelineStore.getState().playheadPosition);
    void this.copy();
  }
  /** Read from the GPU: copying the preview canvas can give the picture before this one. */
  private async copy(): Promise<void> {
    if (this.reading) { this.newer = true; return; }
    this.reading = true;
    try {
      do {
        this.newer = false;
        const { lag, time, canvas } = this, { width, height } = renderHostPort.getOutputDimensions(), pixels = await renderHostPort.readPixels();
        if (!pixels || pixels.length !== width * height * 4) continue;
        if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
        this.context.putImageData(new ImageData(pixels as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0); this.drawn = { lag, time };
      } while (this.newer);
    } catch { /* The device was lost; the next drawn picture is read again. */ } finally { this.reading = false; }
  }
}
