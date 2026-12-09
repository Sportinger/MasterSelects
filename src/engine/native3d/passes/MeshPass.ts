import { fitTextureSize } from '../../texture/gpuUploadGuard';
import type {
  SceneCamera,
  SceneLayer3DData,
  SceneLightLayer,
  ScenePrimitiveLayer,
  SceneSplatEffectorRuntimeData,
  SceneText3DLayer,
  SceneModelLayer,
} from '../../scene/types';
import { ModelRuntimeCache, type ModelRuntimeTexture } from '../assets/ModelRuntimeCache';
import { TextMeshCache } from '../assets/TextMeshCache';
import { MESH_UNIFORM_SIZE } from './meshPass/constants';
import {
  buildEdgeIndices,
  createPrimitiveGeometry,
  type PrimitiveGeometryData,
} from './meshPass/primitiveGeometry';
import { createMeshPipelineResources } from './meshPass/pipelineResources';
import { resolveMeshMaterialPlan } from './meshPass/materials';
import { buildMeshMatrixPlan } from './meshPass/transforms';
import { buildMeshUniformData } from './meshPass/uniforms';
import { MeshMorphRenderer, type MorphGpuGeometry, type MorphSource } from './meshPass/morphRenderer';
import { MeshStrandShadowBinding } from './meshPass/strandShadowReceiver';
import type { StrandShadowReceiver } from './StrandPass';

export type SceneMeshLayer = ScenePrimitiveLayer | SceneText3DLayer | SceneModelLayer;

/** One drawn primitive of a mesh layer as the path tracer takes it (see MeshPass.pathTraceGeometry). */
export interface PathTraceMeshPrimitive {
  key: string;
  vertices: Float32Array;
  indices: Uint32Array;
  material: import('./meshPass/materials').MeshMaterialPlan;
  textureView?: GPUTextureView;
}
export type SceneNativeMeshLayer = ScenePrimitiveLayer | SceneText3DLayer | SceneModelLayer;

interface PrimitiveGpuResources {
  vertexBuffer: GPUBuffer;
  indexBuffer: GPUBuffer;
  indexCount: number;
  edgeIndexBuffer: GPUBuffer;
  edgeIndexCount: number;
  baseColor?: readonly [number, number, number, number];
  unlit?: boolean;
  texture?: GPUTexture;
  textureView?: GPUTextureView;
}

function getSelectedModelPrimitiveIndex(layer: SceneNativeMeshLayer): number | undefined {
  return layer.kind === 'model' && Number.isInteger(layer.modelPrimitiveIndex)
    ? layer.modelPrimitiveIndex
    : undefined;
}

function getModelCacheSourceUrl(cacheKey: string): string {
  return cacheKey.split('|primitive:')[0] ?? cacheKey;
}

export class MeshPass {
  private meshPipelineOpaque: GPURenderPipeline | null = null;
  private meshPipelineTransparent: GPURenderPipeline | null = null;
  private meshPipelineWireframe: GPURenderPipeline | null = null;
  private meshPipelineCaster: GPURenderPipeline | null = null;
  private meshBindGroupLayout: GPUBindGroupLayout | null = null;
  private strandShadowLayout: GPUBindGroupLayout | null = null;
  private readonly strandShadow = new MeshStrandShadowBinding();
  private readonly morph = new MeshMorphRenderer();
  private depthFormat: GPUTextureFormat = 'depth24plus';
  private primitiveCache = new Map<ScenePrimitiveLayer['meshType'], PrimitiveGpuResources>();
  private textCache = new Map<string, PrimitiveGpuResources>();
  private modelCache = new Map<string, PrimitiveGpuResources[]>();
  private meshSampler: GPUSampler | null = null;
  private defaultTexture: GPUTexture | null = null;
  private defaultTextureView: GPUTextureView | null = null;
  private readonly textMeshCache = new TextMeshCache();

  supports(layer: SceneLayer3DData): layer is SceneMeshLayer {
    return layer.kind === 'primitive' || layer.kind === 'text3d' || layer.kind === 'model';
  }

