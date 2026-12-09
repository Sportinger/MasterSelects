import type { SceneCamera, SceneLayer3DData, SceneModelLayer, SceneProjectorLayer, ScenePlaneLayer } from '../../scene/types';
import { multiplyMat4 } from '../../scene/SceneTransformUtils';
import { invertMat4 } from '../pathtrace/runtime/ptFrameUniforms';
import { reportShaderCompilation } from '../../core/shaderCompilationDiagnostics';
import { resolveProjectorLight } from '../../../effects/geometry/projectorLight';
import { ProjectionAssetCache, type ProjectionAsset } from '../projector/projectionAsset';
import { SCENE_COLOR_FORMAT, SCENE_DEPTH_FORMAT } from '../sceneRenderer/constants';
import shader from '../shaders/ProjectorLight.wgsl?raw';

const HDR: GPUTextureFormat = 'rgba16float';
const UNIFORM_FLOATS = 80;
const ADD: GPUBlendState = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };

/** A model with baked light paths and the projector that lights it. */
export interface ProjectorDraw { projector: SceneProjectorLayer; model: SceneModelLayer; asset: ProjectionAsset }

function createPipelines(device: GPUDevice) {
  const module = device.createShaderModule({ code: shader, label: 'projector-light' });
  void reportShaderCompilation(module, 'ProjectorLightPass', 'projector-light');
  const screen = (entryPoint: string, format: GPUTextureFormat, extra: Partial<GPURenderPipelineDescriptor> = {}, blend?: GPUBlendState) => device.createRenderPipeline({
    label: `projector-${entryPoint}`, layout: 'auto', vertex: { module, entryPoint: 'screenVertex' },
    fragment: { module, entryPoint, targets: [{ format, ...(blend ? { blend } : {}) }] }, ...extra });
  const glassLayout: GPUVertexBufferLayout = { arrayStride: 36, attributes: [0, 12, 24].map((offset, shaderLocation) => ({ shaderLocation, offset, format: 'float32x3' as const })) };
  const scene = (vertex: GPUVertexState, entryPoint: string, depthWriteEnabled: boolean, blend?: GPUBlendState) => device.createRenderPipeline({
    label: `projector-${entryPoint}`, layout: 'auto', vertex, fragment: { module, entryPoint, targets: [{ format: HDR, ...(blend ? { blend } : {}) }] },
    multisample: { count: 4 }, depthStencil: { format: SCENE_DEPTH_FORMAT, depthWriteEnabled, depthCompare: 'less-equal' } });
  const glass: GPUVertexState = { module, entryPoint: 'glassVertex', buffers: [glassLayout] };
  return {
    raster: screen('rasterFragment', HDR), blurX: screen('blurXFragment', HDR), blurY: screen('blurYFragment', HDR),
    resolve: screen('resolveFragment', SCENE_COLOR_FORMAT, { depthStencil: { format: SCENE_DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: 'less-equal' } },
      { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } }),
    cells: device.createComputePipeline({ label: 'projector-cells', layout: 'auto', compute: { module, entryPoint: 'cellCompute' } }),
    probes: device.createComputePipeline({ label: 'projector-probes', layout: 'auto', compute: { module, entryPoint: 'probeCompute' } }),
    splat: device.createRenderPipeline({ label: 'projector-splat', layout: 'auto', primitive: { topology: 'point-list' },
      vertex: { module, entryPoint: 'splatVertex', buffers: [{ arrayStride: 12, attributes: [
        { shaderLocation: 0, offset: 0, format: 'unorm16x2' }, { shaderLocation: 1, offset: 4, format: 'uint16x2' }, { shaderLocation: 2, offset: 8, format: 'uint32' }] }] },
      fragment: { module, entryPoint: 'splatFragment', targets: [{ format: HDR, blend: ADD }] } }),
    surface: scene({ module, entryPoint: 'surfaceVertex', buffers: [{ arrayStride: 28, attributes: [
      { shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x2' },
      { shaderLocation: 2, offset: 20, format: 'uint32' }, { shaderLocation: 3, offset: 24, format: 'uint32' }] }] }, 'surfaceFragment', true),
    glassTint: scene(glass, 'glassTintFragment', false, { color: { srcFactor: 'dst', dstFactor: 'zero' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } }),
    glassGlow: scene(glass, 'glassGlowFragment', false, ADD),
    sampler: device.createSampler({ magFilter: 'linear', minFilter: 'linear' }),
  };
}
type Pipelines = ReturnType<typeof createPipelines>;

