// DXV RuntimeFrameProvider on CodecFrameProviderBase (queue, epochs, prefetch,
// exact seek). Packets come from the shared texture-codec demux; a dedicated
// worker unpacks them and returns either a GPU-backed VideoFrame (BC blocks
// decoded by WebGPU) or RGBA from its CPU decoder.

import {
  CodecFrameProviderBase,
  normalizeError,
  type CodecFrameProviderBaseOptions,
  type CodecPacketReader,
} from '../codec/CodecFrameProviderBase';
import {
  TexturePacketSource,
  type TexturePacket,
  type TexturePacketReader,
} from '../codec/TexturePacketSource';
import type {
  DxvDecodeWorkerRequest,
  DxvDecodeWorkerResponse,
} from '../../../workers/dxvDecodeWorker';
import { dxvFourCC, type DxvFourCC, type DxvTextureFormat } from '../../dxv/core/formats';
import { Logger } from '../../logger';
import { flags } from '../../../engine/featureFlags';

const log = Logger.create('DxvFrameProvider');

export type DxvPacketReader = TexturePacketReader<DxvFourCC>;

export interface DxvFrameProviderOptions extends CodecFrameProviderBaseOptions {
  fourCC: DxvFourCC;
  /** Try the WebGPU decode path (default: the dxvGpuDecode feature flag). */
  gpu?: boolean;
  packetSourceFactory?: (file: File, expectedFourCC: DxvFourCC) => Promise<DxvPacketReader>;
}

const DXV_FAMILY = { label: 'DXV', fourCC: dxvFourCC };

interface DecodedFrame {
  frame: VideoFrame;
  format: DxvTextureFormat;
  hasAlpha: boolean;
  path: 'gpu' | 'cpu';
}

/** Request/response client for the decode worker. Session-owned. */
class DxvDecodeWorkerClient {
  private readonly worker: Worker;
  private readonly pending = new Map<number, {
    resolve: (value: DxvDecodeWorkerResponse & { ok: true }) => void;
    reject: (error: Error) => void;
  }>();
  private nextId = 1;
  private terminated = false;
  gpuFallbackReason: string | null = null;

  constructor() {
    this.worker = new Worker(new URL('../../../workers/dxvDecodeWorker.ts', import.meta.url), {
      type: 'module',
      name: 'dxv-decode',
    });
    this.worker.onmessage = (event: MessageEvent<DxvDecodeWorkerResponse>) => {
      const response = event.data;
      const entry = this.pending.get(response.id);
      if (!entry) {
        if (response.ok && response.kind === 'frame') response.frame.close();
        return;
      }
      this.pending.delete(response.id);
      if (response.ok) entry.resolve(response);
      else entry.reject(new Error(response.error));
    };
    this.worker.onerror = (event) => {
      const error = new Error(`DXV decode worker error: ${event.message}`);
      for (const entry of this.pending.values()) entry.reject(error);
      this.pending.clear();
    };
  }

  get queueSize(): number {
    return this.pending.size;
  }

  async decode(packet: TexturePacket, width: number, height: number, gpu: boolean): Promise<DecodedFrame> {
    if (this.terminated) throw new Error('DXV decode worker is terminated');
    const id = this.nextId++;
    // The demuxer may reuse packet storage; copy so the transfer stays safe.
    const copy = packet.data.slice();
    const request: DxvDecodeWorkerRequest = {
      id,
      packet: copy.buffer as ArrayBuffer,
      width,
      height,
      timestamp: packet.microsecondTimestamp,
      duration: packet.microsecondDuration,
      gpu,
    };
    const response = await new Promise<DxvDecodeWorkerResponse & { ok: true }>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage(request, [request.packet]);
    });
    if (response.kind === 'frame') {
      return { frame: response.frame, format: response.format, hasAlpha: response.hasAlpha, path: 'gpu' };
    }
    if (response.gpuFallbackReason) {
      this.gpuFallbackReason = response.gpuFallbackReason;
      log.warn('DXV GPU decode unavailable, decoding on the CPU', { reason: response.gpuFallbackReason });
    }
    const frame = new VideoFrame(new Uint8Array(response.rgba), {
      format: 'RGBA',
      codedWidth: width,
      codedHeight: height,
      colorSpace: { primaries: 'bt709', transfer: 'iec61966-2-1', matrix: 'rgb', fullRange: true },
      timestamp: packet.microsecondTimestamp,
      ...(packet.microsecondDuration > 0 ? { duration: packet.microsecondDuration } : {}),
    });
    return { frame, format: response.format, hasAlpha: response.hasAlpha, path: 'cpu' };
  }

  terminate(): void {
    if (this.terminated) return;
    this.terminated = true;
    const error = new Error('DXV decode worker terminated');
    for (const entry of this.pending.values()) entry.reject(error);
    this.pending.clear();
    this.worker.terminate();
  }
}