  supportsNative(layer: SceneLayer3DData): layer is SceneNativeMeshLayer {
    return layer.kind === 'primitive' || layer.kind === 'text3d' || layer.kind === 'model';
  }

  collect(layers: SceneLayer3DData[]): SceneMeshLayer[] {
    return layers.filter((layer): layer is SceneMeshLayer => this.supports(layer));
  }

  collectNativeLayers(layers: SceneLayer3DData[]): SceneNativeMeshLayer[] {
    return layers.filter((layer): layer is SceneNativeMeshLayer => this.supportsNative(layer));
  }

  isTransparent(layer: SceneNativeMeshLayer, modelRuntimeCache?: ModelRuntimeCache): boolean {
    if (layer.wireframe === true || layer.opacity < 1) {
      return true;
    }
    if (layer.kind === 'model' && layer.modelUrl) {
      const primitives = modelRuntimeCache?.get(layer.modelUrl)?.primitives ?? [];
      const selectedIndex = getSelectedModelPrimitiveIndex(layer);
      if (selectedIndex !== undefined) {
        return (primitives[selectedIndex]?.baseColor[3] ?? 1) < 0.999;
      }
      return primitives.some((primitive) => primitive.baseColor[3] < 0.999);
    }
    return false;
  }

  initialize(device: GPUDevice, depthFormat: GPUTextureFormat): void {
    if (
      this.meshPipelineOpaque &&
      this.meshPipelineTransparent &&
      this.meshPipelineWireframe &&
      this.meshBindGroupLayout
    ) {
      return;
    }

    const resources = createMeshPipelineResources(device, depthFormat);
    this.meshPipelineOpaque = resources.opaquePipeline;
    this.meshPipelineTransparent = resources.transparentPipeline;
    this.meshPipelineWireframe = resources.wireframePipeline;
    this.meshPipelineCaster = resources.casterPipeline;
    this.meshBindGroupLayout = resources.bindGroupLayout;
    this.strandShadowLayout = resources.strandShadowLayout;
    this.meshSampler = resources.sampler;
    this.depthFormat = depthFormat;
    this.ensureDefaultTexture(device);
  }

