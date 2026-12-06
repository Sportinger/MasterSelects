// Effect targets in a layer's own resolution.
//
// Layer effects normally run in the composition-sized effect targets: a source is stretched over the
// whole target, processed there and composited back with its own aspect. A solid with its own pixel
// size (solidSize, e.g. PAL 768×576 for a CRT screen) runs its effects at that size instead, scaled
// like the preview: a 768×576 solid costs about 1/19 of a 4K one, and effects that count pixels or
// lines (Analog Signal Lab: 576 lines) count them against the layer at every displayed size.

import type { Layer } from '../../types/layers';
import { isSolidCanvasOwnSize } from '../../services/timeline/solidClipSize';

export interface LayerEffectSize {
  width: number;
  height: number;
}

export interface LayerEffectTargetSet extends LayerEffectSize {
  ping: GPUTexture;
  pong: GPUTexture;
  pingView: GPUTextureView;
  pongView: GPUTextureView;
}

const positive = (value: number) => Number.isFinite(value) && value > 0;

/**
 * Effect size of a layer, or null for the shared composition-sized targets. Only solids with an own
 * size opt in (their canvas is marked by markSolidCanvasOwnSize; solids reach the compositor as
 * canvas sources of type 'text'). Composition-sized solids and every other layer keep the shared
 * targets. The worker render host (a dev mode) gets bitmaps without the mark and keeps them too.
 */
export function resolveLayerEffectSize(
  layer: Pick<Layer, 'source'>,
  sourceWidth: number,
  sourceHeight: number,
  outputWidth: number,
  outputHeight: number,
  referenceWidth: number,
  referenceHeight: number,
  maxDimension = 8192,
): LayerEffectSize | null {
  if (!isSolidCanvasOwnSize(layer.source?.textCanvas)) return null;
  if (![sourceWidth, sourceHeight, outputWidth, outputHeight, referenceWidth, referenceHeight].every(positive)) return null;
  // Native pixels of the layer at the preview's render scale (Half preview: half the pixels).
  let width = Math.max(1, Math.round(sourceWidth * outputWidth / referenceWidth));
  let height = Math.max(1, Math.round(sourceHeight * outputHeight / referenceHeight));
  const overflow = Math.max(width, height) / Math.max(1, maxDimension);
  if (overflow > 1) {
    width = Math.max(1, Math.floor(width / overflow));
    height = Math.max(1, Math.floor(height / overflow));
  }
  return width === outputWidth && height === outputHeight ? null : { width, height };
}

interface PooledTargets extends LayerEffectTargetSet {
  device: GPUDevice;
  lastUsed: number;
}

/** Released when a layer has not used its targets for this long (it left the picture or changed size). */
const IDLE_RELEASE_MS = 2000;

/** Per-layer ping/pong effect targets, same format and usage as the shared effect targets. */
export class LayerEffectTargetPool {
  private readonly targets = new Map<string, PooledTargets>();

  acquire(device: GPUDevice, key: string, size: LayerEffectSize, now = performance.now()): LayerEffectTargetSet {
    const current = this.targets.get(key);
    if (current && current.device === device && current.width === size.width && current.height === size.height) {
      current.lastUsed = now;
      return current;
    }
    if (current) this.release(key, current);
    const create = (suffix: string) => device.createTexture({
      label: `layer-effect-${suffix}`,
      size: [size.width, size.height],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC | GPUTextureUsage.STORAGE_BINDING,
    });
    const ping = create('ping'), pong = create('pong');
    const entry: PooledTargets = { device, width: size.width, height: size.height, ping, pong,
      pingView: ping.createView(), pongView: pong.createView(), lastUsed: now };
    this.targets.set(key, entry);
    return entry;
  }

  /** Free targets no layer used recently. */
  prune(now = performance.now()): void {
    for (const [key, entry] of this.targets) {
      if (now - entry.lastUsed > IDLE_RELEASE_MS) this.release(key, entry);
    }
  }

  get size(): number {
    return this.targets.size;
  }

  destroy(): void {
    for (const [key, entry] of this.targets) this.release(key, entry);
  }

  private release(key: string, entry: PooledTargets): void {
    this.targets.delete(key);
    entry.ping.destroy();
    entry.pong.destroy();
  }
}
