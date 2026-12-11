import { afterEach, describe, expect, it, vi } from 'vitest';
import { Canvas } from '@napi-rs/canvas';
import type { ClipMask } from '../../src/types/masks';
import { generateMaskTexture } from '../../src/utils/maskRenderer';

function rectMask(left: number, top: number, right: number, bottom: number, overrides: Partial<ClipMask> = {}): ClipMask {
  return {
    id: 'frame-edge', name: 'Frame edge', closed: true, enabled: true, visible: true,
    expanded: true, opacity: 1, mode: 'add', inverted: false, feather: 0,
    featherQuality: 100, position: { x: 0, y: 0 },
    vertices: [[left, top], [right, top], [right, bottom], [left, bottom]].map(([x, y], i) => ({
      id: `v${i}`, x, y, handleIn: { x: 0, y: 0 }, handleOut: { x: 0, y: 0 },
    })), ...overrides,
  };
}

const W = 160;
const H = 90;
const at = (pixels: ImageData, x: number, y: number) => pixels.data[(y * W + x) * 4];

afterEach(() => vi.unstubAllGlobals());

describe('mask feather at the frame border', () => {
  it('keeps a feathered shape that covers the frame solid up to every frame edge (Barn Door end state)', () => {
    vi.stubGlobal('OffscreenCanvas', Canvas);
    // The Barn Door end rectangle: the frame plus the feather's reach on every side.
    const pixels = generateMaskTexture([rectMask(-0.3, -0.5, 1.3, 1.5, { feather: 8 })], W, H)!;
    for (const [x, y] of [[0, 0], [W - 1, 0], [0, H - 1], [W - 1, H - 1], [0, 45], [W - 1, 45], [80, 0], [80, H - 1]]) {
      expect(at(pixels, x, y), `pixel ${x},${y}`).toBeGreaterThanOrEqual(254);
    }
  });

  it('still softens a real shape edge inside the frame', () => {
    vi.stubGlobal('OffscreenCanvas', Canvas);
    // Barn Door half open: full width, rows 0.25-0.75. The horizontal edges are soft, the vertical frame edges are not.
    const pixels = generateMaskTexture([rectMask(-0.3, 0.25, 1.3, 0.75, { feather: 6 })], W, H)!;
    const edgeY = Math.round(0.25 * H);
    expect(at(pixels, 80, edgeY)).toBeGreaterThan(80);
    expect(at(pixels, 80, edgeY)).toBeLessThan(175);
    expect(at(pixels, 80, 45)).toBeGreaterThanOrEqual(254);
    expect(at(pixels, 0, 45)).toBeGreaterThanOrEqual(254);
    expect(at(pixels, W - 1, 45)).toBeGreaterThanOrEqual(254);
    expect(at(pixels, 80, 2)).toBeLessThanOrEqual(1);
  });

  it('keeps an inverted feathered mask solid at the frame border outside its shape', () => {
    vi.stubGlobal('OffscreenCanvas', Canvas);
    const pixels = generateMaskTexture([rectMask(0.25, 0.2, 0.75, 0.8, { feather: 4, inverted: true })], W, H)!;
    for (const [x, y] of [[0, 0], [W - 1, H - 1], [0, 45], [80, 0]]) {
      expect(at(pixels, x, y), `pixel ${x},${y}`).toBeGreaterThanOrEqual(254);
    }
    expect(at(pixels, 80, 45)).toBeLessThanOrEqual(1);
  });

  it('keeps the frame border solid with low feather quality and with a per-edge feather', () => {
    vi.stubGlobal('OffscreenCanvas', Canvas);
    const low = generateMaskTexture([rectMask(-0.3, -0.5, 1.3, 1.5, { feather: 8, featherQuality: 10 })], W, H)!;
    expect(at(low, 0, 0)).toBeGreaterThanOrEqual(254);
    expect(at(low, W - 1, H - 1)).toBeGreaterThanOrEqual(254);
    const edged = generateMaskTexture([rectMask(-0.3, -0.5, 1.3, 1.5, { edgeFeathers: { 'v0->v1': 10 } })], W, H)!;
    expect(at(edged, 0, 0)).toBeGreaterThanOrEqual(254);
    expect(at(edged, W - 1, H - 1)).toBeGreaterThanOrEqual(254);
  });
});
