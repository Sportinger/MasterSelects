import { describe, expect, it, vi } from 'vitest';
import type { Layer, LayerRenderData } from '../../src/engine/core/types';
import type { NestedCompositionData } from '../../src/types/layers';
import type { TextureManager } from '../../src/engine/texture/TextureManager';
import type { ScenePlaneLayer } from '../../src/engine/scene/types';
import { collectScene3DLayers } from '../../src/engine/scene/SceneLayerCollector';
import {
  buildPlaneModelMatrix,
  buildPlaneUniformData,
  composeSourceRectUv,
} from '../../src/engine/native3d/sceneRenderer/planeUniforms';
import {
  preRenderSceneNestedCompositions,
  sceneNestedShareKey,
} from '../../src/engine/render/nestedComp/sceneNestedCompositions';
import { NestedLayerCollector } from '../../src/engine/render/nestedComp/NestedLayerCollector';
import { planeSurfaceMaterial } from '../../src/engine/native3d/pathtrace/scene/ptSceneMaterials';
import { parseSourceRect, resolveRenderSourceRect } from '../../src/utils/sourceRect';

function nested(overrides: Partial<NestedCompositionData> = {}): NestedCompositionData {
  return {
    compositionId: 'comp-noise',
    layers: [],
    width: 3840,
    height: 2160,
    frameRate: 25,
    currentTime: 1.2,
    ...overrides,
  };
}

function compositionLayer(id: string, overrides: Partial<Layer> = {}, nc = nested()): Layer {
  return {
    id,
    name: id,
    sourceClipId: `clip-${id}`,
    visible: true,
    opacity: 1,
    blendMode: 'normal',
    source: { type: 'image', mediaTime: nc.currentTime, nestedComposition: nc },
    effects: [],
    position: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1 },
    rotation: { x: 0, y: 0, z: 0 },
    is3D: true,
    ...overrides,
  };
}

function renderData(layer: Layer, textureView: GPUTextureView | null = null): LayerRenderData {
  const nc = layer.source?.nestedComposition;
  return {
    layer,
    isVideo: false,
    externalTexture: null,
    textureView,
    sourceWidth: nc?.width ?? 1920,
    sourceHeight: nc?.height ?? 1080,
  };
}

describe('source rect authoring', () => {
  it('accepts a region inside the source and clears null or the whole source', () => {
    expect(parseSourceRect({ x: 0.25, y: 0.5, width: 0.25, height: 0.25 }))
      .toEqual({ ok: true, rect: { x: 0.25, y: 0.5, width: 0.25, height: 0.25 } });
    expect(parseSourceRect(null)).toEqual({ ok: true, rect: undefined });
    expect(parseSourceRect({ x: 0, y: 0, width: 1, height: 1 })).toEqual({ ok: true, rect: undefined });
  });

  it.each([
    [{ x: 0.8, y: 0, width: 0.3, height: 0.5 }, 'x + width <= 1'],
    [{ x: -0.1, y: 0, width: 0.3, height: 0.5 }, '>= 0'],
    [{ x: 0, y: 0, width: 0, height: 0.5 }, 'at least'],
    [{ x: 0, y: 0, width: '0.5', height: 0.5 }, 'sourceRect.width'],
    [[0, 0, 1, 1], 'must be an object'],
  ])('rejects %j instead of clamping it', (value, message) => {
    const result = parseSourceRect(value);
    expect(result.ok).toBe(false);
    expect(result.ok ? '' : result.error).toContain(message);
  });

  it('reports a stored region that cannot be rendered', () => {
    expect(resolveRenderSourceRect({ x: 0, y: 0, width: Number.NaN, height: 1 })).toEqual({ rect: undefined, invalid: true });
    expect(resolveRenderSourceRect({ x: 0.9, y: 0, width: 0.5, height: 1 }))
      .toEqual({ rect: { x: 0.9, y: 0, width: expect.closeTo(0.1, 6), height: 1 }, invalid: false });
  });
});

describe('3D nested-composition planes share one child render per frame', () => {
  it('keys planes by composition frame and never shares partial transition layers', () => {
    expect(sceneNestedShareKey(nested({ currentTime: 1.2 }))).toBe(sceneNestedShareKey(nested({ currentTime: 1.2 + 0.01 })));
    expect(sceneNestedShareKey(nested({ currentTime: 1.2 }))).not.toBe(sceneNestedShareKey(nested({ currentTime: 1.28 })));
    expect(sceneNestedShareKey(nested({ compositionId: 'other' }))).not.toBe(sceneNestedShareKey(nested()));
    expect(sceneNestedShareKey(nested({ partial: true }))).toBeNull();
  });

  it('renders the child once for eight cropped planes and hands every plane the same frame', () => {
    const view = { label: 'noise-frame' } as unknown as GPUTextureView;
    const entries = Array.from({ length: 8 }, (_, index) => renderData(compositionLayer(`tv-${index}`, {
      sourceRect: { x: (index % 4) * 0.25, y: Math.floor(index / 4) * 0.5, width: 0.25, height: 0.5 },
    })));
    const render = vi.fn(() => view);

    const result = preRenderSceneNestedCompositions(entries, render);

    expect(render).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenCalledWith(entries[0], entries[0].layer.source!.nestedComposition);
    expect(result).toEqual({ rendered: 1, shared: 7, failed: [] });
    expect(entries.every((entry) => entry.textureView === view)).toBe(true);
  });

  it('reports planes whose composition frame is not ready and skips 2D composition layers', () => {
    const flat = renderData(compositionLayer('flat', { is3D: false }));
    const pending = renderData(compositionLayer('pending', {}, nested({ compositionId: 'pending-comp' })));
    const render = vi.fn(() => null);

    const result = preRenderSceneNestedCompositions([flat, pending], render);

    expect(render).toHaveBeenCalledTimes(1);
    expect(result.failed).toEqual([pending]);
    expect(flat.textureView).toBeNull();
  });
});

