import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { getGaussianSplatGpuRenderer } from '../../src/engine/gaussian/core/GaussianSplatGpuRenderer';
import { getNativeSceneRenderer, NativeSceneRenderer } from '../../src/engine/native3d/NativeSceneRenderer';
import { registeredGpuDeviceOwners, registerGpuDeviceOwner, releaseGpuDeviceOwners } from '../../src/engine/core/gpuDeviceOwners';
import type { SceneCamera, SceneLayer3DData } from '../../src/engine/scene/types';
import { DEFAULT_COMPOSITION_RENDER_SETTINGS } from '../../src/types/renderSettings';
import { createDeviceBoundGpu, installGpuConstants } from '../helpers/deviceBoundGpu';

const identity = () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const camera: SceneCamera = { viewMatrix: identity(), projectionMatrix: identity(), cameraPosition: { x: 0, y: 0, z: 5 },
  cameraTarget: { x: 0, y: 0, z: 0 }, cameraUp: { x: 0, y: 1, z: 0 }, fov: 50, near: 0.1, far: 100,
  viewport: { width: 64, height: 36 }, applyDefaultDistance: false };
const base = (layerId: string) => ({ layerId, clipId: layerId, opacity: 1, blendMode: 'normal', sourceWidth: 64, sourceHeight: 36, worldMatrix: identity(),
  worldTransform: { position: { x: 0, y: 0, z: 0 }, rotationRadians: { x: 0, y: 0, z: 0 }, rotationDegrees: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 } } });
const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 36 });
const layers = [
  { ...base('plane'), kind: 'plane', alphaMode: 'opaque', castsDepth: true, receivesDepth: true, canvas },
  { ...base('cube'), kind: 'primitive', meshType: 'cube' },
] as unknown as SceneLayer3DData[];
const splat = { ...base('splat'), kind: 'splat' } as unknown as SceneLayer3DData;
const uploadSplat = (device: GPUDevice) => {
  const renderer = getGaussianSplatGpuRenderer();
  renderer.initialize(device);
  expect(renderer.uploadScene('splat', { splatCount: 2, data: new Float32Array(28) })).toBe(true);
};
const gizmo = { clipId: 'cube', mode: 'move', hoveredAxis: null } as never;

