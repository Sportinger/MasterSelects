import { afterEach, describe, expect, it, vi } from 'vitest';

const track = vi.hoisted(() => ({ timescale: 15360, delta: 512, frames: 60 }));
// Mediabunny's MP4 lookup: floor in track units, snapped only within float rounding of the value itself.
vi.mock('mediabunny', () => ({
  MP4: {}, QTFF: {}, BlobSource: class {},
  Input: class {
    dispose() {}
    async computeDuration() { return 5; }
    async getPrimaryVideoTrack() {
      return {
        internalCodecId: 'ap4h', displayWidth: 4, displayHeight: 4, codedWidth: 4, codedHeight: 4, rotation: 0,
        computePacketStats: async () => ({ averagePacketRate: 30 }),
      };
    }
  },
  EncodedPacketSink: class {
    async getFirstPacket() { return packet(0, track.delta / track.timescale); }
    async getPacket(time: number) {
      const raw = time * track.timescale;
      const units = Math.abs(raw / Math.round(raw) - 1) < 10 * Number.EPSILON ? Math.round(raw) : raw;
      const index = Math.min(track.frames - 1, Math.floor(units / track.delta));
      return packet(index * track.delta / track.timescale, track.delta / track.timescale);
    }
  },
}));

import {
  CodecFrameProviderBase, type CodecFrameProviderBaseOptions, type CodecPacket, type CodecPacketReader,
} from '../../src/services/mediaRuntime/codec/CodecFrameProviderBase';
import { TurboResPacketSource } from '../../src/services/mediaRuntime/prores/TurboResPacketSource';

function packet(timestamp: number, duration: number): CodecPacket {
  return {
    data: new Uint8Array(1), timestamp, duration,
    microsecondTimestamp: Math.round(timestamp * 1e6), microsecondDuration: Math.round(duration * 1e6),
  };
}

class TestProvider extends CodecFrameProviderBase<CodecPacket, CodecFrameProviderBaseOptions> {
  readonly backend = 'turbores' as const;
  protected readonly label = 'TEST';
  protected readonly packetLabel = 'packet';
  decoded: number[] = [];
  private readonly reader: CodecPacketReader;
  constructor(reader: CodecPacketReader) {
    super({ sourceId: 'test', file: new File(['x'], 'clip.mov') });
    this.reader = reader;
  }
  protected async initializeResources() { return this.reader; }
  protected hasDecoder() { return true; }
  protected async decodePacketToFrame(target: CodecPacket) {
    this.decoded.push(target.timestamp);
    return { timestamp: target.microsecondTimestamp, close: () => undefined } as unknown as VideoFrame;
  }
  protected async releaseDecoderResources() {}
  protected getBackendDebugInfo() { return { codec: 'test', hwAccel: 'test', decodeQueueSize: 0 }; }
}

/** Frames at `times`, the last one ending at `end`, in a file of `duration` seconds. */
async function providerFor(times: number[], end: number, duration: number): Promise<TestProvider> {
  const packets = times.map((time, index) => packet(time, (times[index + 1] ?? end) - time));
  const provider = new TestProvider({
    metadata: { duration, width: 4, height: 4, codedWidth: 4, codedHeight: 4, rotation: 0, fps: 30 },
    getPacketAt: async time => packets.findLast(candidate => candidate.timestamp <= time) ?? packets[0],
    dispose: () => undefined,
  });
  await provider.load();
  return provider;
}

afterEach(() => vi.clearAllMocks());

describe('codec provider exact seeks at the edges of the video', () => {
  it('shows the first frame at 0 when the video starts later (B-frames without an edit list)', async () => {
    const provider = await providerFor([0.0667, 0.1, 0.1333], 0.1667, 0.1667);
    await provider.seekExact(0);
    expect(provider.getCurrentFrame()?.timestamp).toBe(66_700);
    await provider.seekExact(0.0333);
    await provider.seekExact(0.0667);
    expect(provider.decoded).toEqual([0.0667]);
    await provider.seekExact(0.1);
    expect(provider.getCurrentFrame()?.timestamp).toBe(100_000);
    await provider.destroyAsync();
  });

  it('holds the last frame when the audio is longer than the video, without decoding it again', async () => {
    const provider = await providerFor([0, 0.0333], 0.0667, 2);
    for (const time of [1, 1.0333, 1.9]) await provider.seekExact(time);
    expect(provider.getCurrentFrame()?.timestamp).toBe(33_300);
    expect(provider.decoded).toEqual([0.0333]);
    await provider.destroyAsync();
  });

  it('still refuses a seek that a later seek to another frame replaced', async () => {
    const provider = await providerFor([0, 0.0333, 0.0667], 0.1, 0.1);
    const first = provider.seekExact(0);
    const second = provider.seekExact(0.07);
    await expect(first).rejects.toThrow('superseded by a seek to another frame');
    await second;
    await provider.destroyAsync();
  });

  it('gives the second ProRes frame of a clip that starts later on the timeline', async () => {
    // Frame 375 minus a clip start at frame 374: a hair before 1/30, outside Mediabunny's own rounding.
    const sourceTime = 12.5 - 12.466666666666667;
    expect(sourceTime).toBeLessThan(1 / 30);
    const provider = new TestProvider(await TurboResPacketSource.create(new File(['x'], 'title.mov')));
    await provider.load();
    await provider.seekExact(sourceTime);
    expect(provider.getCurrentFrame()?.timestamp).toBe(33_333);
    await provider.destroyAsync();
  });
});