  renderPrimitivePass(
    device: GPUDevice,
    commandEncoder: GPUCommandEncoder,
    sceneView: GPUTextureView,
    sceneDepthView: GPUTextureView,
    layers: SceneNativeMeshLayer[],
    camera: SceneCamera,
    effectors: SceneSplatEffectorRuntimeData[],
    lights: SceneLightLayer[],
    modelRuntimeCache: ModelRuntimeCache,
    temporaryBuffers: GPUBuffer[],
    transparent: boolean,
    strandShadow?: StrandShadowReceiver | null,
  ): boolean {
    if (layers.length === 0) {
      return true;
    }
    if (
      !this.meshPipelineOpaque ||
      !this.meshPipelineTransparent ||
      !this.meshPipelineWireframe ||
      !this.meshBindGroupLayout ||
      !this.strandShadowLayout ||
      !this.meshSampler ||
      !this.defaultTextureView
    ) {
      return false;
    }

    this.morph.beginPass();
    const renderPass = commandEncoder.beginRenderPass({
      colorAttachments: [
        {
          view: sceneView,
          clearValue: { r: 0, g: 0, b: 0, a: 0 },
          loadOp: 'load',
          storeOp: 'store',
        },
      ],
      depthStencilAttachment: {
        view: sceneDepthView,
        depthClearValue: 1,
        depthLoadOp: 'load',
        depthStoreOp: 'store',
      },
      label: transparent ? 'native-scene-mesh-transparent-pass' : 'native-scene-mesh-opaque-pass',
    });
    renderPass.setBindGroup(1, this.strandShadow.bindGroup(device, this.strandShadowLayout, strandShadow, lights, temporaryBuffers));

    for (const layer of layers) {
      const resourcesList = this.getOrCreateResources(device, layer, modelRuntimeCache);
      if (!resourcesList || resourcesList.length === 0) {
        renderPass.end();
        return false;
      }

      const { modelMatrix, mvp } = buildMeshMatrixPlan(layer, camera, effectors);
      const morphParts = this.resolveMorph(device, layer, modelRuntimeCache);
      const morphUniforms = morphParts && layer.morph
        ? this.morph.createUniforms(device, layer.morph, morphParts, camera.cameraPosition, temporaryBuffers) : null;

      for (let resourceIndex = 0; resourceIndex < resourcesList.length; resourceIndex += 1) {
        const resources = resourcesList[resourceIndex]!;
        const material = resolveMeshMaterialPlan(layer, resources.baseColor, resources.unlit === true);
        const uniformBuffer = device.createBuffer({
          size: MESH_UNIFORM_SIZE,
          usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
          label: `native-scene-mesh-uniform-${layer.layerId}-${resourceIndex}`,
        });
        temporaryBuffers.push(uniformBuffer);
        const uniformData = buildMeshUniformData(
          mvp,
          modelMatrix,
          material.color,
          layer.opacity,
          material.unlit,
          material,
          lights,
          camera.cameraPosition,
        );
        device.queue.writeBuffer(
          uniformBuffer,
          0,
          uniformData.buffer,
          uniformData.byteOffset,
          uniformData.byteLength,
        );

        const morphPart = morphParts?.[resourceIndex];
        if (morphPart && morphUniforms) {
          this.morph.bind(device, renderPass, layer.wireframe === true ? 'wireframe' : transparent ? 'transparent' : 'opaque', morphPart,
            uniformBuffer, morphUniforms, this.meshSampler, resources.textureView ?? this.defaultTextureView);
          continue;
        }

        const bindGroup = device.createBindGroup({
          layout: this.meshBindGroupLayout,
          entries: [
            { binding: 0, resource: { buffer: uniformBuffer } },
            { binding: 1, resource: this.meshSampler },
            { binding: 2, resource: resources.textureView ?? this.defaultTextureView },
          ],
          label: `native-scene-mesh-bind-group-${layer.layerId}-${resourceIndex}`,
        });

        renderPass.setPipeline(
          layer.wireframe === true
            ? this.meshPipelineWireframe
            : (transparent ? this.meshPipelineTransparent : this.meshPipelineOpaque),
        );
        renderPass.setBindGroup(0, bindGroup);
        renderPass.setVertexBuffer(0, resources.vertexBuffer);

        if (layer.wireframe === true) {
          renderPass.setIndexBuffer(resources.edgeIndexBuffer, 'uint32');
          renderPass.drawIndexed(resources.edgeIndexCount);
        } else {
          renderPass.setIndexBuffer(resources.indexBuffer, 'uint32');
          renderPass.drawIndexed(resources.indexCount);
        }
      }
    }

    renderPass.end();
    return true;
  }

