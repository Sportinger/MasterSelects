// Range-backed Mediabunny demux for GPU texture codecs in MOV/MP4 (HAP, DXV).
// Mediabunny does not know these codecs, but it still lists their tracks with
// the sample-description FourCC as internalCodecId and hands out the raw
// samples; the codec's frame provider decodes them.

import {
  BlobSource,
  EncodedPacketSink,
  Input,
  MP4,
  QTFF,
  type InputVideoTrack,
} from 'mediabunny';
import { PACKET_TIME_EPSILON, type CodecPacket } from './CodecFrameProviderBase';
import { FileBlobSource } from '../fileBlobSource';

const MAX_TEXTURE_DIMENSION = 16_384;
const TEXTURE_BLOB_CACHE_BYTES = 32 * 1024 * 1024;

export type TexturePacket = CodecPacket;

export interface TexturePacketSourceMetadata<TFourCC extends string> {
  fourCC: TFourCC;
  duration: number;
  width: number;
  height: number;
  codedWidth: number;
  codedHeight: number;
  rotation: number;
  fps: number;
}

export interface TexturePacketReader<TFourCC extends string> {
  readonly metadata: TexturePacketSourceMetadata<TFourCC>;
  getPacketAt(timeSeconds: number): Promise<TexturePacket | null>;
  getNextPacket?(packet: TexturePacket): Promise<TexturePacket | null>;
  dispose(): void;
}

/** How one codec family recognizes its tracks. */
export interface TextureCodecFamily<TFourCC extends string> {
  /** Name in error messages ("HAP", "DXV"). */
  label: string;
  /** Normalized FourCC of a container codec id, or undefined when the track is not this codec. */
  fourCC(codecId: unknown): TFourCC | undefined;
}

async function readFrameRate(track: InputVideoTrack): Promise<number> {
  try {
    const stats = await track.computePacketStats(200);
    return stats.averagePacketRate > 0 ? stats.averagePacketRate : 0;
  } catch {
    return 0;
  }
}

export class TexturePacketSource<TFourCC extends string> implements TexturePacketReader<TFourCC> {
  readonly metadata: TexturePacketSourceMetadata<TFourCC>;

  private readonly input: Input<BlobSource>;
  private readonly sink: EncodedPacketSink;
  private readonly label: string;
  private disposed = false;

  protected constructor(
    input: Input<BlobSource>,
    track: InputVideoTrack,
    metadata: TexturePacketSourceMetadata<TFourCC>,
    label: string,
  ) {
    this.input = input;
    this.sink = new EncodedPacketSink(track);
    this.metadata = metadata;
    this.label = label;
  }

  static async open<TFourCC extends string>(
    file: File,
    family: TextureCodecFamily<TFourCC>,
    expectedFourCC?: TFourCC,
  ): Promise<TexturePacketSource<TFourCC>> {
    const { label } = family;
    if (!(file instanceof File) || file.size <= 0) {
      throw new Error(`${label} provider requires a non-empty File source`);
    }

    const input = new Input({
      formats: [MP4, QTFF],
      source: new FileBlobSource(file, { maxCacheSize: TEXTURE_BLOB_CACHE_BYTES }),
    });

    try {
      const track = await input.getPrimaryVideoTrack();
      if (!track) throw new Error('Media source has no video track');

      const fourCC = family.fourCC(track.internalCodecId);
      if (!fourCC) {
        throw new Error(`Unsupported ${label} codec identifier: ${String(track.internalCodecId ?? 'unknown')}`);
      }
      if (expectedFourCC && fourCC !== expectedFourCC) {
        throw new Error(`${label} codec changed from ${expectedFourCC} to ${fourCC}`);
      }

      const [durationResult, fps] = await Promise.all([
        input.computeDuration(),
        readFrameRate(track),
      ]);
      const duration = Number.isFinite(durationResult) && durationResult > 0
        ? durationResult
        : 0;
      const requireDimension = (value: number, name: string): number => {
        if (!Number.isFinite(value) || value <= 0 || value > MAX_TEXTURE_DIMENSION) {
          throw new Error(`Invalid ${label} ${name}: ${value}`);
        }
        return value;
      };
      const metadata: TexturePacketSourceMetadata<TFourCC> = {
        fourCC,
        duration,
        width: requireDimension(track.displayWidth, 'display width'),
        height: requireDimension(track.displayHeight, 'display height'),
        codedWidth: requireDimension(track.codedWidth, 'coded width'),
        codedHeight: requireDimension(track.codedHeight, 'coded height'),
        rotation: Number.isFinite(track.rotation) ? track.rotation : 0,
        fps,
      };
      return new TexturePacketSource(input, track, metadata, label);
    } catch (error) {
      input.dispose();
      throw error;
    }
  }

  async getPacketAt(timeSeconds: number): Promise<TexturePacket | null> {
    if (this.disposed) throw new Error(`${this.label} packet source is disposed`);
    const maxTime = this.metadata.duration > 0
      ? Math.max(0, this.metadata.duration - Number.EPSILON)
      : Number.POSITIVE_INFINITY;
    const targetTime = Math.min(maxTime, Math.max(0, timeSeconds));
    // Mediabunny snaps to a frame boundary only within float rounding of the value itself.
    const packet = await this.sink.getPacket(targetTime + PACKET_TIME_EPSILON)
      ?? await this.sink.getFirstPacket();
    return packet as TexturePacket | null;
  }

  async getNextPacket(packet: TexturePacket): Promise<TexturePacket | null> {
    if (this.disposed) throw new Error(`${this.label} packet source is disposed`);
    return (await this.sink.getNextPacket(
      packet as Parameters<EncodedPacketSink['getNextPacket']>[0],
    )) as TexturePacket | null;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.input.dispose();
  }
}