/** GPU copy of one baked scene and the textures its live light is built in. */
class SceneLight {
  readonly vertices: GPUBuffer; readonly glass: GPUBuffer; readonly photons: GPUBuffer; readonly bounce: GPUBuffer;
  readonly cells: GPUBuffer; readonly probes: GPUBuffer;
  readonly irradiance: GPUTexture; readonly transmitted: GPUTexture; readonly mask: GPUTexture;
  readonly raster: GPUTexture; readonly live: GPUTexture; readonly blurred: GPUTexture; readonly white: GPUTexture;
  whiteReady = false;

  constructor(device: GPUDevice, asset: ProjectionAsset) {
    const buffer = (data: Uint8Array<ArrayBuffer>, usage: GPUBufferUsageFlags) => {
      const result = device.createBuffer({ size: Math.ceil(data.byteLength / 4) * 4, usage: usage | GPUBufferUsage.COPY_DST, label: 'projector-scene' });
      device.queue.writeBuffer(result, 0, data); return result;
    };
    const texture = ([width, height]: readonly [number, number], format: GPUTextureFormat, data?: Uint8Array<ArrayBuffer>) => {
      const result = device.createTexture({ size: { width, height }, format, label: 'projector-scene',
        usage: GPUTextureUsage.TEXTURE_BINDING | (data ? GPUTextureUsage.COPY_DST : GPUTextureUsage.RENDER_ATTACHMENT) });
      if (data) device.queue.writeTexture({ texture: result }, data, { bytesPerRow: data.byteLength / height }, { width, height });
      return result;
    };
    const { meta } = asset, { VERTEX, STORAGE } = GPUBufferUsage;
    this.vertices = buffer(asset.vertices, VERTEX); this.glass = buffer(asset.glass, VERTEX);
    this.photons = buffer(asset.photons, VERTEX); this.bounce = buffer(asset.bounce, STORAGE);
    this.cells = device.createBuffer({ size: meta.cells[0] * meta.cells[1] * 16, usage: STORAGE });
    this.probes = device.createBuffer({ size: meta.probeCount * 16, usage: STORAGE });
    this.irradiance = texture(meta.atlas, 'rgb9e5ufloat', asset.irradiance); this.transmitted = texture(meta.atlas, 'r8unorm', asset.transmitted);
    this.mask = texture(meta.mask, 'r8unorm', asset.mask); this.raster = texture(meta.image, HDR);
    this.live = texture(meta.atlas, HDR); this.blurred = texture(meta.atlas, HDR); this.white = texture(meta.atlas, HDR);
  }

  destroy(): void {
    for (const resource of [this.vertices, this.glass, this.photons, this.bounce, this.cells, this.probes,
      this.irradiance, this.transmitted, this.mask, this.raster, this.live, this.blurred, this.white]) resource.destroy();
  }
}

interface Target { width: number; height: number; color: GPUTexture; resolved: GPUTexture; depth: GPUTexture }

/** Lights models with baked light paths from the picture of a projector clip (effect "Projector"). */
export class ProjectorLightPass {
  private device?: GPUDevice;
  private pipelines?: Pipelines;
  private readonly assets: ProjectionAssetCache;
  private readonly scenes = new Map<string, SceneLight>();
  private readonly targets = new Map<string, Target>();
  constructor(requestRender: () => void) { this.assets = new ProjectionAssetCache(requestRender); }

  /** The models the first projector lights; the mesh pass leaves them out. Empty while their data loads. */
  collect(layers: SceneLayer3DData[]): ProjectorDraw[] {
    const projector = layers.find((layer): layer is SceneProjectorLayer => layer.kind === 'projector');
    if (!projector) return [];
    return layers.flatMap(model => {
      const asset = model.kind === 'model' && model.modelUrl && !model.wireframe ? this.assets.get(model.modelUrl) : null;
      return asset ? [{ projector, model: model as SceneModelLayer, asset }] : [];
    });
  }

