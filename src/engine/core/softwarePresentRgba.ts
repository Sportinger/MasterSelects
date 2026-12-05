import { Logger } from '../../services/logger';

const log = Logger.create('SoftwarePresentRgba');

/**
 * GPU side of Linux software presentation: turns the preview's BGRA output into RGBA bytes
 * before the readback, so the main thread can hand the mapped buffer to putImageData as it is.
 *
 * The red/blue swap used to run in JavaScript on every present (about 2.5 ms per 1080p frame,
 * plus an 8 MB array per frame for the garbage collector). On the GPU it is one tiny pass.
 * The pipeline is created asynchronously; until it is ready, or if the device refuses it,
 * SoftwareOutputCanvas swaps on the CPU.
 */
const SHADER = /* wgsl */ `
@group(0) @binding(0) var source: texture_2d<f32>;

@vertex
fn vs(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let corner = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  return vec4f(corner * 2.0 - 1.0, 0.0, 1.0);
}

@fragment
fn fs(@builtin(position) position: vec4f) -> @location(0) vec4f {
  return textureLoad(source, vec2i(position.xy), 0);
}
`;

type PipelineState = { pipeline: GPURenderPipeline | null; failed: boolean };
const pipelines = new WeakMap<GPUDevice, PipelineState>();

/** The conversion pipeline of this device once it is ready; null while it is created or unavailable. */
function getPipeline(device: GPUDevice): GPURenderPipeline | null {
  let state = pipelines.get(device);
  if (!state) {
    state = { pipeline: null, failed: false };
    pipelines.set(device, state);
    const entry = state;
    try {
      const module = device.createShaderModule({ label: 'software-present-rgba', code: SHADER });
      device.createRenderPipelineAsync({
        label: 'software-present-rgba',
        layout: 'auto',
        vertex: { module, entryPoint: 'vs' },
        fragment: { module, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] },
        primitive: { topology: 'triangle-list' },
      }).then((pipeline) => { entry.pipeline = pipeline; }, (error: unknown) => {
        entry.failed = true;
        log.warn('GPU colour conversion for software presentation is unavailable; converting on the CPU', error);
      });
    } catch (error) {
      entry.failed = true;
      log.warn('GPU colour conversion for software presentation is unavailable; converting on the CPU', error);
    }
  }
  return state.pipeline;
}

/** Converts one output texture (8-bit unorm with TEXTURE_BINDING) into an RGBA copy. */
export class SoftwarePresentRgbaPass {
  private readonly device: GPUDevice;
  private source: GPUTexture | null = null;
  private target: GPUTexture | null = null;
  private bindGroup: GPUBindGroup | null = null;

  constructor(device: GPUDevice) {
    this.device = device;
    getPipeline(device);
  }

  /**
   * Encodes the conversion and returns the RGBA texture to read back, or null when the pass is
   * not available (yet): the caller then reads the source as it is.
   */
  encode(encoder: GPUCommandEncoder, source: GPUTexture): GPUTexture | null {
    const pipeline = getPipeline(this.device);
    if (!pipeline) return null;
    if (source !== this.source || !this.target || !this.bindGroup) {
      this.target?.destroy();
      this.target = this.device.createTexture({
        label: 'software-present-rgba',
        size: [source.width, source.height],
        format: 'rgba8unorm',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
      });
      this.bindGroup = this.device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [{ binding: 0, resource: source.createView() }],
      });
      this.source = source;
    }
    const pass = encoder.beginRenderPass({
      label: 'software-present-rgba',
      colorAttachments: [{ view: this.target.createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } }],
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, this.bindGroup);
    pass.draw(3);
    pass.end();
    return this.target;
  }

  destroy(): void {
    this.target?.destroy();
    this.target = null;
    this.source = null;
    this.bindGroup = null;
  }
}
