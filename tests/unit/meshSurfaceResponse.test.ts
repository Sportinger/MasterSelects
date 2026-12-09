import { describe, expect, it } from 'vitest';

import type { SceneNativeMeshLayer } from '../../src/engine/native3d/passes/MeshPass';
import { resolveMeshSurfaceResponse } from '../../src/engine/native3d/passes/meshPass/materials';
import { buildMeshUniformData } from '../../src/engine/native3d/passes/meshPass/uniforms';
import meshShader from '../../src/engine/native3d/shaders/MeshPass.wgsl?raw';

const identity = () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const SURFACE = 112;

function model(settings: Record<string, unknown>): SceneNativeMeshLayer {
  return { kind: 'model', modelMaterialSettings: settings } as unknown as SceneNativeMeshLayer;
}

describe('mesh surface response (raster highlight)', () => {
  it('reads roughness and metallic from the model material and marks them explicit', () => {
    const surface = resolveMeshSurfaceResponse(model({ roughness: 0, metallic: 1, emissionColor: '#ff0000', emissionStrength: 2 }));
    expect(surface).toEqual({ roughness: 0, metallic: 1, emission: [2, 0, 0], emissionFromTexture: 0, explicit: true });
  });

  it('keeps the plain look without roughness or metallic', () => {
    expect(resolveMeshSurfaceResponse(model({}))).toMatchObject({ roughness: 1, metallic: 0, emission: [0, 0, 0], explicit: false });
  });

  it('prefers the scene graph surface over the model material', () => {
    const layer = { kind: 'primitive', surfacePlan: { roughness: 0.2, metallic: 0.5, emission: [0, 1, 0], emissionFromTexture: 0.5 } } as unknown as SceneNativeMeshLayer;
    expect(resolveMeshSurfaceResponse(layer)).toEqual({ roughness: 0.2, metallic: 0.5, emission: [0, 1, 0], emissionFromTexture: 0.5, explicit: true });
  });

  it('packs eye, highlight flag, roughness, metallic and emission into the mesh uniforms', () => {
    const surface = resolveMeshSurfaceResponse(model({ roughness: 0.25, metallic: 1 }));
    const data = buildMeshUniformData(identity(), identity(), [1, 1, 1, 1], 1, false, { surface }, [], { x: 1, y: 2, z: 3 });
    expect([...data.slice(SURFACE, SURFACE + 7)]).toEqual([1, 2, 3, 1, 0.25, 1, 0]);

    const plain = buildMeshUniformData(identity(), identity(), [1, 1, 1, 1], 1, false,
      { surface: resolveMeshSurfaceResponse(model({})) }, [], { x: 1, y: 2, z: 3 });
    expect(plain[SURFACE + 3]).toBe(0);
  });

  it('lights glossy and matte surfaces differently in the shader, and the plain look stays diffuse only', () => {
    expect(meshShader).toContain('fn meshSpecular(');
    expect(meshShader).toMatch(/specular = specular \+ radiance \* meshSpecular\(/);
    // A light of diameter d widens the lobe by its angular radius: a mirror shows a disc, not one hot pixel.
    expect(meshShader).toContain('let sourceSpread = 0.25 * diameter / distanceToLight;');
    expect(meshShader).toContain('let alpha = min(look.alpha + sourceSpread, 1.0);');
    expect(meshShader).toMatch(/select\(color\.rgb, look\.diffuse, look\.enabled\)/);
  });
});
