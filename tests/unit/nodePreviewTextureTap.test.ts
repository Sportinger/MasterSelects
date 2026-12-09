import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flattenPreviewTile } from '../../src/services/nodePreview/previewAtlasSurfaces';
import { NodePreviewTextureTap } from '../../src/services/nodePreview/NodePreviewTextureTap';
import type { PreviewRequest } from '../../src/services/nodePreview/previewTypes';

const software = vi.hoisted(() => ({ value: true }));
vi.mock('../../src/utils/canvasPlatform', async original => ({
  ...await original<typeof import('../../src/utils/canvasPlatform')>(), prefersSoftwareTimelineCanvas: () => software.value,
}));
vi.mock('../../src/services/render/renderHostPort', () => ({ renderHostPort: { requestRender: vi.fn() } }));

const ROW = 1024 * 4;
const request = (key: string): PreviewRequest => ({ key, revision: '1', clipId: 'clip', time: 0, width: 4, height: 2,
  interval: 100, priority: 0, node: {} as PreviewRequest['node'] });

/** Device whose atlas holds one solid colour per 256 px tile column. */
function fakeDevice(colors: number[][], pipeline: () => Promise<unknown> = async () => ({ getBindGroupLayout: () => ({}) })) {
  const atlas = new Uint8Array(ROW * 512);
  colors.forEach((color, tile) => {
    for (let y = 0; y < 2; y++) for (let x = 0; x < 4; x++) atlas.set(color, y * ROW + (tile * 256 + x) * 4);
  });
  const unmap = vi.fn(), copy = vi.fn();
  const device = {
    lost: new Promise(() => {}), createShaderModule: () => ({}), createRenderPipelineAsync: pipeline, createBindGroup: () => ({}),
    createTexture: () => ({ createView: () => ({}), destroy: vi.fn() }),
    createBuffer: () => ({ mapAsync: async () => {}, getMappedRange: (_: number, size: number) => atlas.buffer.slice(0, size), unmap, destroy: vi.fn() }),
    createCommandEncoder: () => ({ copyTextureToBuffer: copy, finish: () => ({}) }),
    queue: { submit: vi.fn(), onSubmittedWorkDone: async () => {} },
  };
  return { device: device as unknown as GPUDevice, unmap, copy };
}
const encoder = { beginRenderPass: () => ({ setViewport() {}, setScissorRect() {}, setPipeline() {}, setBindGroup() {}, draw() {}, end() {} }) } as unknown as GPUCommandEncoder;

describe('node preview texture tap', () => {
  const getContext = vi.fn(() => null);
  beforeEach(() => {
    software.value = true; getContext.mockClear();
    vi.stubGlobal('GPUTextureUsage', { RENDER_ATTACHMENT: 16, COPY_SRC: 1 });
    vi.stubGlobal('GPUBufferUsage', { COPY_DST: 8, MAP_READ: 1 });
    vi.stubGlobal('GPUMapMode', { READ: 1 });
    vi.stubGlobal('ImageData', class { data: Uint8ClampedArray; width: number; height: number;
      constructor(data: Uint8ClampedArray, width: number, height: number) { this.data = data; this.width = width; this.height = height; } });
    vi.stubGlobal('createImageBitmap', vi.fn(async (image: unknown) => image));
    vi.stubGlobal('OffscreenCanvas', class { getContext = getContext; });
  });
  afterEach(() => vi.unstubAllGlobals());

  const capture = (tap: NodePreviewTextureTap, stage: string, device: GPUDevice) =>
    tap.capture(stage, device, encoder, {} as GPUSampler, {} as GPUTextureView, 4, 2);

  it('delivers the pixels of every stage on Linux without a GPU canvas', async () => {
    const tap = new NodePreviewTextureTap(), { device, unmap, copy } = fakeDevice([[200, 10, 20, 255], [1, 2, 220, 255]]);
    const red = tap.request('effect:a', request('a')), blue = tap.request('output:a', request('b'));
    capture(tap, 'effect:a', device); // starts the pipeline
    // One synchronous render captures both stages into the same atlas.
    await vi.waitFor(() => { capture(tap, 'effect:a', device); capture(tap, 'output:a', device); expect(tap.has('output:a')).toBe(false); });
    const frames = await Promise.all([red, blue]);
    const pixels = frames.map(frame => (frame.bitmap as unknown as ImageData).data);
    expect(frames.map(frame => frame.status)).toEqual(['live', 'live']);
    expect([...pixels[0].slice(0, 4)]).toEqual([200, 10, 20, 255]);
    expect([...pixels[1].slice(-4)]).toEqual([1, 2, 220, 255]);
    expect(getContext).not.toHaveBeenCalled();
    expect(copy.mock.calls[0][2]).toEqual([1024, 2]); // only the used rows
    expect(unmap).toHaveBeenCalledOnce();
  });

  it('names the reason on the card when previews cannot start', async () => {
    const tap = new NodePreviewTextureTap(), { device } = fakeDevice([], async () => { throw new Error('no pipeline'); });
    const frame = tap.request('effect:a', request('a'));
    capture(tap, 'effect:a', device);
    expect(await frame).toMatchObject({ status: 'missing', label: 'GPU preview could not start' });
  });

  it('keeps the GPU canvas on other platforms and reports a missing one', async () => {
    software.value = false;
    const tap = new NodePreviewTextureTap(), { device } = fakeDevice([]);
    const frame = tap.request('effect:a', request('a'));
    capture(tap, 'effect:a', device);
    expect(await frame).toMatchObject({ label: 'GPU preview could not start' });
    expect(getContext).toHaveBeenCalledWith('webgpu');
  });

  it('lays transparent pixels over the card background like the premultiplied GPU canvas', () => {
    const atlas = new Uint8Array(16); atlas.set([0, 0, 0, 0, 100, 50, 0, 128], 8);
    expect([...flattenPreviewTile(atlas, 8, { x: 0, y: 1, width: 2, height: 1 })]).toEqual([16, 18, 20, 255, 108, 59, 10, 255]);
  });
});
