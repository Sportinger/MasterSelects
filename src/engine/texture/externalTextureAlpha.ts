import { Logger } from '../../services/logger';
import { supportsExternalTextures } from './externalTextureSupport';

const log = Logger.create('ExternalTextureAlpha');

/**
 * How a WebGPU implementation hands out the colour of an imported video frame
 * with alpha. WebGPU promises straight colour, but Chrome samples external
 * textures premultiplied (RGBA 200,100,50,128 reads back as 100,50,25,128),
 * while the compositor and every effect work with straight colour. On such
 * devices frames that can carry alpha are copied instead of imported (see
 * `mustCopyVideoForAlpha`); opaque video keeps its zero-copy import, bit for bit.
 */
export type ExternalTextureAlphaMode = 'premultiplied' | 'straight' | 'unknown';

export interface ExternalTextureAlphaReport {
  mode: ExternalTextureAlphaMode;
  /** The sampled test pixel, or why there is none. */
  detail: string;
}

const PROBE_SIZE = 4;
const PROBE_PIXEL = [200, 100, 50, 128] as const;
const PROBE_TIMEOUT_MS = 2000;

const reports = new WeakMap<GPUDevice, ExternalTextureAlphaReport>();
/** The probe's own frame must be imported, whatever the copy rule says. */
const probeFrames = new WeakSet<VideoFrame>();
const pending = new WeakMap<GPUDevice, Promise<ExternalTextureAlphaReport>>();
let lastReport: ExternalTextureAlphaReport | null = null;

const PROBE_SHADER = /* wgsl */`
@group(0) @binding(0) var probeTexture: texture_external;
@group(0) @binding(1) var probeSampler: sampler;
@vertex fn vertexMain(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  var corners = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  return vec4f(corners[i], 0.0, 1.0);
}
@fragment fn fragmentMain(@builtin(position) position: vec4f) -> @location(0) vec4f {
  return textureSampleBaseClampToEdge(probeTexture, probeSampler, position.xy / ${PROBE_SIZE}.0);
}
`;

/** Classifies a sampled test pixel; exported for tests. */
export function classifyExternalAlphaSample(pixel: ArrayLike<number>): ExternalTextureAlphaMode {
  const [r, g, b, a] = [pixel[0], pixel[1], pixel[2], pixel[3]];
  if (Math.abs(a - PROBE_PIXEL[3]) > 2) return 'unknown';
  const near = (values: number[]) => values.every((value, i) => Math.abs([r, g, b][i] - value) <= 3);
  if (near([PROBE_PIXEL[0], PROBE_PIXEL[1], PROBE_PIXEL[2]])) return 'straight';
  if (near(PROBE_PIXEL.slice(0, 3).map(c => Math.round((c * PROBE_PIXEL[3]) / 255)))) return 'premultiplied';
  return 'unknown';
}

async function samplePixel(device: GPUDevice): Promise<Uint8Array> {
  const pixels = new Uint8Array(PROBE_SIZE * PROBE_SIZE * 4);
  for (let i = 0; i < pixels.length; i += 4) pixels.set(PROBE_PIXEL, i);
  const frame = new VideoFrame(pixels, { format: 'RGBA', codedWidth: PROBE_SIZE, codedHeight: PROBE_SIZE, timestamp: 0 });
  probeFrames.add(frame);
  const target = device.createTexture({
    label: 'external-alpha-probe',
    size: [PROBE_SIZE, PROBE_SIZE],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
  });
  const readback = device.createBuffer({ size: 256 * PROBE_SIZE, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  try {
    const module = device.createShaderModule({ label: 'external-alpha-probe', code: PROBE_SHADER });
    const pipeline = device.createRenderPipeline({
      label: 'external-alpha-probe',
      layout: 'auto',
      vertex: { module, entryPoint: 'vertexMain' },
      fragment: { module, entryPoint: 'fragmentMain', targets: [{ format: 'rgba8unorm' }] },
    });
    const bindGroup = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: device.importExternalTexture({ source: frame }) },
        { binding: 1, resource: device.createSampler() },
      ],
    });
    const encoder = device.createCommandEncoder({ label: 'external-alpha-probe' });
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view: target.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.draw(3);
    pass.end();
    encoder.copyTextureToBuffer({ texture: target }, { buffer: readback, bytesPerRow: 256 }, [PROBE_SIZE, PROBE_SIZE]);
    device.queue.submit([encoder.finish()]);
    await readback.mapAsync(GPUMapMode.READ);
    const sample = new Uint8Array(readback.getMappedRange()).slice(0, 4);
    readback.unmap();
    return sample;
  } finally {
    frame.close();
    target.destroy();
    readback.destroy();
  }
}