describe('GPU device owners', () => {
  beforeAll(installGpuConstants);

  it.each(['raster', 'path-traced'] as const)('a %s 3D scene with splats uses only objects of the new device after a device change', async engine => {
    const foreign: string[] = [];
    const scene = new NativeSceneRenderer();
    await scene.initialize(64, 36);
    const options = { renderSettings: { ...DEFAULT_COMPOSITION_RENDER_SETTINGS, engine } };
    const render = (device: GPUDevice) => scene.renderScene(device, [...layers, splat], camera, [], false, gizmo, null, 'main', undefined, options);
    const lost = createDeviceBoundGpu('lost', foreign);
    uploadSplat(lost);
    expect(render(lost)).not.toBeNull();
    expect(foreign).toEqual([]);

    const restored = createDeviceBoundGpu('restored', foreign);
    // The uploaded splats went with the old device: no picture until the loader uploads them again.
    expect(render(restored)).toBeNull();
    expect(getGaussianSplatGpuRenderer().hasScene('splat')).toBe(false);
    uploadSplat(restored);
    expect(render(restored)).not.toBeNull();
    expect(foreign).toEqual([]);
  });

  it('releases every registered owner even when one fails', () => {
    const release = vi.fn();
    registerGpuDeviceOwner('test-broken', () => { throw new Error('broken'); });
    registerGpuDeviceOwner('test-after', release);
    const device = createDeviceBoundGpu('device', []);
    uploadSplat(device);
    releaseGpuDeviceOwners(device);
    expect(release).toHaveBeenCalledWith(device);
    expect(getGaussianSplatGpuRenderer().isInitialized).toBe(false);
    expect(getNativeSceneRenderer()).toBeDefined();
    expect(registeredGpuDeviceOwners()).toEqual(expect.arrayContaining(['native-scene', 'gaussian-splats']));
  });

  /**
   * Module-level state in a file that stores GPU objects survives a device loss. It must be keyed by
   * device (WeakMap<GPUDevice, ...>), be registered with registerGpuDeviceOwner, or be listed here with
   * the reason why a new device cannot meet old objects.
   */
  const REVIEWED: Record<string, string> = {
    'src/engine/WebGPUEngine.ts:engine': 'runs the release itself',
    'src/engine/core/gpuPipelineGuard.ts:fallbacks': 'WeakMap keyed by pipeline, never handed out',
    'src/engine/flock/gpu/FlockGpuTimings.ts:current': 'points at the per-device owner used last, diagnostics only',
    'src/engine/flock/runtime/FlockSimulationRegistry.ts:registry': 'FlockSimulationRuntime.ensureDevice compares the device per call',
    'src/services/nodePreview/NodePreviewTextureTap.ts:nodePreviewTextureTap': 'compares the device per draw and drops on device.lost',
    'src/services/nodePreview/NodeScalarSampleTap.ts:nodeScalarSampleTap': 'pipelines in a WeakMap by device',
    'src/services/nodePreview/imageOperatorTexturePreviews.ts:cache': 'stores its device and compares it per call',
    'src/services/nodePreview/imageOperatorTexturePreviews.ts:passState': 'stores its device and compares it per call',
    'src/services/nodePreview/analogImageOperatorPreviews.ts:state': 'stores its device and compares it per call',
    'src/services/nodePreview/NodePreviewTextureTap.ts:hot': 'hot reload data of the tap below',
    'src/services/clipAnalyzer.ts:flowAnalyzer': 'recreated at the start of every analysis',
    'src/services/thumbnailRenderer.ts:thumbnailRenderer': 'owns its device and disposes itself on device.lost',
    'src/services/render/workerRenderHostGpuPresenter.ts:sharedDevicePromise': 'reset by device.lost',
    'src/services/photogrammetry/brushTraining.worker.ts:brushDevice': 'the worker ends with its training run',
  };

  it('finds no module-level GPU state that a device loss would leave stale', () => {
    const files: string[] = [];
    const walk = (dir: string) => { for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/\.tsx?$/.test(entry.name) && !/\.d\.ts$/.test(entry.name)) files.push(path);
    } };
    walk('src');
    const GPU_OBJECT = /\bGPU(?:Device|Texture|TextureView|Buffer|BindGroup|BindGroupLayout|Sampler|RenderPipeline|ComputePipeline|ShaderModule|QuerySet|RenderBundle)\b/;
    const sources = new Map(files.map(path => [path, readFileSync(path, 'utf8')]));
    // Classes with GPU objects in their fields, then classes that hold or extend such a class.
    const classes = new Map<string, { gpu: boolean; text: string }>();
    const parsed = new Map<string, ts.SourceFile>();
    for (const [path, text] of sources) {
      if (!/\bGPU[A-Z]|\bnew [A-Z]|\bclass /.test(text)) continue;
      const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, false, path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      parsed.set(path, file);
      file.forEachChild(node => {
        if (!ts.isClassDeclaration(node) || !node.name) return;
        const fields = node.members.filter(ts.isPropertyDeclaration).map(member => text.slice(member.name.pos, member.end)).join('\n');
        const heritage = (node.heritageClauses ?? []).map(clause => text.slice(clause.pos, clause.end)).join(' ');
        // WeakMap<GPUDevice, ...> fields are keyed by device.
        const own = fields.replace(/WeakMap<GPUDevice,[^\n]*/g, '');
        classes.set(node.name.text, { gpu: GPU_OBJECT.test(own), text: `${heritage}\n${own}` });
      });
    }
    for (let changed = true; changed;) {
      changed = false;
      const held = new Set([...classes].filter(([, info]) => info.gpu).map(([name]) => name));
      for (const info of classes.values()) {
        if (info.gpu || !(info.text.match(/\b[A-Z]\w+/g) ?? []).some(word => held.has(word))) continue;
        info.gpu = changed = true;
      }
    }
    const stale: string[] = [];
    let registered = 0;
    for (const [path, file] of parsed) {
      const text = sources.get(path)!;
      const isRegistered = text.includes('registerGpuDeviceOwner(') && !path.endsWith('gpuDeviceOwners.ts');
      file.forEachChild(node => {
        if (!ts.isVariableStatement(node)) return;
        for (const declaration of node.declarationList.declarations) {
          const { initializer, type } = declaration;
          if (initializer && (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer))) continue;
          const body = `${type ? text.slice(type.pos, type.end) : ''} ${initializer ? text.slice(initializer.pos, initializer.end) : ''}`;
          if (/Weak(?:Map|Set)<\s*GPU/.test(body)) continue;
          const holds = (type && GPU_OBJECT.test(text.slice(type.pos, type.end)))
            || (body.match(/(?:new |: |^ *|\| )([A-Z]\w+)/g) ?? []).some(match => classes.get(match.match(/[A-Z]\w+$/)![0])?.gpu);
          if (!holds) continue;
          const id = `${path}:${text.slice(declaration.name.pos, declaration.name.end).trim()}`;
          if (isRegistered) registered += 1;
          else if (!(id in REVIEWED)) stale.push(id);
        }
      });
    }
    expect(stale, 'Register these owners with registerGpuDeviceOwner (src/engine/core/gpuDeviceOwners.ts)').toEqual([]);
    expect(registered).toBeGreaterThanOrEqual(4);
  }, 60_000);
});
