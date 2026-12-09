// DxvGpuDecoder: uploads the BC blocks of a DXV frame as compressed WebGPU
// textures and turns them into pixels on the GPU. Only the DXV unpacking runs
// on the CPU. Needs the 'texture-compression-bc' feature (desktop GPUs).
//
// Output is premultiplied RGBA, ready for a premultiplied canvas: DXT5 frames
// already store premultiplied color, YG10 is multiplied in the shader. The
// YCoCg formats use the same 9-3-3-1 chroma upsampling as the CPU decoder.

import { parseDxvFrame, type DxvFrameTextures } from './frame';
import type { DxvTextureFormat } from './formats';

/* WebGPU flag values, spelled out so the module also loads where the GPU* globals are missing. */
const TEXTURE_COPY_DST = 0x02;
const TEXTURE_BINDING = 0x04;
const TEXTURE_RENDER_ATTACHMENT = 0x10;
const BUFFER_UNIFORM = 0x40;
const BUFFER_COPY_DST = 0x08;

const SHADER = /* wgsl */ `
struct Params { mode: u32, width: u32, height: u32, pad: u32, chromaSize: vec2<u32>, pad2: vec2<u32> };
@group(0) @binding(0) var plane0: texture_2d<f32>;
@group(0) @binding(1) var plane1: texture_2d<f32>;
@group(0) @binding(2) var<uniform> params: Params;

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> {
  let uv = vec2<f32>(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4<f32>(uv * 2.0 - 1.0, 0.0, 1.0);
}

fn chroma(p: vec2<i32>) -> vec2<f32> {
  let size = vec2<i32>(params.chromaSize);
  let near = min(p >> vec2<u32>(1u), size - 1);
  let step = select(vec2<i32>(-1), vec2<i32>(1), (p & vec2<i32>(1)) == vec2<i32>(1));
  let far = clamp(near + step, vec2<i32>(0), size - 1);
  let sum = 9.0 * textureLoad(plane1, near, 0).rg
    + 3.0 * textureLoad(plane1, vec2<i32>(far.x, near.y), 0).rg
    + 3.0 * textureLoad(plane1, vec2<i32>(near.x, far.y), 0).rg
    + textureLoad(plane1, far, 0).rg;
  return floor(sum * 255.0 / 16.0 + 0.5) - 128.0;
}

@fragment fn fs(@builtin(position) position: vec4<f32>) -> @location(0) vec4<f32> {
  let p = vec2<i32>(position.xy);
  let texel = textureLoad(plane0, p, 0);
  if (params.mode == 0u) { return vec4<f32>(texel.rgb, 1.0); }
  if (params.mode == 1u) { return texel; }
  let y = floor(texel.r * 255.0 + 0.5);
  let alpha = select(1.0, texel.g, params.mode == 3u);
  let c = chroma(p);
  let co = c.x;
  let cg = c.y;
  let rgb = clamp(vec3<f32>(y + co - cg, y + cg, y - co - cg), vec3<f32>(0.0), vec3<f32>(255.0)) / 255.0;
  return vec4<f32>(rgb * alpha, alpha);
}
`;

const MODE: Record<DxvTextureFormat, number> = { dxt1: 0, dxt5: 1, ycg6: 2, yg10: 3 };

/** Options of DxvGpuDecoder.create(): the movie's size and optionally your own device. */
export interface DxvGpuDecoderOptions {
  width: number;
  height: number;
  /** Must have 'texture-compression-bc' enabled. By default the decoder requests its own device. */
  device?: GPUDevice;
}

interface PlaneSpec {
  format: GPUTextureFormat;
  width: number;
  height: number;
  bytesPerRow: number;
  data: Uint8Array;
}

function planeSpecs(t: DxvFrameTextures): PlaneSpec[] {
  const blocksX = t.codedWidth / 4;
  const main: Record<DxvTextureFormat, [GPUTextureFormat, number]> = {
    dxt1: ['bc1-rgba-unorm', 8],
    dxt5: ['bc3-rgba-unorm', 16],
    ycg6: ['bc4-r-unorm', 8],
    yg10: ['bc5-rg-unorm', 16],
  };
  const [format, blockBytes] = main[t.format];
  const planes: PlaneSpec[] = [{
    format,
    width: t.codedWidth,
    height: t.codedHeight,
    bytesPerRow: blocksX * blockBytes,
    data: t.texture,
  }];
  if (t.chroma) {
    const chromaBlocksX = Math.floor(t.chromaWidth / 4);
    const chromaBlocksY = Math.floor(t.chromaHeight / 4);
    planes.push({
      format: 'bc5-rg-unorm',
      width: chromaBlocksX * 4,
      height: chromaBlocksY * 4,
      bytesPerRow: chromaBlocksX * 16,
      data: t.chroma,
    });
  }
  return planes;
}

/**
 * Decodes DXV samples on the GPU into a render target (rgba8unorm or
 * bgra8unorm), for example a premultiplied WebGPU canvas.
 */
export class DxvGpuDecoder {
  readonly width: number;
  readonly height: number;
  readonly device: GPUDevice;
  /** Format of the last decoded frame. */
  format: DxvTextureFormat | null = null;
  private readonly ownsDevice: boolean;
  private readonly module: GPUShaderModule;
  private readonly params: GPUBuffer;
  private readonly pipelines = new Map<GPUTextureFormat, GPURenderPipeline>();
  private readonly planes = new Map<string, GPUTexture>();
  private lostReason: string | null = null;
  private destroyed = false;