  render(device: GPUDevice, encoder: GPUCommandEncoder, color: GPUTextureView, depth: GPUTextureView, draws: ProjectorDraw[], camera: SceneCamera,
    targetKey: string, resolveTexture: (layer: ScenePlaneLayer) => GPUTextureView | null, temporary: GPUBuffer[]): void {
    if (!draws.length) { this.releaseTarget(targetKey); return; }
    if (this.device !== device) { this.releaseGpu(); this.device = device; }
    const pipelines = this.pipelines ??= createPipelines(device);
    const target = this.target(device, targetKey, camera.viewport.width, camera.viewport.height);
    for (const draw of draws) {
      const url = draw.model.modelUrl!;
      let scene = this.scenes.get(url);
      if (!scene) {
        for (const [key, old] of this.scenes) { old.destroy(); this.scenes.delete(key); }
        scene = new SceneLight(device, draw.asset); this.scenes.set(url, scene);
      }
      const picture = resolveTexture({ ...draw.projector, kind: 'plane' });
      this.draw(device, encoder, pipelines, scene, draw, camera, picture, target, color, depth, temporary);
    }
  }

  private draw(device: GPUDevice, encoder: GPUCommandEncoder, p: Pipelines, scene: SceneLight, { projector, model, asset: { meta } }: ProjectorDraw,
    camera: SceneCamera, picture: GPUTextureView | null, target: Target, color: GPUTextureView, depth: GPUTextureView, temporary: GPUBuffer[]): void {
    const plan = resolveProjectorLight(projector.projectorParams);
    // Models are centred and scaled to one unit by the model cache; the baked data is in metres.
    const unit = 1 / meta.maxDim, [cx, cy, cz] = meta.center;
    const world = multiplyMat4(model.worldMatrix, new Float32Array([unit, 0, 0, 0, 0, unit, 0, 0, 0, 0, unit, 0, -cx * unit, -cy * unit, -cz * unit, 1]));
    const inverse = invertMat4(multiplyMat4(camera.viewMatrix, world));
    const data = new Float32Array(UNIFORM_FLOATS), { rect } = meta;
    data.set(multiplyMat4(multiplyMat4(camera.projectionMatrix, camera.viewMatrix), world));
    data.set([inverse[12], inverse[13], inverse[14], 1], 16);
    data.set([...meta.projector, rect.z], 20);
    data.set([rect.x0, rect.x1, rect.y0, rect.y1], 24);
    data.set([plan.lumens / meta.lumens * projector.opacity, plan.gauze, meta.lumens / ((rect.x1 - rect.x0) * (rect.y1 - rect.y0)), 0], 28);
    data.set([2 ** plan.exposure, plan.contrast, model.opacity, meta.tiles.length], 32);
    const ratio = (projector.sourceWidth / Math.max(1, projector.sourceHeight)) / ((rect.x1 - rect.x0) / (rect.y1 - rect.y0));
    const fit = plan.fit === 2 ? [1, 1] : (plan.fit === 0) === (ratio > 1) ? [1 / ratio, 1] : [1, ratio];
    data.set([fit[0] / plan.size, fit[1] / plan.size, -plan.offsetX * fit[0] / plan.size, plan.offsetY * fit[1] / plan.size], 36);
    data.set([...meta.atlas, meta.probeCount, meta.cells[0] * meta.cells[1]], 40);
    data.set([...meta.cells, plan.roomLight], 44);
    meta.tiles.slice(0, 8).forEach((tile, index) => data.set([tile.x, tile.y, tile.size, tile.sigma], 48 + index * 4));
    const uniform = (white: boolean) => {
      const buffer = device.createBuffer({ size: UNIFORM_FLOATS * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      data[31] = white ? 1 : 0; device.queue.writeBuffer(buffer, 0, data); temporary.push(buffer); return buffer;
    };
    const uniforms = uniform(false);
    type Bound = GPUTexture | GPUTextureView | GPUBuffer | GPUSampler;
    const bind = (pass: GPURenderPassEncoder | GPUComputePassEncoder, pipeline: GPURenderPipeline | GPUComputePipeline, resources: Record<number, Bound>, buffer = uniforms) => {
      const group = (index: number, entries: Record<number, Bound>) => pass.setBindGroup(index, device.createBindGroup({ layout: pipeline.getBindGroupLayout(index),
        entries: Object.entries(entries).map(([binding, resource]) => ({ binding: Number(binding),
          resource: resource instanceof GPUTexture ? resource.createView() : resource instanceof GPUBuffer ? { buffer: resource } : resource })) }));
      group(0, { 0: buffer }); group(1, resources);
    };
    const screen = (pipeline: GPURenderPipeline, output: GPUTexture, resources: Record<number, Bound> | null) => {
      const pass = encoder.beginRenderPass({ colorAttachments: [{ view: output.createView(), clearValue: [0, 0, 0, 1], loadOp: 'clear', storeOp: 'store' }] });
      if (resources) { pass.setPipeline(pipeline); bind(pass, pipeline, resources); pass.draw(3); }
      pass.end();
    };
    const lightMap = (output: GPUTexture, buffer: GPUBuffer) => {
      const pass = encoder.beginRenderPass({ label: 'projector-splat', colorAttachments: [{ view: output.createView(), clearValue: [0, 0, 0, 0], loadOp: 'clear', storeOp: 'store' }] });
      pass.setPipeline(p.splat); bind(pass, p.splat, { 0: scene.raster }, buffer);
      pass.setVertexBuffer(0, scene.photons); pass.draw(meta.photonCount); pass.end();
      screen(p.blurX, scene.blurred, { 0: output }); screen(p.blurY, output, { 0: scene.blurred });
    };
    screen(p.raster, scene.raster, picture && { 0: picture, 1: p.sampler });
    if (!scene.whiteReady) { lightMap(scene.white, uniform(true)); scene.whiteReady = true; }
    lightMap(scene.live, uniforms);
    const compute = encoder.beginComputePass({ label: 'projector-bounced-light' });
    compute.setPipeline(p.cells); bind(compute, p.cells, { 0: scene.raster, 1: scene.mask, 2: scene.cells }); compute.dispatchWorkgroups(meta.cells[0] * meta.cells[1]);
    compute.setPipeline(p.probes); bind(compute, p.probes, { 2: scene.cells, 3: scene.bounce, 4: scene.probes }); compute.dispatchWorkgroups(Math.ceil(meta.probeCount / 64));
    compute.end();

    const pass = encoder.beginRenderPass({ label: 'projector-scene',
      colorAttachments: [{ view: target.color.createView(), resolveTarget: target.resolved.createView(), clearValue: [0, 0, 0, 0], loadOp: 'clear', storeOp: 'discard' }],
      depthStencilAttachment: { view: target.depth.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
    pass.setPipeline(p.surface);
    bind(pass, p.surface, { 0: scene.live, 1: p.sampler, 2: scene.white, 3: scene.irradiance, 4: scene.transmitted, 5: scene.probes });
    pass.setVertexBuffer(0, scene.vertices); pass.draw(meta.vertexCount);
    pass.setVertexBuffer(0, scene.glass);
    pass.setPipeline(p.glassTint); pass.setBindGroup(0, device.createBindGroup({ layout: p.glassTint.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: uniforms } }] }));
    pass.draw(meta.glassVertexCount);
    pass.setPipeline(p.glassGlow); bind(pass, p.glassGlow, { 0: scene.raster, 1: p.sampler, 2: scene.mask }); pass.draw(meta.glassVertexCount);
    pass.end();
    const resolve = encoder.beginRenderPass({ label: 'projector-resolve', colorAttachments: [{ view: color, loadOp: 'load', storeOp: 'store' }],
      depthStencilAttachment: { view: depth, depthLoadOp: 'load', depthStoreOp: 'store' } });
    resolve.setPipeline(p.resolve); bind(resolve, p.resolve, { 0: target.resolved, 1: target.depth }); resolve.draw(3); resolve.end();
  }

  private target(device: GPUDevice, key: string, width: number, height: number): Target {
    const current = this.targets.get(key);
    if (current?.width === width && current.height === height) return current;
    this.releaseTarget(key);
    const texture = (format: GPUTextureFormat, sampleCount: number) => device.createTexture({ size: { width, height }, format, sampleCount, label: 'projector-target',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    const target = { width, height, color: texture(HDR, 4), resolved: texture(HDR, 1), depth: texture(SCENE_DEPTH_FORMAT, 4) };
    this.targets.set(key, target); return target;
  }

  releaseTarget(key: string): void {
    const target = this.targets.get(key);
    if (!target) return;
    target.color.destroy(); target.resolved.destroy(); target.depth.destroy(); this.targets.delete(key);
  }

  /** Drops the device's objects; the baked light data stays loaded. */
  releaseGpu(): void {
    for (const key of [...this.targets.keys()]) this.releaseTarget(key);
    for (const scene of this.scenes.values()) scene.destroy();
    this.scenes.clear(); this.pipelines = undefined; this.device = undefined;
  }

  dispose(): void { this.releaseGpu(); this.assets.clear(); }
}
