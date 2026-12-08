import { describe, expect, it } from 'vitest';
import { GopDecodeEngine, type GopDecoder, type GopDecoderCallbacks } from '../../src/services/mediaRuntime/codec/GopDecodeEngine';
import type { GopPacket, GopPacketSource } from '../../src/services/mediaRuntime/codec/GopPacketSource';

const FPS = 30;
const FRAME_US = 1e6 / FPS;

function source(frameCount: number): GopPacketSource {
  return {
    metadata: { duration: frameCount / FPS, width: 4, height: 2, codedWidth: 4, codedHeight: 2, rotation: 0, fps: FPS },
    frameCount,
    displayToStoredIndex: index => index,
    storedToDisplayIndex: index => index,
    keyframeStoredIndexFor: index => Math.floor(index / 30) * 30,
    timestampToDisplayIndex: timestampUs => Math.round(timestampUs / FRAME_US),
    getPacketByStoredIndex: async (index) => (index >= frameCount ? null : {
      data: new Uint8Array([index]), timestamp: index / FPS, duration: 1 / FPS,
      microsecondTimestamp: Math.round(index * FRAME_US), microsecondDuration: Math.round(FRAME_US),
      isKeyframe: index % 30 === 0, storedIndex: index, displayIndex: index,
    }),
  };
}

/** Frame-threaded decoder: a picture comes out only after `depth` further packets, or on flush. */
function threadedDecoder(callbacks: GopDecoderCallbacks, depth: number, reportDepth: boolean, skip: number[] = []): GopDecoder {
  let held: GopPacket[] = [];
  const emit = (packet: GopPacket) => queueMicrotask(() => callbacks.output(
    { timestamp: packet.microsecondTimestamp, close: () => undefined } as unknown as VideoFrame));
  return {
    queueSize: 0,
    ...(reportDepth ? { pipelineDepth: depth } : {}),
    decode: (packet) => {
      if (skip.includes(packet.displayIndex)) return; // consumed, never output
      held.push(packet); if (held.length > depth) emit(held.shift()!);
    },
    waitForCapacity: async () => undefined,
    // Like the worker: the drained frames arrive before the drain is acknowledged.
    flush: async () => { for (const packet of held.splice(0)) emit(packet); await new Promise(resolve => setTimeout(resolve, 0)); },
    reset: () => { held = []; },
    close: () => undefined,
  };
}

async function engineWith(depth: number, reportDepth: boolean, frameCount = 90): Promise<GopDecodeEngine> {
  const engine = new GopDecodeEngine(source(frameCount), 'TEST');
  await engine.attachDecoder(async callbacks => threadedDecoder(callbacks, depth, reportDepth));
  return engine;
}

describe('GOP engine with a frame-threaded decoder', () => {
  it.each([7, 11])('feeds past the reorder window so %i held packets do not stall a seek or playback', async (depth) => {
    const engine = await engineWith(depth, true);
    const first = await engine.decodeFrame(12);
    expect(first.timestamp).toBe(Math.round(12 * FRAME_US));
    for (let display = 13; display < 60; display += 1) {
      expect((await engine.decodeFrame(display, 'playback')).timestamp).toBe(Math.round(display * FRAME_US));
    }
    expect(engine.stats.stalls).toBe(0);
    expect(engine.stats.decoderResets).toBe(1);
    engine.close();
  });
  it.each([0, 7])('serves a tight request loop over many GOPs without draining (depth %i)', async (depth) => {
    // Export asks for the next frame the moment one arrives: the pump never idles.
    const engine = await engineWith(depth, true, 240);
    for (let display = 0; display < 240; display += 1) {
      expect((await engine.decodeFrame(display)).timestamp).toBe(Math.round(display * FRAME_US));
    }
    // Only the end of the clip drains, and what it releases is kept for the last requests.
    expect(engine.stats.flushes).toBe(depth > 0 ? 1 : 0);
    expect(engine.stats.decoderResets).toBe(1);
    expect(engine.stats.packetsFed).toBe(240);
    engine.close();
  });
  it.each([0, 7])('serves a seek back that arrives while the end of the clip drains (depth %i)', async (depth) => {
    const engine = await engineWith(depth, true, 90);
    for (let display = 0; display < 90; display += 1) (await engine.decodeFrame(display)).close();
    // Looping playback asks for an earlier frame the moment the last one is delivered.
    expect((await engine.decodeFrame(55)).timestamp).toBe(Math.round(55 * FRAME_US));
    expect((await engine.decodeFrame(56, 'playback')).timestamp).toBe(Math.round(56 * FRAME_US));
    engine.close();
  });
  it('does not wait for frames the decoder skipped', async () => {
    const engine = new GopDecodeEngine(source(90), 'TEST');
    // Like leading pictures after a restart at an open-GOP key frame: fed, never output.
    await engine.attachDecoder(async callbacks => threadedDecoder(callbacks, 0, true, [31, 32, 33, 34]));
    expect((await engine.decodeFrame(58)).timestamp).toBe(Math.round(58 * FRAME_US));
    expect(engine.stats.stalls).toBe(0);
    expect(engine.stats.skippedOutputs).toBe(4);
    engine.close();
  });
  it('drains the held pictures at the end of the clip', async () => {
    const engine = await engineWith(7, true, 5);
    expect((await engine.decodeFrame(4)).timestamp).toBe(Math.round(4 * FRAME_US));
    expect(engine.stats.flushes).toBe(1);
    expect(engine.stats.stalls).toBe(0);
    engine.close();
  });
  it('stalls on a twelve-thread decoder that does not report its depth', async () => {
    const engine = await engineWith(11, false);
    await engine.decodeFrame(12);
    expect(engine.stats.stalls).toBeGreaterThan(0);
    engine.close();
  });
  it.each([[33, 32], [0, 1]])('answers a frame the decoder never produces (%i) with its neighbour %i only in nearest mode', async (missing, neighbour) => {
    const engine = new GopDecodeEngine(source(90), 'TEST');
    await engine.attachDecoder(async callbacks => threadedDecoder(callbacks, 0, true, [missing]));
    await expect(engine.decodeFrame(missing)).rejects.toThrow(`TEST frame ${missing} was not produced`);
    expect((await engine.decodeFrame(missing, 'nearest')).timestamp).toBe(Math.round(neighbour * FRAME_US));
    expect((await engine.decodeFrame(missing + 1)).timestamp).toBe(Math.round((missing + 1) * FRAME_US));
    engine.close();
  });
});
