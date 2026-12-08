import { describe, expect, it, vi } from 'vitest';
import { audioRoutingManager } from '../../src/services/audioRoutingManager';
import { AudioTrackStemBufferMixerManager } from '../../src/services/layerBuilder/audioTrackStemBufferMixers';
import { readStrip, STRIP_BLOCKS, stripBits } from '../../src/collab/media/frameStrip';
import { PixelReadback } from '../../src/engine/engineCore/pixelReadback';
import { PictureLinks } from '../../src/services/collab/pictureLinks';
import { streamSize } from '../../src/services/collab/stage/stageProtocol';

const pixels = (bits: boolean[], noise = 0): Uint8ClampedArray => Uint8ClampedArray.from(bits.flatMap(white => Array<number>(4).fill(white ? 255 - noise : noise)));

describe('picture from another computer', () => {
  it('reads the frame number from a poor picture and rejects another composition or a damaged strip', () => {
    for (const frame of [0, 1, 291, 215_999, 2 ** 24 - 1]) expect(readStrip(pixels(stripBits(frame, 'a'), 90), 'a')).toBe(frame);
    expect(readStrip(pixels(stripBits(291, 'a')), 'b')).toBeNull();
    for (let block = 0; block < STRIP_BLOCKS; block++) expect(readStrip(pixels(stripBits(291, 'a').map((white, index) => index === block ? !white : white)), 'a')).toBeNull();
  });
  it('keeps the shape of the composition', () => {
    expect(streamSize({ width: 3840, height: 2160 })).toEqual({ width: 960, height: 540 });
    expect(streamSize({ width: 1080, height: 1920 })).toEqual({ width: 540, height: 960 });
  });
  it('keeps its signals apart from the review picture', () => {
    const want = { 'stage-host': { want: true, missing: ['m1'] } };
    expect(PictureLinks.isSignal(want)).toBe(false);
    expect(PictureLinks.isSignal(want, 'stage-host')).toBe(true);
    expect(PictureLinks.wanted(want, 'stage-host')).toEqual(['m1']);
  });
});

it('two overlapping GPU reads use separate buffers', async () => {
  vi.stubGlobal('GPUBufferUsage', { COPY_DST: 1, MAP_READ: 2 }); vi.stubGlobal('GPUMapMode', { READ: 1 });
  const buffers: { destroy: ReturnType<typeof vi.fn>; mapped: boolean }[] = [];
  const device = { queue: { submit: vi.fn() }, createCommandEncoder: () => ({ copyTextureToBuffer: vi.fn(), finish: vi.fn() }), createBuffer: ({ size }: { size: number }) => {
    const buffer = { mapped: false, destroy: vi.fn(), getMappedRange: () => new ArrayBuffer(size), unmap: () => { buffer.mapped = false; }, mapAsync: async () => { if (buffer.mapped) throw new Error('already mapping'); buffer.mapped = true; await Promise.resolve(); } };
    buffers.push(buffer); return buffer;
  } } as unknown as GPUDevice;
  const targets = { getPingTexture: () => ({}), getPongTexture: () => ({}), getResolution: () => ({ width: 8, height: 4 }) } as never, reads = new PixelReadback();
  const [first, second] = await Promise.all([reads.readPixels(device, targets, null), reads.readPixels(device, targets, null)]);
  expect([first?.length, second?.length]).toEqual([128, 128]); expect(buffers).toHaveLength(2); expect(buffers[1]!.destroy).toHaveBeenCalled();
  await reads.readPixels(device, targets, null); expect(buffers).toHaveLength(2);
  vi.unstubAllGlobals();
});

it('plays nothing beside the mixer while the sound is streamed or must stay silent here', () => {
  const mixers = Object.create(AudioTrackStemBufferMixerManager.prototype) as AudioTrackStemBufferMixerManager, plain = { volume: 1, muted: false, eqGains: [], pan: 0, processors: [], master: { volume: 1, eqGains: [], pan: 0, processors: [] } } as never;
  const mustMix = vi.spyOn(audioRoutingManager, 'mustMix').mockReturnValue(false);
  expect(mixers.canUseRouteSettings(plain, 1, 1)).toBe(true);
  mustMix.mockReturnValue(true);
  expect(mixers.canUseRouteSettings(plain, 1, 1)).toBe(false);
  mustMix.mockRestore();
});
