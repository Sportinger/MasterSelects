// GPU side of the 3D Morph effect for MeshPass: pipelines, the fine geometry of each morphed mesh and
// the morph uniforms. A layer without the effect never gets here.
import { Logger } from '../../../../services/logger';
import type { MeshMorphPlan } from '../../../../effects/geometry/meshMorph';
import meshShader from '../../shaders/MeshPass.wgsl?raw';
import morphShader from '../../shaders/MeshMorph.wgsl?raw';
import strandShadowSample from '../../shaders/StrandShadowSample.wgsl?raw';
import { SCENE_COLOR_FORMAT } from '../../sceneRenderer/constants';
import { buildMorphGeometry } from './morphGeometry';

const log = Logger.create('MeshMorph');
const MORPH_FLOATS = 32;
/** Geometry unused for this many mesh passes is freed (a slider drag over Pieces leaves many behind). */
const KEEP_PASSES = 240;

export interface MorphSource {
  key: string;
  vertices: Float32Array;
  indices: Uint32Array;
}

export interface MorphGpuGeometry {
  vertexBuffer: GPUBuffer;
  morphBuffer: GPUBuffer;
  edgeIndexBuffer: GPUBuffer;
  vertexCount: number;
  edgeIndexCount: number;
  meanRadius: number;
  maxRadius: number;
  lastPass: number;
}

type MorphPipelineKind = 'opaque' | 'transparent' | 'wireframe' | 'caster';

export class MeshMorphRenderer {
  private layout: GPUBindGroupLayout | null = null;
  private pipelines: Record<MorphPipelineKind, GPURenderPipeline> | null = null;
  private readonly geometry = new Map<string, MorphGpuGeometry | null>();
  private passCount = 0;

