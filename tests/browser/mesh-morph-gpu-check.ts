import { SceneColorReadback } from './sceneColorReadback';
import { MeshPass } from '../../src/engine/native3d/passes/MeshPass';
import { ModelRuntimeCache } from '../../src/engine/native3d/assets/ModelRuntimeCache';
import { lookAt, perspective } from '../../src/engine/scene/cameraUtils/projectionMatrices';
import { getDefaultParams } from '../../src/effects';
import { MESH_MORPH_PRESETS, resolveMeshMorph } from '../../src/effects/geometry/meshMorph';
import type { SceneCamera, SceneLightLayer, ScenePrimitiveLayer } from '../../src/engine/scene/types';

/**
 * 3D Morph through the production mesh pass: one cell per control and preset on a canvas. Checks that
 * every cell draws, that an amount of 0 leaves the mesh's outline as it is and that no cell raises a
 * GPU error. window.__meshMorph = { errors, cells: [{ label, covered, ms }] } when done.
 */
const SIZE = 320, COLUMNS = 6;
type Params = Record<string, number | boolean | string>;
const still = { noise: 0, color: 1, edgeLight: 0.4 };
const CELLS: Array<{ label: string; mesh: ScenePrimitiveLayer['meshType']; params: Params | null; wireframe?: boolean; opacity?: number }> = [
  { label: 'cube, no effect', mesh: 'cube', params: null },
  { label: 'amount 0', mesh: 'cube', params: { amount: 0, spikes: 1, shatter: 1 } },
  { label: 'defaults', mesh: 'cube', params: {} },
  { label: 'to sphere 50 %', mesh: 'cube', params: { ...still, shape: 0.5 } },
  { label: 'to sphere', mesh: 'cube', params: { ...still, shape: 1 } },
  { label: 'to star', mesh: 'sphere', params: { ...still, shape: 1, target: 'star' } },
  { label: 'to diamond', mesh: 'torus', params: { ...still, shape: 1, target: 'diamond' } },
  { label: 'to cube', mesh: 'sphere', params: { ...still, shape: 1, target: 'cube' } },
  { label: 'blob 100 %', mesh: 'cube', params: { ...still, noise: 1 } },
  { label: 'spikes 60 %', mesh: 'cube', params: { ...still, spikes: 0.6 } },
  { label: 'spikes 100 %, dense', mesh: 'sphere', params: { ...still, spikes: 1, spikeDensity: 8 } },
  { label: 'ripple', mesh: 'cylinder', params: { ...still, ripple: 0.6, rippleCount: 6 } },
  { label: 'twist 180', mesh: 'cube', params: { ...still, twist: 180 } },
  { label: 'stretch -80 %', mesh: 'cube', params: { ...still, stretch: -0.8 } },
  { label: 'punch 60 %', mesh: 'cube', params: { ...still, punch: 0.6 } },
  { label: 'shatter 30 %', mesh: 'cube', params: { ...still, shatter: 0.3 } },
  { label: 'plane as landscape', mesh: 'plane', params: { ...still, noise: 0.6, noiseSize: 3, wire: 0.8 } },
  { label: 'facets, detail 1', mesh: 'torus', params: { ...still, noise: 0.5, facets: 1, detail: 1 } },
  ...MESH_MORPH_PRESETS.map(preset => ({ label: `preset ${preset.name}`, mesh: 'cube' as const, params: { ...preset.params } })),
  { label: 'cone, half opacity', mesh: 'cone', params: { noise: 0.3, color: 1 }, opacity: 0.5 },
  { label: 'wireframe clip', mesh: 'cube', params: { noise: 0.3, detail: 1, color: 1, glow: 1 }, wireframe: true },
];

