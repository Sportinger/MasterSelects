import { describe, expect, it } from 'vitest';
import { getDefaultParams } from '../../src/effects';
import { MESH_MORPH_PARAMS, resolveMeshMorph } from '../../src/effects/geometry/meshMorph';
import { buildMorphGeometry } from '../../src/engine/native3d/passes/meshPass/morphGeometry';
import { createPrimitiveGeometry } from '../../src/engine/native3d/passes/meshPass/primitiveGeometry';
import { collectScene3DLayers } from '../../src/engine/scene/SceneLayerCollector';
import { splitLayerEffects } from '../../src/engine/render/layerEffectStack';
import type { LayerRenderData } from '../../src/engine/core/types';

type Params = Record<string, number | boolean | string>;
const defaults = () => getDefaultParams('mesh-morph') as Params;
const cube = createPrimitiveGeometry('cube')!;

/** Edges by position with the number of triangles at each: 2 everywhere = closed, no cracks. */
function edgeUse(vertices: Float32Array): number[] {
  const id = (i: number) => [0, 1, 2].map(k => Math.round(vertices[i * 8 + k] * 1e5)).join();
  const edges = new Map<string, number>();
  for (let i = 0; i < vertices.length / 8; i += 3) {
    for (let k = 0; k < 3; k += 1) {
      const key = [id(i + k), id(i + (k + 1) % 3)].toSorted().join('|');
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  return [...edges.values()];
}

describe('3D Morph', () => {
  it.each(['cube', 'cylinder', 'torus'] as const)('refines a %s without cracks', (mesh) => {
    const source = createPrimitiveGeometry(mesh)!;
    const geometry = buildMorphGeometry(source.vertices, source.indices, 2, 20)!;
    expect(geometry.vertexCount / 3).toBeGreaterThan(3_000);
    expect(geometry.vertexCount / 3).toBeLessThan(40_000);
    expect(geometry.vertices.every(Number.isFinite) && geometry.morph.every(Number.isFinite)).toBe(true);
    if (mesh === 'cube') expect(edgeUse(geometry.vertices).every(count => count === 2)).toBe(true);
  });

  it('gives faces that meet at a hard edge the same push direction', () => {
    const { vertices, morph, vertexCount } = buildMorphGeometry(cube.vertices, cube.indices, 1, 8)!;
    const directions = new Map<string, string>();
    for (let i = 0; i < vertexCount; i += 1) {
      const key = [...vertices.subarray(i * 8, i * 8 + 3)].map(value => value.toFixed(5)).join();
      const direction = [...morph.subarray(i * 8, i * 8 + 3)].join();
      expect(directions.get(key) ?? direction).toBe(direction);
      directions.set(key, direction);
    }
  });

  it('breaks into the requested number of pieces, the same every time', () => {
    const build = () => buildMorphGeometry(cube.vertices, cube.indices, 1, 12)!.morph;
    const morph = build();
    const centers = new Set(Array.from({ length: morph.length / 8 }, (_, i) => morph.subarray(i * 8 + 4, i * 8 + 7).join()));
    expect(centers.size).toBeGreaterThan(8);
    expect(centers.size).toBeLessThanOrEqual(12);
    expect(build()).toEqual(morph);
  });

  it('refuses an empty mesh', () => {
    expect(buildMorphGeometry(new Float32Array(), new Uint32Array(), 3, 40)).toBeNull();
  });

  it('keeps every value finite and in range', () => {
    const wild = Object.fromEntries(Object.keys(MESH_MORPH_PARAMS).map((key, i) => [key, [Number.NaN, 1e9, -1e9, 'x'][i % 4]])) as Params;
    for (const value of Object.values(resolveMeshMorph(wild, 1e7)).flat()) expect(Number.isFinite(value)).toBe(true);
    expect(resolveMeshMorph({ ...defaults(), stretch: -5 }).stretch).toBe(-0.8);
  });

  it('scales the whole morph with Amount and moves with the timeline', () => {
    const plan = resolveMeshMorph({ ...defaults(), amount: 0, spikes: 1, shape: 1, shatter: 1, twist: 90 }, 2);
    expect([plan.noise, plan.spikes, plan.shape, plan.shatter, plan.twist]).toEqual([0, 0, 0, 0, 0]);
    expect(resolveMeshMorph({ ...defaults(), spin: 90 }, 2).spin).toBeCloseTo(Math.PI);
    expect(resolveMeshMorph({ ...defaults(), spin: 90, spinTravel: 45 }, 2).spin).toBeCloseTo(Math.PI / 4);
  });

  it('reaches primitives, 3D text and models, never the picture effects', () => {
    const effect = { id: 'fx', name: '3D Morph', type: 'mesh-morph', enabled: true, params: { ...defaults(), spikes: 0.5 } };
    const data = (source: object, enabled = true) => ({ layer: { id: 'layer', name: 'Mesh', visible: true, opacity: 1, blendMode: 'normal', is3D: true,
      effects: [{ ...effect, enabled }], position: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1 }, rotation: 0, source },
    isVideo: false, externalTexture: null, textureView: null, sourceWidth: 100, sourceHeight: 100 }) as unknown as LayerRenderData;
    for (const source of [{ type: 'model', meshType: 'cube' }, { type: 'model', meshType: 'text3d' }, { type: 'model', modelUrl: 'blob:x' }]) {
      const [layer] = collectScene3DLayers([data(source)], { width: 100, height: 100, timelineTimeSeconds: 1 });
      expect(layer).toMatchObject({ morph: { spikes: 0.5, noiseOffset: 0.3 } });
      expect(collectScene3DLayers([data(source, false)], { width: 100, height: 100 })[0]).not.toHaveProperty('morph');
    }
    expect(splitLayerEffects([effect] as unknown as Parameters<typeof splitLayerEffects>[0]).complexEffects ?? []).toEqual([]);
  });
});
