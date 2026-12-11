import { Logger } from '../../logger';
import { CodecFrameProviderBase, closeVideoFrame, normalizeError, type CodecFrameProviderBaseOptions } from '../codec/CodecFrameProviderBase';
import { GopDecodeEngine, GopFrameNotProducedError, type GopDecodeMode } from '../codec/GopDecodeEngine';
import type { GopPacket } from '../codec/GopPacketSource';
import { gopThumbnailSeekTime, gopThumbnailStrideSeconds } from '../codec/gopThumbnails';
import { HevcPacketSource } from './HevcPacketSource';
import { NativeHevcDecoder, WasmHevcDecoder, supportsNativeHevc } from './hevcDecoders';
import { reportLinuxCodecSupport } from '../../codecNotices/linuxCodecNotices';
import { exportDiagnostics } from '../../export/exportDiagnostics';
import { msg } from '../../../i18n/mark';

const log = Logger.create('HEVC');
// Laufzeitwissen gehört zur Dateiinstanz, nicht in gespeicherte Projekte.
const nativeFailures = new WeakMap<File, string>();
/** Display indices neither the browser's nor the software decoder can produce. */
const undecodableFrames = new WeakMap<File, Set<number>>();

export interface HevcFrameProviderOptions extends CodecFrameProviderBaseOptions {
  eightBit?: boolean;
}

export class HevcFrameProvider extends CodecFrameProviderBase<GopPacket, HevcFrameProviderOptions> {
  readonly backend = 'hevc' as const;
  readonly frameCacheLimit = 0;
  protected readonly label = 'HEVC';
  protected readonly packetLabel = 'HEVC packet';
  private source: HevcPacketSource | null = null;
  private engine: GopDecodeEngine | null = null;
  private native = false;
  private fallbackReason: string | null = null;
  private substitutedFrames = 0;
  private wasmDecoder: WasmHevcDecoder | null = null;

  protected async initializeResources(): Promise<HevcPacketSource> {
    const source = await this.withLoadTimeout(HevcPacketSource.create(this.options.file), 'MP4-Index', late => late.dispose());
    this.source = source;
    this.packetSource = source;
    this.fallbackReason = nativeFailures.get(this.options.file) ?? null;
    this.native = !this.fallbackReason && await supportsNativeHevc(source.config);
    if (!this.native && !this.fallbackReason) this.fallbackReason = msg('The browser does not support this HEVC configuration.');
    try { await this.openEngine(); }
    catch (error) {
      if (!this.native) throw error;
      this.fallbackReason = normalizeError(error).message;
      nativeFailures.set(this.options.file, this.fallbackReason);
      this.native = false;
      await this.openEngine();
    }
    const first = await source.getPacketAt(0);
    if (!first) throw new Error(msg('The HEVC stream has no first video frame.'));
    // Ein positives isConfigSupported genügt nicht: ein echtes Bild ist Pflicht.
    const frame = await this.decodeWithFallback(first);
    closeVideoFrame(frame);
    if (!this.native) this.reportSoftwareDecode();
    return source;
  }

  /** The browser cannot decode this H.265 config natively; WASM works, but slower (Linux banner). */
  private reportSoftwareDecode(): void {
    reportLinuxCodecSupport('h265-decode', false, {
      sourceName: this.options.file.name,
      softwareThreads: this.wasmDecoder?.threads,
    });
  }

  /** Thumbnails on key frames only: an exact seek per second decoded whole GOPs (in software on Linux). */
  getThumbnailSeekTime(timeSeconds: number): number { return gopThumbnailSeekTime(this.source, timeSeconds); }
  getThumbnailStrideSeconds(durationSeconds: number): number { return gopThumbnailStrideSeconds(durationSeconds); }

  protected hasDecoder(): boolean { return this.engine !== null; }
  protected getBackendDebugInfo() {
    return {
      codec: this.source?.config.codec ?? 'hevc',
      hwAccel: this.native ? 'webcodecs' : 'wasm-worker',
      // Software decoding only: frame threads in use, and why not more.
      wasmThreads: this.native ? null : this.wasmDecoder?.threads ?? null,
      wasmThreadNote: this.native ? null : this.wasmDecoder?.threadNote ?? null,
      decodeQueueSize: this.engine?.stats.decodeQueueSize ?? 0,
      fallbackReason: this.fallbackReason,
      substitutedFrames: this.substitutedFrames,
      gop: this.engine?.stats,
    };
  }