describe('scene collection of composition planes', () => {
  it('samples the rendered composition frame and keeps the authored source region', () => {
    const view = {} as GPUTextureView;
    const data = renderData(compositionLayer('tv', {
      sourceRect: { x: 0.25, y: 0.5, width: 0.25, height: 0.25 },
    }), view);

    const [plane] = collectScene3DLayers([data], { width: 1920, height: 1080 }) as ScenePlaneLayer[];

    expect(plane).toEqual(expect.objectContaining({
      kind: 'plane',
      clipId: 'clip-tv',
      textureView: view,
      alphaMode: 'straight',
      castsDepth: false,
      sourceWidth: 3840,
      sourceHeight: 2160,
      sourceRect: { x: 0.25, y: 0.5, width: 0.25, height: 0.25 },
    }));
  });

  it('leaves out a composition plane without a rendered frame instead of failing the scene', () => {
    const data = renderData(compositionLayer('missing'));
    expect(collectScene3DLayers([data], { width: 1920, height: 1080 })).toEqual([]);
  });
});

describe('plane geometry and sampling of a source region', () => {
  const camera = { viewport: { width: 1920, height: 1080 }, referenceSize: { width: 1920, height: 1080 } };
  const identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const plane = (sourceRect?: ScenePlaneLayer['sourceRect']): ScenePlaneLayer => ({
    kind: 'plane', layerId: 'tv', clipId: 'tv', opacity: 1, blendMode: 'normal',
    sourceWidth: 3840, sourceHeight: 2160, worldMatrix: identity, sourceRect,
  });

  it('shrinks the plane to the region at the source pixel density', () => {
    const full = buildPlaneModelMatrix(plane(), camera);
    // An 800 x 600 px television region of the 3840 x 2160 composition.
    const tv = buildPlaneModelMatrix(plane({ x: 0.1, y: 0.2, width: 800 / 3840, height: 600 / 2160 }), camera);

    expect(tv[0] / full[0]).toBeCloseTo(800 / 3840, 6);
    expect(tv[5] / full[5]).toBeCloseTo(600 / 2160, 6);
    expect(tv[0] / tv[5]).toBeCloseTo(800 / 600, 6);
  });

  it('restricts the sampled UVs and the surface UV transform to the region', () => {
    expect(composeSourceRectUv([1, 1, 0, 0], { x: 0.25, y: 0.5, width: 0.5, height: 0.25 }))
      .toEqual([0.5, 0.25, 0.25, 0.5]);
    // A surface tiling (scale 2, offset 0.1) acts inside the region.
    expect(composeSourceRectUv([2, 2, 0.1, 0.1], { x: 0.5, y: 0, width: 0.5, height: 1 }))
      .toEqual([1, 2, 0.55, 0.1]);
    const uniforms = buildPlaneUniformData(identity, 1, false, false, false, undefined, { x: 0.25, y: 0.5, width: 0.5, height: 0.25 });
    expect(Array.from(uniforms.slice(20, 24))).toEqual([0.5, 0.25, 0.25, 0.5]);
  });

  it('gives the path tracer the region as the texture sub-rectangle', () => {
    expect(planeSurfaceMaterial(plane({ x: 0.25, y: 0.5, width: 0.5, height: 0.25 }), 3).textureRect)
      .toEqual([0.25, 0.5, 0.75, 0.75]);
    expect(planeSurfaceMaterial(plane(), 3).textureRect).toEqual([0, 0, 1, 1]);
  });
});

describe('3D sub-compositions inside a nested composition', () => {
  it('submits one shared frame ahead of the nested scene and keeps 2D sub-compositions on the batch encoder', () => {
    const submitted: unknown[] = [];
    const dedicated = { finish: vi.fn(() => 'dedicated-buffer') };
    const device = {
      createCommandEncoder: vi.fn(() => dedicated),
      queue: { submit: vi.fn((buffers: unknown[]) => submitted.push(...buffers)) },
    } as unknown as GPUDevice;
    const outer = { label: 'outer' } as unknown as GPUCommandEncoder;
    const sampler = {} as GPUSampler;
    const preRender = vi.fn((compositionId: string) => ({ compositionId }) as unknown as GPUTextureView);
    const collector = new NestedLayerCollector({} as TextureManager, null, null, preRender, device);
    const layers = [
      compositionLayer('tv-a'),
      compositionLayer('tv-b'),
      compositionLayer('flat', { is3D: false }, nested({ compositionId: 'flat-comp' })),
    ];

    const result = collector.collect(layers, outer, sampler, 0, false, 'preview');

    const encoders = preRender.mock.calls.map((call) => call[4]);
    expect(preRender).toHaveBeenCalledTimes(2);
    expect(encoders).toContain(dedicated);
    expect(encoders).toContain(outer);
    expect(submitted).toEqual(['dedicated-buffer']);
    const views = new Map(result.map((entry) => [entry.layer.id, entry.textureView]));
    expect(views.get('tv-a')).toBe(views.get('tv-b'));
    expect(views.get('tv-a')).toEqual({ compositionId: 'comp-noise' });
    expect(views.get('flat')).toEqual({ compositionId: 'flat-comp' });
  });
});