async function check() {
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error('No WebGPU adapter');
  const device = await adapter.requestDevice();
  const errors: string[] = [];
  device.addEventListener('uncapturederror', event => errors.push(event.error.message));
  const eye = [0.9, 0.75, 1.25] as const;
  const camera: SceneCamera = { viewMatrix: lookAt(...eye, 0, 0, 0, 0, 1, 0), projectionMatrix: perspective(50 * Math.PI / 180, 1, 0.1, 100),
    cameraPosition: { x: eye[0], y: eye[1], z: eye[2] }, cameraTarget: { x: 0, y: 0, z: 0 }, cameraUp: { x: 0, y: 1, z: 0 },
    viewport: { width: SIZE, height: SIZE }, projection: 'perspective', fov: 50, near: 0.1, far: 100 };
  const identity = Float32Array.from([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const base = { blendMode: 'normal' as const, sourceWidth: SIZE, sourceHeight: SIZE };
  const light = { ...base, opacity: 1, kind: 'light', layerId: 'light', clipId: 'light',
    worldMatrix: Float32Array.from([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1.5, 2, 1.2, 1]),
    lightSettings: { kind: 'point', color: '#ffffff', intensity: 1.6, diameter: 3, castsShadows: false, shadowStrength: 0 } } as unknown as SceneLightLayer;
  const meshPass = new MeshPass(), models = new ModelRuntimeCache();
  meshPass.initialize(device, 'depth24plus');
  const target = new SceneColorReadback(device, SIZE, SIZE);
  const depth = device.createTexture({ size: [SIZE, SIZE], format: 'depth24plus', usage: GPUTextureUsage.RENDER_ATTACHMENT });
  const canvas = document.createElement('canvas');
  canvas.width = SIZE * COLUMNS; canvas.height = SIZE * Math.ceil(CELLS.length / COLUMNS);
  document.body.append(canvas);
  const context = canvas.getContext('2d')!;
  context.font = '15px sans-serif';
  const cells: Array<{ label: string; covered: number; ms: number }> = [];

  for (const [index, cell] of CELLS.entries()) {
    device.pushErrorScope('validation');
    const encoder = device.createCommandEncoder(), temporary: GPUBuffer[] = [], opacity = cell.opacity ?? 1;
    encoder.beginRenderPass({ colorAttachments: [{ view: target.texture.createView(), clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: 'clear', storeOp: 'store' }],
      depthStencilAttachment: { view: depth.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } }).end();
    const layer: ScenePrimitiveLayer = { ...base, opacity, kind: 'primitive', meshType: cell.mesh, layerId: 'mesh', clipId: 'mesh', worldMatrix: identity,
      wireframe: cell.wireframe, ...(cell.params ? { morph: resolveMeshMorph({ ...getDefaultParams('mesh-morph'), ...cell.params } as Params, 1.3) } : {}) };
    const start = performance.now();
    if (!meshPass.renderPrimitivePass(device, encoder, target.texture.createView(), depth.createView(), [layer], camera, [], [light], models,
      temporary, meshPass.isTransparent(layer))) throw new Error(`${cell.label}: mesh pass refused the frame`);
    const ms = performance.now() - start;
    target.encodeCopy(encoder);
    device.queue.submit([encoder.finish()]);
    const rgba = Uint8Array.from(await target.read());
    temporary.forEach(buffer => buffer.destroy());
    const error = await device.popErrorScope();
    if (error) errors.push(`${cell.label}: ${error.message}`);
    let covered = 0;
    for (let i = 3; i < rgba.length; i += 4) { if (rgba[i] > 0) covered += 1; rgba[i] = 255; }
    cells.push({ label: cell.label, covered, ms: Math.round(ms) });
    const x = index % COLUMNS * SIZE, y = Math.floor(index / COLUMNS) * SIZE;
    context.putImageData(new ImageData(new Uint8ClampedArray(rgba), SIZE, SIZE), x, y);
    context.fillStyle = '#fff';
    context.fillText(cell.label, x + 8, y + 20);
  }
  for (const cell of cells) if (cell.covered < SIZE) errors.push(`${cell.label}: nothing drawn`);
  if (Math.abs(cells[0].covered - cells[1].covered) > SIZE * 0.05) errors.push(`amount 0 changes the outline: ${cells[0].covered} vs ${cells[1].covered} px`);
  return { errors, cells };
}

const result = document.getElementById('result')!;
const report = (value: unknown) => { (window as unknown as { __meshMorph: unknown }).__meshMorph = value; result.textContent = JSON.stringify(value); };
check().then(report, (error: unknown) => report({ errors: [error instanceof Error ? error.message : String(error)], cells: [] }));