  private constructor(options: DxvGpuDecoderOptions, device: GPUDevice, ownsDevice: boolean) {
    this.width = options.width;
    this.height = options.height;
    this.device = device;
    this.ownsDevice = ownsDevice;
    this.module = device.createShaderModule({ label: 'dxv decode', code: SHADER });
    this.params = device.createBuffer({ label: 'dxv params', size: 32, usage: BUFFER_UNIFORM | BUFFER_COPY_DST });
    void device.lost.then((info) => {
      this.lostReason = info.message || info.reason || 'unknown';
    });
  }

  /** Rejects with the reason when WebGPU or BC textures are unavailable. */
  static async create(options: DxvGpuDecoderOptions): Promise<DxvGpuDecoder> {
    const side = Math.max(Math.ceil(options.width / 16) * 16, Math.ceil(options.height / 4) * 4);
    if (options.device) {
      if (!options.device.features.has('texture-compression-bc')) {
        throw new Error("the given GPUDevice was created without 'texture-compression-bc'");
      }
      if (options.device.limits.maxTextureDimension2D < side) {
        throw new Error(`the given GPUDevice allows textures up to ${options.device.limits.maxTextureDimension2D} px, the frame needs ${side}`);
      }
      return new DxvGpuDecoder(options, options.device, false);
    }
    const gpu = (globalThis.navigator as Navigator | undefined)?.gpu;
    if (!gpu) throw new Error('WebGPU is not available');
    const adapter = await gpu.requestAdapter();
    if (!adapter) throw new Error('no WebGPU adapter');
    if (!adapter.features.has('texture-compression-bc')) {
      throw new Error("the GPU has no 'texture-compression-bc'");
    }
    if (adapter.limits.maxTextureDimension2D < side) {
      throw new Error(`the GPU allows textures up to ${adapter.limits.maxTextureDimension2D} px, the frame needs ${side}`);
    }
    const device = await adapter.requestDevice({
      label: 'dxv decode',
      requiredFeatures: ['texture-compression-bc'],
      requiredLimits: { maxTextureDimension2D: Math.max(8192, side) },
    });
    return new DxvGpuDecoder(options, device, true);
  }

  /** Why the device was lost, or null while it is alive. */
  get lost(): string | null {
    return this.lostReason;
  }

  private pipeline(format: GPUTextureFormat): GPURenderPipeline {
    let pipeline = this.pipelines.get(format);
    if (!pipeline) {
      pipeline = this.device.createRenderPipeline({
        label: `dxv decode ${format}`,
        layout: 'auto',
        vertex: { module: this.module, entryPoint: 'vs' },
        fragment: { module: this.module, entryPoint: 'fs', targets: [{ format }] },
      });
      this.pipelines.set(format, pipeline);
    }
    return pipeline;
  }

  private planeTexture(index: number, spec: PlaneSpec): GPUTexture {
    const key = `${index}:${spec.format}:${spec.width}x${spec.height}`;
    let texture = this.planes.get(key);
    if (!texture) {
      texture = this.device.createTexture({
        label: `dxv plane ${key}`,
        size: { width: spec.width, height: spec.height },
        format: spec.format,
        usage: TEXTURE_BINDING | TEXTURE_COPY_DST,
      });
      this.planes.set(key, texture);
    }
    return texture;
  }

  /** Decode one sample into `target` (width x height, rgba8unorm or bgra8unorm, RENDER_ATTACHMENT). */
  decode(sample: Uint8Array, target: GPUTexture): void {
    if (this.destroyed) throw new Error('DxvGpuDecoder is destroyed');
    // A lost device accepts every call and does nothing: a frozen or black picture.
    if (this.lostReason) throw new Error(`WebGPU device lost: ${this.lostReason}`);
    if (!(target.usage & TEXTURE_RENDER_ATTACHMENT)) throw new Error('DXV GPU target is not a render attachment');
    const textures = parseDxvFrame(sample, this.width, this.height);
    const specs = planeSpecs(textures);
    const views = specs.map((spec, index) => {
      const texture = this.planeTexture(index, spec);
      this.device.queue.writeTexture(
        { texture },
        spec.data as Uint8Array<ArrayBuffer>,
        { bytesPerRow: spec.bytesPerRow, rowsPerImage: spec.height / 4 },
        { width: spec.width, height: spec.height },
      );
      return texture.createView();
    });
    // Clamp chroma reads where the CPU decoder's cropped planes end, so both upsample alike.
    const chromaWidth = Math.min(Math.ceil(this.width / 2), specs[1]?.width ?? 1);
    const chromaHeight = Math.min(Math.ceil(this.height / 2), specs[1]?.height ?? 1);
    this.device.queue.writeBuffer(this.params, 0, new Uint32Array([
      MODE[textures.format], this.width, this.height, 0, chromaWidth, chromaHeight, 0, 0,
    ]));
    const pipeline = this.pipeline(target.format);
    const bindGroup = this.device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: views[0] },
        { binding: 1, resource: views[1] ?? views[0] },
        { binding: 2, resource: { buffer: this.params } },
      ],
    });
    const commands = this.device.createCommandEncoder({ label: 'dxv decode' });
    const pass = commands.beginRenderPass({
      colorAttachments: [{ view: target.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.draw(3);
    pass.end();
    this.device.queue.submit([commands.finish()]);
    this.format = textures.format;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.params.destroy();
    for (const plane of this.planes.values()) plane.destroy();
    if (this.ownsDevice) this.device.destroy();
  }
}