  /**
   * Draws opaque meshes into a strand layer's occluder depth, seen from its shadowing light, so the
   * meshes shadow the strands. Wireframes do not cast.
   */
  renderShadowCasters(
    device: GPUDevice,
    commandEncoder: GPUCommandEncoder,
    depthView: GPUTextureView,
    light: { viewMatrix: Float32Array; projectionMatrix: Float32Array },
    layers: SceneNativeMeshLayer[],
    effectors: SceneSplatEffectorRuntimeData[],
    modelRuntimeCache: ModelRuntimeCache,
    temporaryBuffers: GPUBuffer[],
  ): void {
    const casters = layers.filter((layer) => layer.wireframe !== true);
    if (!casters.length || !this.meshPipelineCaster || !this.meshBindGroupLayout || !this.meshSampler || !this.defaultTextureView) {
      return;
    }
    const pass = commandEncoder.beginRenderPass({ label: 'native-scene-mesh-shadow-casters', colorAttachments: [],
      depthStencilAttachment: { view: depthView, depthLoadOp: 'load', depthStoreOp: 'store' } });
    for (const layer of casters) {
      const resourcesList = this.getOrCreateResources(device, layer, modelRuntimeCache) ?? [];
      const { modelMatrix, mvp } = buildMeshMatrixPlan(layer, light, effectors);
      const morphParts = this.resolveMorph(device, layer, modelRuntimeCache);
      const morphUniforms = morphParts && layer.morph ? this.morph.createUniforms(device, layer.morph, morphParts, undefined, temporaryBuffers) : null;
      for (const [resourceIndex, resources] of resourcesList.entries()) {
        const uniformBuffer = device.createBuffer({ size: MESH_UNIFORM_SIZE, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
          label: `native-scene-mesh-caster-uniform-${layer.layerId}-${resourceIndex}` });
        temporaryBuffers.push(uniformBuffer);
        const uniformData = buildMeshUniformData(mvp, modelMatrix, [1, 1, 1, 1], 1, true);
        device.queue.writeBuffer(uniformBuffer, 0, uniformData.buffer, uniformData.byteOffset, uniformData.byteLength);
        const morphPart = morphParts?.[resourceIndex];
        if (morphPart && morphUniforms) {
          this.morph.bind(device, pass, 'caster', morphPart, uniformBuffer, morphUniforms, this.meshSampler, this.defaultTextureView);
          continue;
        }
        pass.setPipeline(this.meshPipelineCaster);
        pass.setBindGroup(0, device.createBindGroup({ layout: this.meshBindGroupLayout, entries: [
          { binding: 0, resource: { buffer: uniformBuffer } },
          { binding: 1, resource: this.meshSampler },
          { binding: 2, resource: this.defaultTextureView },
        ], label: `native-scene-mesh-caster-${layer.layerId}-${resourceIndex}` }));
        pass.setVertexBuffer(0, resources.vertexBuffer);
        pass.setIndexBuffer(resources.indexBuffer, 'uint32');
        pass.drawIndexed(resources.indexCount);
      }
    }
    pass.end();
  }

  dispose(): void {
    this.meshPipelineOpaque = null;
    this.meshPipelineTransparent = null;
    this.meshPipelineWireframe = null;
    this.meshPipelineCaster = null;
    this.meshBindGroupLayout = null;
    this.strandShadowLayout = null;
    this.strandShadow.dispose();
    this.morph.dispose();
    this.meshSampler = null;
    for (const resources of this.primitiveCache.values()) {
      this.destroyResources(resources);
    }
    this.primitiveCache.clear();
    for (const resources of this.textCache.values()) {
      this.destroyResources(resources);
    }
    this.textCache.clear();
    for (const resourcesList of this.modelCache.values()) {
      for (const resources of resourcesList) {
        this.destroyResources(resources);
      }
    }
    this.modelCache.clear();
    this.defaultTexture?.destroy();
    this.defaultTexture = null;
    this.defaultTextureView = null;
    this.textMeshCache.clear();
  }

  pruneModelCache(activeModelUrls: Set<string>): void {
    for (const [modelCacheKey, resourcesList] of this.modelCache) {
      if (activeModelUrls.has(getModelCacheSourceUrl(modelCacheKey))) {
        continue;
      }
      for (const resources of resourcesList) {
        this.destroyResources(resources);
      }
      this.modelCache.delete(modelCacheKey);
    }
  }

  /**
   * The geometry the raster draws for `layer`, for the path tracer: object-space vertices
   * (position, normal, uv; 8 floats) and indices per primitive, its material plan and base color
   * texture. Null while a model is still loading.
   */
  pathTraceGeometry(device: GPUDevice, layer: SceneNativeMeshLayer, modelRuntimeCache: ModelRuntimeCache): PathTraceMeshPrimitive[] | null {
    const resources = this.getOrCreateResources(device, layer, modelRuntimeCache);
    const sources = resources && this.geometrySources(layer, modelRuntimeCache);
    if (!resources || !sources) return null;
    return sources.map((source, index) => {
      const gpu = resources[index] ?? resources[0];
      return { ...source, material: resolveMeshMaterialPlan(layer, gpu.baseColor, gpu.unlit === true),
        ...(gpu.textureView ? { textureView: gpu.textureView } : {}) };
    });
  }

