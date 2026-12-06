import { describe, expect, it, vi } from 'vitest';
import { LayerEffectTargetPool, resolveLayerEffectSize } from '../../src/engine/render/layerEffectTargets';

// Solids reach the compositor as canvas sources; an own size marks the canvas.
const solid = { source: { type: 'text' as const, textCanvas: { dataset: { masterselectsSolidSize: '768x576' } } as unknown as HTMLCanvasElement } };

describe('layer effect targets', () => {
  it('runs a sized solid at its own pixels, scaled like the preview', () => {
    expect(resolveLayerEffectSize(solid, 768, 576, 3840, 2160, 3840, 2160)).toEqual({ width: 768, height: 576 });
    // Half preview of a 4K composition: half the pixels of the solid.
    expect(resolveLayerEffectSize(solid, 768, 576, 1920, 1080, 3840, 2160)).toEqual({ width: 384, height: 288 });
  });

  it('keeps the shared composition-sized targets for composition-sized solids and other layers', () => {
    expect(resolveLayerEffectSize(solid, 3840, 2160, 3840, 2160, 3840, 2160)).toBeNull();
    expect(resolveLayerEffectSize(solid, 3840, 2160, 1920, 1080, 3840, 2160)).toBeNull();
    expect(resolveLayerEffectSize({ source: { type: 'image' } } as never, 768, 576, 3840, 2160, 3840, 2160)).toBeNull();
    // A text clip (or a composition-sized solid) has an unmarked canvas.
    expect(resolveLayerEffectSize({ source: { type: 'text', textCanvas: { dataset: {} } } } as never, 768, 576, 3840, 2160, 3840, 2160)).toBeNull();
    expect(resolveLayerEffectSize(solid, 0, 576, 3840, 2160, 3840, 2160)).toBeNull();
  });

  it('stays inside the GPU texture limit with the aspect kept', () => {
    expect(resolveLayerEffectSize(solid, 16000, 8000, 3840, 2160, 3840, 2160, 8192)).toEqual({ width: 8192, height: 4096 });
  });

  it('reuses a layer target of the same size and frees idle or resized ones', () => {
    vi.stubGlobal('GPUTextureUsage', { RENDER_ATTACHMENT: 16, TEXTURE_BINDING: 4, COPY_SRC: 1, STORAGE_BINDING: 8 });
    const destroyed: string[] = [];
    let created = 0;
    const device = {
      createTexture: vi.fn((descriptor: GPUTextureDescriptor) => {
        const id = `${descriptor.label}#${created++}`;
        return { createView: () => ({ id }), destroy: () => destroyed.push(id) };
      }),
    } as unknown as GPUDevice;
    const pool = new LayerEffectTargetPool();
    const first = pool.acquire(device, 'tv1', { width: 768, height: 576 }, 0);
    expect(pool.acquire(device, 'tv1', { width: 768, height: 576 }, 100)).toBe(first);
    const resized = pool.acquire(device, 'tv1', { width: 384, height: 288 }, 200);
    expect(resized).not.toBe(first);
    expect(destroyed).toHaveLength(2);
    pool.prune(1000);
    expect(pool.size).toBe(1);
    pool.prune(5000);
    expect(pool.size).toBe(0);
    expect(destroyed).toHaveLength(4);
    vi.unstubAllGlobals();
  });
});