async function measure(device: GPUDevice): Promise<ExternalTextureAlphaReport> {
  if (!supportsExternalTextures(device)) return { mode: 'straight', detail: 'no external textures; video frames are copied straight' };
  if (typeof VideoFrame === 'undefined') return { mode: 'unknown', detail: 'VideoFrame is not available here' };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const sample = await Promise.race([
      samplePixel(device),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`no result after ${PROBE_TIMEOUT_MS} ms`)), PROBE_TIMEOUT_MS); }),
    ]);
    const mode = classifyExternalAlphaSample(sample);
    return { mode, detail: `RGBA ${PROBE_PIXEL.join(',')} sampled as ${[...sample].join(',')}` };
  } catch (error) {
    return { mode: 'unknown', detail: `measurement failed: ${error instanceof Error ? error.message : String(error)}` };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Measures once per device how external textures deliver alpha; the engine
 * awaits it while creating its resources. The result is logged and shown in
 * getStats. When it cannot be measured, frames with alpha are copied.
 */
export function measureExternalTextureAlpha(device: GPUDevice): Promise<ExternalTextureAlphaReport> {
  const known = reports.get(device);
  if (known) return Promise.resolve(known);
  let running = pending.get(device);
  if (!running) {
    running = measure(device).then(report => {
      reports.set(device, report);
      pending.delete(device);
      lastReport = report;
      if (report.mode === 'unknown') {
        log.warn(`External texture alpha could not be measured (${report.detail}); video frames with alpha are copied instead of imported`);
      } else {
        log.info(`External textures deliver ${report.mode} alpha (${report.detail})${report.mode === 'premultiplied' ? '; video frames with alpha are copied straight instead' : ''}`);
      }
      return report;
    });
    pending.set(device, running);
  }
  return running;
}

/** The measured mode, or 'unknown' before (or without) a measurement. */
export function externalTextureAlphaMode(device: GPUDevice): ExternalTextureAlphaMode {
  return reports.get(device)?.mode ?? 'unknown';
}

/** The last measurement on any device, for stats. */
export function lastExternalTextureAlphaReport(): ExternalTextureAlphaReport | null {
  return lastReport;
}

/**
 * Whether a decoded frame's pixel format carries alpha. Only formats that name
 * an alpha plane count: a null format (frames whose GPU backing is not exposed,
 * as from hardware decoders) is treated as opaque, so ordinary video keeps its
 * zero-copy import.
 */
export function videoFrameFormatHasAlpha(format: VideoPixelFormat | null | undefined): boolean {
  return format === 'RGBA' || format === 'BGRA' || (!!format && /^I4\d\dA/.test(format));
}

/**
 * Whether a frame has to be copied (straight, `copyExternalImageToTexture`)
 * instead of imported, because this device would hand its alpha out
 * premultiplied (measured in Chrome for VideoFrames of every kind and for video
 * elements playing VP9 with alpha). Opaque video always imports zero-copy,
 * unchanged; so does everything on a device measured to deliver straight alpha.
 * Unmeasured devices copy alpha video: slower, but never too dark.
 */
export function mustCopyVideoForAlpha(device: GPUDevice, source: HTMLVideoElement | VideoFrame): boolean {
  if (typeof VideoFrame === 'undefined' || externalTextureAlphaMode(device) === 'straight') return false;
  if (source instanceof VideoFrame) return !probeFrames.has(source) && videoFrameFormatHasAlpha(source.format);
  return videoElementHasAlpha(source);
}

const videoElementAlpha = new WeakMap<HTMLVideoElement, { src: string; alpha: boolean }>();

/**
 * Whether a video element plays a stream with alpha (VP9 alpha in WebM shows as
 * I420A). Read once per element and source from a frame of it (about 0.04 ms in
 * Chrome); before its first frame, or where no frame can be taken, it counts as opaque.
 */
function videoElementHasAlpha(video: HTMLVideoElement): boolean {
  const src = video.currentSrc || video.src;
  const known = videoElementAlpha.get(video);
  if (known && known.src === src) return known.alpha;
  if (video.readyState < 2 || !video.videoWidth) return false;
  let alpha = false;
  try {
    const frame = new VideoFrame(video, { timestamp: 0 });
    alpha = videoFrameFormatHasAlpha(frame.format);
    frame.close();
  } catch {
    alpha = false;
  }
  videoElementAlpha.set(video, { src, alpha });
  if (alpha) log.info('Video element with alpha: its frames are copied straight instead of imported');
  return alpha;
}