  /** The fine geometry of a layer with the 3D Morph effect, one entry per drawn primitive; null without it. */
  private resolveMorph(device: GPUDevice, layer: SceneNativeMeshLayer, modelRuntimeCache: ModelRuntimeCache): MorphGpuGeometry[] | null {
    if (!layer.morph || !this.strandShadowLayout) return null;
    const sources = this.geometrySources(layer, modelRuntimeCache);
    if (!sources) return null;
    this.morph.prepare(device, this.depthFormat, this.strandShadowLayout);
    return this.morph.resolveGeometry(device, sources, layer.morph);
  }

  /** Object-space geometry per drawn primitive, in the order of getOrCreateResources. */
  private geometrySources(layer: SceneNativeMeshLayer, modelRuntimeCache: ModelRuntimeCache): MorphSource[] | null {
    if (layer.kind === 'primitive') {
      const geometry = createPrimitiveGeometry(layer.meshType);
      if (!geometry) return null;
      return [{ key: `primitive:${layer.meshType}`, vertices: geometry.vertices, indices: geometry.indices }];
    }
    if (layer.kind === 'text3d') {
      const geometry = this.textMeshCache.getOrCreate(layer.text3DProperties);
      return [{ key: `text:${this.textMeshCache.getKey(layer.text3DProperties)}`, vertices: geometry.vertices, indices: geometry.indices }];
    }
    const runtime = layer.modelUrl ? modelRuntimeCache.get(layer.modelUrl) : undefined;
    if (!runtime) return null;
    const selected = getSelectedModelPrimitiveIndex(layer);
    return selected !== undefined && runtime.primitives[selected]
      ? [{ key: `model:${layer.modelUrl}:${selected}`, vertices: runtime.primitives[selected].centeredVertices ?? runtime.primitives[selected].vertices,
        indices: runtime.primitives[selected].indices }]
      : runtime.primitives.map((primitive, index) => ({ key: `model:${layer.modelUrl}:all:${index}`, vertices: primitive.vertices, indices: primitive.indices }));
  }

  private getOrCreateResources(
    device: GPUDevice,
    layer: SceneNativeMeshLayer,
    modelRuntimeCache: ModelRuntimeCache,
  ): PrimitiveGpuResources[] | null {
    if (layer.kind === 'primitive') {
      const cached = this.primitiveCache.get(layer.meshType);
      if (cached) {
        return [cached];
      }

      const geometry = createPrimitiveGeometry(layer.meshType);
      if (!geometry) {
        return null;
      }

      const resources = this.createGpuResources(device, geometry, `native-scene-primitive-${layer.meshType}`);
      this.primitiveCache.set(layer.meshType, resources);
      return [resources];
    }

    if (layer.kind === 'text3d') {
      const textKey = this.textMeshCache.getKey(layer.text3DProperties);
      const cached = this.textCache.get(textKey);
      if (cached) {
        return [cached];
      }

      const geometry = this.textMeshCache.getOrCreate(layer.text3DProperties);
      const resources = this.createGpuResources(device, geometry, `native-scene-text-${layer.layerId}`);
      this.textCache.set(textKey, resources);
      return [resources];
    }

    if (!layer.modelUrl) {
      return null;
    }

    const selectedIndex = getSelectedModelPrimitiveIndex(layer);
    const cacheKey = selectedIndex === undefined
      ? layer.modelUrl
      : `${layer.modelUrl}|primitive:${selectedIndex}`;
    const cached = this.modelCache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const runtime = modelRuntimeCache.get(layer.modelUrl);
    if (!runtime || runtime.primitives.length === 0) {
      return null;
    }

    const selectedPrimitive = selectedIndex !== undefined ? runtime.primitives[selectedIndex] : undefined;
    if (selectedPrimitive) {
      const resources = this.createGpuResources(
        device,
        {
          vertices: selectedPrimitive.centeredVertices ?? selectedPrimitive.vertices,
          indices: selectedPrimitive.indices,
          edgeIndices: buildEdgeIndices(selectedPrimitive.indices),
        },
        `native-scene-model-${layer.layerId}-${selectedIndex}`,
        selectedPrimitive.baseColor,
        selectedPrimitive.baseColorTexture,
        selectedPrimitive.unlit,
      );
      this.modelCache.set(cacheKey, [resources]);
      return [resources];
    }

    const resourcesList = runtime.primitives.map((primitive, primitiveIndex) => this.createGpuResources(
      device,
      {
        vertices: primitive.vertices,
        indices: primitive.indices,
        edgeIndices: buildEdgeIndices(primitive.indices),
      },
      `native-scene-model-${layer.layerId}-${primitiveIndex}`,
      primitive.baseColor,
      primitive.baseColorTexture,
      primitive.unlit,
    ));
    this.modelCache.set(cacheKey, resourcesList);
    return resourcesList;
  }