  private async openEngine(): Promise<void> {
    this.engine?.close();
    const source = this.source;
    if (!source) throw new Error(msg('The HEVC source was closed.'));
    const engine = new GopDecodeEngine(source, 'HEVC');
    this.engine = engine;
    try {
      this.wasmDecoder = null;
      await this.withLoadTimeout(engine.attachDecoder(async callbacks => {
        if (this.native) return new NativeHevcDecoder(source.config, callbacks);
        const decoder = await WasmHevcDecoder.create(
          source.config, callbacks, this.options.eightBit === true, this.options.policy ?? 'interactive');
        this.wasmDecoder = decoder;
        if (decoder.threadNote) log.warn('HEVC WASM runs with fewer threads', { threads: decoder.threads, reason: decoder.threadNote });
        return decoder;
      }), 'Decoder-Start');
    } catch (error) {
      engine.close();
      throw error;
    }
  }

  private async decodeWithFallback(packet: GopPacket): Promise<VideoFrame> {
    if (undecodableFrames.get(this.options.file)?.has(packet.displayIndex)) return this.decodeSubstitute(packet);
    let nativeError: unknown = null;
    try {
      return await this.decodeBounded(packet);
    } catch (error) {
      if (this.destroyed) throw error;
      if (!this.native) return this.substituteOrThrow(packet, error);
      nativeError = error;
    }
    this.fallbackReason = normalizeError(nativeError).message;
    nativeFailures.set(this.options.file, this.fallbackReason);
    this.native = false;
    log.warn('Browser-HEVC liefert kein nutzbares Bild; wechsle zu WASM.', { reason: this.fallbackReason });
    await this.openEngine();
    try {
      const frame = await this.decodeBounded(packet);
      this.reportSoftwareDecode();
      return frame;
    } catch (error) {
      if (this.destroyed) throw error;
      // Both decoders skip the frame, so the file is at fault: keep the faster browser decoder.
      if (error instanceof GopFrameNotProducedError && nativeError instanceof GopFrameNotProducedError) {
        nativeFailures.delete(this.options.file);
        this.fallbackReason = null;
        this.native = true;
        await this.openEngine();
      }
      return this.substituteOrThrow(packet, error);
    }
  }

  /** A frame the file cannot deliver must not end an export; any other decoder failure still does. */
  private substituteOrThrow(packet: GopPacket, error: unknown): Promise<VideoFrame> {
    if (!(error instanceof GopFrameNotProducedError)) throw error;
    const frames = undecodableFrames.get(this.options.file) ?? new Set<number>();
    undecodableFrames.set(this.options.file, frames.add(packet.displayIndex));
    log.warn(`"${this.options.file.name}": the frame at ${packet.timestamp.toFixed(3)}s cannot be decoded; the nearest picture is shown instead`, {
      frame: packet.displayIndex, reason: error.message,
    });
    return this.decodeSubstitute(packet);
  }

  private async decodeSubstitute(packet: GopPacket): Promise<VideoFrame> {
    const frame = await this.decodeBounded(packet, 'nearest');
    this.substitutedFrames += 1;
    if (this.options.policy === 'export') {
      exportDiagnostics.recordNeighbourFrameFallback({
        clipId: this.options.sourceId, clipName: this.options.file.name,
        sourceTime: packet.timestamp, usedFrameTime: frame.timestamp / 1e6,
      });
    }
    return frame;
  }

  private async decodeBounded(packet: GopPacket, forcedMode?: GopDecodeMode): Promise<VideoFrame> {
    if (!this.engine) throw new Error(msg('The HEVC decoder was closed.'));
    // Playback may jump ahead when software decoding cannot keep up; seeks and export stay exact.
    const mode = forcedMode ?? (this.currentRequestMode() === 'advance' ? 'playback' : 'exact');
    return this.withLoadTimeout(this.engine.decodeFrame(packet.displayIndex, mode), 'Videobild', closeVideoFrame);
  }

  protected decodePacketToFrame(packet: GopPacket): Promise<VideoFrame> { return this.decodeWithFallback(packet); }
  protected async releaseDecoderResources(): Promise<void> {
    this.engine?.close();
    this.engine = null;
    this.wasmDecoder = null;
    this.source = null;
  }
}

export async function createHevcFrameProvider(options: HevcFrameProviderOptions): Promise<HevcFrameProvider | null> {
  const provider = new HevcFrameProvider(options);
  try {
    await provider.load();
    log.info('HEVC-Decoder bereit', provider.getDebugInfo());
    return provider;
  } catch (error) {
    options.onError?.(normalizeError(error));
    log.warn('The HEVC decoder could not be started', { error: normalizeError(error).message });
    await provider.destroyAsync();
    return null;
  }
}