export class DxvFrameProvider extends CodecFrameProviderBase<TexturePacket, DxvFrameProviderOptions> {
  readonly backend = 'dxv' as const;
  protected readonly label = 'DXV';
  protected readonly packetLabel = 'DXV packet';

  private decoder: DxvDecodeWorkerClient | null = null;
  private lastFrame: Omit<DecodedFrame, 'frame'> | null = null;
  private gpuFrameCount = 0;
  private cpuFrameCount = 0;
  private reportedPath: 'gpu' | 'cpu' | null = null;

  protected async initializeResources(): Promise<CodecPacketReader<TexturePacket>> {
    const sourceFactory = this.options.packetSourceFactory
      ?? ((file, fourCC) => TexturePacketSource.open(file, DXV_FAMILY, fourCC));
    const packetSource = await this.withLoadTimeout(
      sourceFactory(this.options.file, this.options.fourCC),
      'demux initialization',
      (lateSource) => lateSource.dispose(),
    );
    this.packetSource = packetSource;
    this.decoder = new DxvDecodeWorkerClient();
    return packetSource;
  }

  protected hasDecoder(): boolean {
    return this.decoder !== null;
  }

  protected getBackendDebugInfo() {
    return {
      codec: `dxv:${this.options.fourCC}${this.lastFrame ? `:${this.lastFrame.format}` : ''}`,
      hwAccel: this.lastFrame?.path === 'gpu' ? 'webgpu-bc' : 'cpu-worker',
      decodeQueueSize: this.decoder?.queueSize ?? 0,
      lastFrameHadAlpha: this.lastFrame?.hasAlpha ?? false,
      gpuFrameCount: this.gpuFrameCount,
      cpuFrameCount: this.cpuFrameCount,
      ...(this.cpuFallbackReason() ? { fallbackReason: this.cpuFallbackReason() } : {}),
    };
  }

  /** Why frames decode on the CPU, or null while the GPU path is in use (or not yet tried). */
  private cpuFallbackReason(): string | null {
    if (!this.gpuRequested()) return 'GPU decode is switched off (flags.dxvGpuDecode)';
    return this.decoder?.gpuFallbackReason ?? null;
  }

  private gpuRequested(): boolean {
    return this.options.gpu ?? flags.dxvGpuDecode;
  }

  /** One log line per file and path, so a silent GPU failure is visible (Linux/Mesa rule). */
  private notePath(path: 'gpu' | 'cpu', format: DxvTextureFormat): void {
    if (path === 'gpu') this.gpuFrameCount++;
    else this.cpuFrameCount++;
    if (this.reportedPath === path) return;
    this.reportedPath = path;
    const name = this.options.file.name;
    if (path === 'gpu') {
      log.info(`DXV "${name}" (${format}) decodes on the GPU (BC textures, verified against the CPU decode)`);
    } else {
      log.info(`DXV "${name}" (${format}) decodes on the CPU: ${this.cpuFallbackReason() ?? 'unknown reason'}`);
    }
  }

  protected async decodePacketToFrame(packet: TexturePacket): Promise<VideoFrame> {
    const decoder = this.decoder;
    const metadata = this.packetSource?.metadata;
    if (!decoder || !metadata) throw new Error('DXV decoder is unavailable');
    const decoded = await decoder.decode(packet, metadata.width, metadata.height, this.gpuRequested());
    this.lastFrame = { format: decoded.format, hasAlpha: decoded.hasAlpha, path: decoded.path };
    this.notePath(decoded.path, decoded.format);
    return decoded.frame;
  }

  protected async releaseDecoderResources(): Promise<void> {
    const decoder = this.decoder;
    this.decoder = null;
    try { decoder?.terminate(); } catch { /* best-effort */ }
  }
}

export async function createDxvFrameProvider(
  options: DxvFrameProviderOptions,
): Promise<DxvFrameProvider | null> {
  const provider = new DxvFrameProvider(options);
  try {
    await provider.load();
    return provider;
  } catch (error) {
    options.onError?.(normalizeError(error));
    await provider.destroyAsync();
    return null;
  }
}