  private createGpuResources(
    device: GPUDevice,
    geometry: PrimitiveGeometryData,
    label: string,
    baseColor?: readonly [number, number, number, number],
    baseColorTexture?: ModelRuntimeTexture,
    unlit = false,
  ): PrimitiveGpuResources {
    const vertexBuffer = device.createBuffer({
      size: geometry.vertices.byteLength,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
      label: `${label}-vertex`,
    });
    device.queue.writeBuffer(
      vertexBuffer,
      0,
      geometry.vertices.buffer,
      geometry.vertices.byteOffset,
      geometry.vertices.byteLength,
    );

    const indexBuffer = device.createBuffer({
      size: geometry.indices.byteLength,
      usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
      label: `${label}-index`,
    });
    device.queue.writeBuffer(
      indexBuffer,
      0,
      geometry.indices.buffer,
      geometry.indices.byteOffset,
      geometry.indices.byteLength,
    );

    const edgeIndexBuffer = device.createBuffer({
      size: geometry.edgeIndices.byteLength,
      usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
      label: `${label}-edge-index`,
    });
    device.queue.writeBuffer(
      edgeIndexBuffer,
      0,
      geometry.edgeIndices.buffer,
      geometry.edgeIndices.byteOffset,
      geometry.edgeIndices.byteLength,
    );

    const texture = baseColorTexture
      ? this.createTextureResource(device, baseColorTexture, label)
      : null;

    return {
      vertexBuffer,
      indexBuffer,
      indexCount: geometry.indices.length,
      edgeIndexBuffer,
      edgeIndexCount: geometry.edgeIndices.length,
      ...(baseColor ? { baseColor } : {}),
      ...(unlit ? { unlit: true } : {}),
      ...(texture ? { texture, textureView: texture.createView() } : {}),
    };
  }

  private createTextureResource(
    device: GPUDevice,
    texture: ModelRuntimeTexture,
    label: string,
  ): GPUTexture | null {
    if (texture.width <= 0 || texture.height <= 0) {
      return null;
    }

    const size = fitTextureSize(device, texture.width, texture.height);
    const gpuTexture = device.createTexture({
      size,
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
      label: `${label}-base-color-texture`,
    });
    device.queue.copyExternalImageToTexture(
      { source: texture.image },
      { texture: gpuTexture },
      size,
    );
    return gpuTexture;
  }

  private ensureDefaultTexture(device: GPUDevice): void {
    if (this.defaultTexture && this.defaultTextureView) {
      return;
    }

    this.defaultTexture?.destroy();
    this.defaultTexture = device.createTexture({
      size: { width: 1, height: 1 },
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      label: 'native-scene-mesh-default-texture',
    });
    device.queue.writeTexture?.(
      { texture: this.defaultTexture },
      new Uint8Array([255, 255, 255, 255]),
      { bytesPerRow: 4 },
      { width: 1, height: 1 },
    );
    this.defaultTextureView = this.defaultTexture.createView();
  }

  private destroyResources(resources: PrimitiveGpuResources): void {
    resources.vertexBuffer.destroy();
    resources.indexBuffer.destroy();
    resources.edgeIndexBuffer.destroy();
    resources.texture?.destroy();
  }
}