  /** Pipelines are built with the first morphed layer. */
  prepare(device: GPUDevice, depthFormat: GPUTextureFormat, strandShadowLayout: GPUBindGroupLayout): void {
    if (this.pipelines) return;
    const layout = device.createBindGroupLayout({ label: 'native-scene-mesh-morph-layout', entries: [
      { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
      { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: {} },
      { binding: 3, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
    ] });
    const module = device.createShaderModule({ label: 'native-scene-mesh-morph-shader', code: `${strandShadowSample}\n${meshShader}\n${morphShader}` });
    const vertex: GPUVertexState = { module, entryPoint: 'vertexMorph', buffers: [
      { arrayStride: 32, attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x3' },
        { shaderLocation: 1, offset: 12, format: 'float32x3' },
        { shaderLocation: 2, offset: 24, format: 'float32x2' },
      ] },
      { arrayStride: 32, attributes: [
        { shaderLocation: 3, offset: 0, format: 'float32x4' },
        { shaderLocation: 4, offset: 16, format: 'float32x4' },
      ] },
    ] };
    const pipelineLayout = device.createPipelineLayout({ label: 'native-scene-mesh-morph-pipeline-layout', bindGroupLayouts: [layout, strandShadowLayout] });
    const pipeline = (kind: 'opaque' | 'transparent' | 'wireframe') => device.createRenderPipeline({
      label: `native-scene-mesh-morph-${kind}`, layout: pipelineLayout, vertex,
      fragment: { module, entryPoint: 'fragmentMorph', targets: [{ format: SCENE_COLOR_FORMAT, ...(kind === 'opaque' ? {} : { blend: {
        color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
        alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
      } }) }] },
      primitive: { topology: kind === 'wireframe' ? 'line-list' : 'triangle-list', cullMode: 'none' },
      depthStencil: { format: depthFormat, depthWriteEnabled: kind === 'opaque', depthCompare: 'less-equal' },
    });
    this.layout = layout;
    this.pipelines = {
      opaque: pipeline('opaque'), transparent: pipeline('transparent'), wireframe: pipeline('wireframe'),
      caster: device.createRenderPipeline({ label: 'native-scene-mesh-morph-caster',
        layout: device.createPipelineLayout({ label: 'native-scene-mesh-morph-caster-layout', bindGroupLayouts: [layout] }), vertex,
        primitive: { topology: 'triangle-list', cullMode: 'none' },
        depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' } }),
    };
  }

  /** Call once per mesh pass, before its geometry is requested: buffers of recorded commands stay alive. */
  beginPass(): void {
    this.passCount += 1;
    for (const [key, geometry] of this.geometry) {
      if (!geometry || this.passCount - geometry.lastPass <= KEEP_PASSES) continue;
      this.destroyGeometry(geometry);
      this.geometry.delete(key);
    }
  }

  /** The fine geometry of every part of a layer; null when one of them cannot be morphed (drawn unmorphed). */
  resolveGeometry(device: GPUDevice, sources: readonly MorphSource[], plan: MeshMorphPlan): MorphGpuGeometry[] | null {
    const result: MorphGpuGeometry[] = [];
    for (const source of sources) {
      const key = `${source.key}|${plan.detail}|${plan.pieces}`;
      let geometry = this.geometry.get(key);
      if (geometry === undefined) {
        geometry = this.createGeometry(device, source, plan);
        this.geometry.set(key, geometry);
      }
      if (!geometry) return null;
      geometry.lastPass = this.passCount;
      result.push(geometry);
    }
    return result;
  }

  bind(device: GPUDevice, pass: GPURenderPassEncoder, kind: MorphPipelineKind, geometry: MorphGpuGeometry, uniformBuffer: GPUBuffer,
    morphBuffer: GPUBuffer, sampler: GPUSampler, textureView: GPUTextureView): void {
    pass.setPipeline(this.pipelines![kind]);
    pass.setBindGroup(0, device.createBindGroup({ label: 'native-scene-mesh-morph', layout: this.layout!, entries: [
      { binding: 0, resource: { buffer: uniformBuffer } },
      { binding: 1, resource: sampler },
      { binding: 2, resource: textureView },
      { binding: 3, resource: { buffer: morphBuffer } },
    ] }));
    pass.setVertexBuffer(0, geometry.vertexBuffer);
    pass.setVertexBuffer(1, geometry.morphBuffer);
    if (kind === 'wireframe') {
      pass.setIndexBuffer(geometry.edgeIndexBuffer, 'uint32');
      pass.drawIndexed(geometry.edgeIndexCount);
    } else {
      pass.draw(geometry.vertexCount);
    }
  }

  /** One uniform buffer for all parts of a layer: they morph as one body. */
  createUniforms(device: GPUDevice, plan: MeshMorphPlan, parts: readonly MorphGpuGeometry[],
    cameraPosition: { x: number; y: number; z: number } | undefined, temporaryBuffers: GPUBuffer[]): GPUBuffer {
    const vertices = parts.reduce((sum, part) => sum + part.vertexCount, 0);
    const meanRadius = parts.reduce((sum, part) => sum + part.meanRadius * part.vertexCount, 0) / Math.max(1, vertices);
    const maxRadius = Math.max(...parts.map(part => part.maxRadius));
    const data = new Float32Array(MORPH_FLOATS);
    data.set([
      plan.shape, plan.target, meanRadius, plan.punch,
      plan.noise, plan.noiseSize, plan.noiseOffset, maxRadius,
      plan.spikes, plan.spikeDensity, plan.shatter, plan.facets,
      plan.ripple, plan.rippleCount, plan.ripplePhase, plan.wire,
      plan.stretch, plan.twist, plan.spin, plan.edgeLight,
      ...plan.baseColor, plan.color,
      ...plan.peakColor, plan.glow,
      cameraPosition?.x ?? 0, cameraPosition?.y ?? 0, cameraPosition?.z ?? 0, 0,
    ]);
    const buffer = device.createBuffer({ label: 'native-scene-mesh-morph-uniform', size: data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    temporaryBuffers.push(buffer);
    device.queue.writeBuffer(buffer, 0, data);
    return buffer;
  }

  dispose(): void {
    for (const geometry of this.geometry.values()) if (geometry) this.destroyGeometry(geometry);
    this.geometry.clear();
    this.layout = null;
    this.pipelines = null;
  }

  private createGeometry(device: GPUDevice, source: MorphSource, plan: MeshMorphPlan): MorphGpuGeometry | null {
    const data = buildMorphGeometry(source.vertices, source.indices, plan.detail, plan.pieces);
    if (!data) {
      log.warn('3D Morph cannot change this mesh (empty or over one million triangles); it is drawn without the morph', {
        mesh: source.key, triangles: Math.floor(source.indices.length / 3) });
      return null;
    }
    const upload = (label: string, values: Float32Array | Uint32Array, usage: GPUBufferUsageFlags) => {
      const buffer = device.createBuffer({ label: `native-scene-mesh-morph-${label}`, size: values.byteLength, usage: usage | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(buffer, 0, values.buffer, values.byteOffset, values.byteLength);
      return buffer;
    };
    return {
      vertexBuffer: upload('vertices', data.vertices, GPUBufferUsage.VERTEX),
      morphBuffer: upload('attributes', data.morph, GPUBufferUsage.VERTEX),
      edgeIndexBuffer: upload('edges', data.edgeIndices, GPUBufferUsage.INDEX),
      vertexCount: data.vertexCount, edgeIndexCount: data.edgeIndices.length,
      meanRadius: data.meanRadius, maxRadius: data.maxRadius, lastPass: this.passCount,
    };
  }

  private destroyGeometry(geometry: MorphGpuGeometry): void {
    geometry.vertexBuffer.destroy();
    geometry.morphBuffer.destroy();
    geometry.edgeIndexBuffer.destroy();
  }
}
