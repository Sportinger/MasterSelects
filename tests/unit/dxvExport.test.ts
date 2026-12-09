import { describe, expect, it } from 'vitest';
import { DXV_TAG_DXT1, DXV_TAG_DXT5, decodeDxvFrame, parseDxvFrame } from '../../src/services/dxv/core';
import { DxvDxt1Encoder, DxvDxt5Encoder, dxvEncodedSize, padDxt1Blocks, padDxvBlocks } from '../../src/services/dxv/core/encoder';
import { encodeTextureCpu } from '../../src/services/hap/dxtEncodeCpu';
import { HapMovWriter } from '../../src/services/hap/hapMovMuxer';
import { sanitizeSettings } from '../../src/stores/exportDefinitions';

/** BC1 block of one opaque colour (RGB565 endpoints equal, indices 0). */
function solidBc1(r5: number, g6: number, b5: number): number[] {
  const c = (r5 << 11) | (g6 << 5) | b5;
  return [c & 0xff, c >> 8, c & 0xff, c >> 8, 0, 0, 0, 0];
}

function pixel(rgba: Uint8Array, width: number, x: number, y: number): number[] {
  const o = (y * width + x) * 4;
  return Array.from(rgba.subarray(o, o + 4));
}

async function stsdEntry(blob: Blob): Promise<{ fourCC: string; compressor: string; depth: number }> {
  // jsdom's Blob has no arrayBuffer(); FileReader works everywhere.
  const bytes = await new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
  const text = new TextDecoder('latin1').decode(bytes);
  const stsd = text.indexOf('stsd');
  const entry = stsd + 12;
  const fourCC = text.slice(entry + 4, entry + 8);
  const nameLength = bytes[entry + 8 + 42];
  const compressor = text.slice(entry + 8 + 43, entry + 8 + 43 + nameLength);
  const depth = (bytes[entry + 8 + 74] << 8) | bytes[entry + 8 + 75];
  return { fourCC, compressor, depth };
}

describe('DXV export encoder', () => {
  it('pads the texture to 16x16 pixels with black blocks', () => {
    expect(dxvEncodedSize(330, 186)).toEqual({ width: 336, height: 192 });
    // 6x2 pixels -> 2x1 blocks, padded to 4x4 blocks.
    const blocks = new Uint8Array([...solidBc1(31, 0, 0), ...solidBc1(0, 63, 0)]);
    const padded = padDxt1Blocks(blocks, 6, 2);
    expect(padded.length).toBe(4 * 4 * 8);
    expect(Array.from(padded.subarray(0, 16))).toEqual(Array.from(blocks));
    expect(padded.subarray(16).every((b) => b === 0)).toBe(true);
    expect(() => padDxt1Blocks(blocks, 9, 2)).toThrow(/needs 24 bytes/);
  });

  it('encodes frames that decode back to the picture, also off the 16-pixel grid', () => {
    const width = 330;
    const height = 186;
    const rgba = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      const x = i % width;
      rgba.set(x < 165 ? [255, 0, 0, 255] : [0, 0, 255, 255], i * 4);
    }
    const encoder = new DxvDxt1Encoder(width, height);
    const frame = encoder.encode(encodeTextureCpu('bc1', rgba, width, height));
    const textures = parseDxvFrame(frame, width, height);
    expect(textures.format).toBe('dxt1');
    expect(textures.codedWidth).toBe(336);
    const decoded = decodeDxvFrame(frame, width, height).rgba;
    expect(pixel(decoded, width, 0, 0)).toEqual([255, 0, 0, 255]);
    expect(pixel(decoded, width, 329, 185)).toEqual([0, 0, 255, 255]);
    // A second frame from the same encoder (its packer is reused) is the same.
    expect(encoder.encode(encodeTextureCpu('bc1', rgba, width, height))).toEqual(frame);
    expect(new DataView(frame.buffer, frame.byteOffset).getUint32(0, true)).toBe(DXV_TAG_DXT1);
  });

  it('refuses sizes DXV cannot hold, as FFmpeg does', () => {
    expect(() => new DxvDxt1Encoder(1, 1)).toThrow(/cannot encode 1x1/);
    expect(() => new DxvDxt1Encoder(64, 4)).toThrow(/cannot encode 64x4/);
    expect(() => new DxvDxt1Encoder(0, 64)).toThrow(/cannot encode/);
    // A 4-row picture has 4 coded rows; decoders need 8 (FFmpeg dxv.c).
    expect(() => parseDxvFrame(new DxvDxt1Encoder(1, 5).encode(new Uint8Array(8 * 2)), 1, 4)).toThrow(/below 8/);
  });

  // Sizes off the 16-pixel grid follow FFmpeg's rule (width read in 16-pixel steps since
  // commit 7587e1224a, height in 4-row steps). The local FFmpeg 8.0.1 predates that fix,
  // so these round trips are checked against the rule, not against FFmpeg.
  it.each([[1918, 1078], [17, 17], [1, 5]])('keeps the edge pixels of %ix%i', (width, height) => {
    const rgba = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const rightBlock = x >= Math.floor((width - 1) / 4) * 4;
        const bottomBlock = y >= Math.floor((height - 1) / 4) * 4;
        const color = bottomBlock ? [0, 0, 255] : rightBlock ? [0, 255, 0] : [255, 0, 0];
        rgba.set([...color, 255], (y * width + x) * 4);
      }
    }
    const frame = new DxvDxt1Encoder(width, height).encode(encodeTextureCpu('bc1', rgba, width, height));
    const textures = parseDxvFrame(frame, width, height);
    expect(textures.codedWidth).toBe(Math.ceil(width / 16) * 16);
    expect(textures.codedHeight).toBe(Math.ceil(height / 4) * 4);
    const decoded = decodeDxvFrame(frame, width, height).rgba;
    expect(decoded).toEqual(rgba);
  }, 60_000);
});

/** Deterministic noise (LCG). */
function noise(length: number, seed: number): Uint8Array {
  const out = new Uint8Array(length);
  let s = seed;
  for (let i = 0; i < length; i++) {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    out[i] = s >>> 24;
  }
  return out;
}

/** BC3 blocks built from a few block patterns, to drive every DXT5 opcode. */
function patternedBc3(blocks: number, pick: (i: number) => number, patterns: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(blocks * 16);
  for (let i = 0; i < blocks; i++) out.set(patterns[pick(i)], i * 16);
  return out;
}

function expectDxt5Exact(texture: Uint8Array, width: number, height: number): Uint8Array {
  const frame = new DxvDxt5Encoder(width, height).encode(texture);
  const parsed = parseDxvFrame(frame, width, height);
  expect(parsed.format).toBe('dxt5');
  const padded = padDxvBlocks(texture, width, height, 16);
  // The decoder covers the height in 4-row steps, the encoder pads it to 16: compare what it reads.
  expect(parsed.texture).toEqual(padded.subarray(0, parsed.texture.length));
  return frame;
}

describe('DXV export with alpha (DXT5)', () => {
  const W = 64;
  const H = 64;
  const BLOCKS = (W / 4) * (H / 4);

  it('packs blocks that the decoder reads back byte for byte, whatever repeats', () => {
    const p = Array.from({ length: 6 }, (_, k) => noise(16, 100 + k));
    // Alpha of p[1] reused with other colour halves: alpha runs and alpha references.
    const sharedAlpha = p.map((block) => { const b = block.slice(); b.set(p[1].subarray(0, 8)); return b; });
    const cases: [string, Uint8Array][] = [
      ['all different', noise(BLOCKS * 16, 7)],
      ['one block everywhere', patternedBc3(BLOCKS, () => 2, p)],
      ['same alpha, changing colour', patternedBc3(BLOCKS, (i) => i % 6, sharedAlpha)],
      ['short repeats', patternedBc3(BLOCKS, (i) => (i * 7) % 5, p)],
      ['far repeats', patternedBc3(BLOCKS, (i) => (i < 4 || i > BLOCKS - 4 ? 0 : 3 + (i % 3)), p)],
    ];
    for (const [, texture] of cases) expectDxt5Exact(texture, W, H);
  });

  it('extends long copy counts and alpha runs past one byte and one 16-bit word', () => {
    // 1920x1088: 130560 blocks of one kind -> a block copy longer than 65535 + 256.
    const width = 1920;
    const height = 1088;
    const count = (width / 4) * (height / 4);
    const block = noise(16, 3);
    const frame = expectDxt5Exact(patternedBc3(count, () => 0, [block]), width, height);
    expect(frame.length).toBeLessThan(64);
    // Same alpha, colours alternating: one alpha run over the whole picture.
    const other = block.slice();
    other.set(noise(8, 9), 8);
    expectDxt5Exact(patternedBc3(count, (i) => i % 2, [block, other]), width, height);
    // 300 different blocks in turn: colour and alpha references 300 blocks back (long forms).
    const many = Array.from({ length: 300 }, (_, k) => noise(16, 1000 + k));
    expectDxt5Exact(patternedBc3(count, (i) => i % 300, many), width, height);
  }, 60_000);

  it('stores colour premultiplied: alpha 255 unchanged, alpha 0 transparent black', () => {
    const width = 32;
    const height = 16;
    const rgba = noise(width * height * 4, 11);
    const opaque = rgba.slice();
    for (let i = 3; i < opaque.length; i += 4) opaque[i] = 255;
    // Opaque pictures: premultiplying changes nothing.
    expect(encodeTextureCpu('bc3-premultiplied', opaque, width, height)).toEqual(encodeTextureCpu('bc3', opaque, width, height));

    // Left 4x4 block fully transparent, next one half transparent, the rest opaque.
    const edge = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const a = x < 4 ? 0 : x < 8 ? 128 : 255;
        edge.set([200, 100, 50, a], (y * width + x) * 4);
      }
    }
    const frame = new DxvDxt5Encoder(width, height).encode(encodeTextureCpu('bc3-premultiplied', edge, width, height));
    expect(new DataView(frame.buffer, frame.byteOffset).getUint32(0, true)).toBe(DXV_TAG_DXT5);
    const decoded = decodeDxvFrame(frame, width, height);
    expect(decoded.hasAlpha).toBe(true);
    expect(pixel(decoded.rgba, width, 1, 1)).toEqual([0, 0, 0, 0]);
    const half = pixel(decoded.rgba, width, 5, 1);
    expect(half[3]).toBe(128);
    // Divided back out: 200*128/255 = 100 stored as RGB565, about 200 again.
    expect(Math.abs(half[0] - 200)).toBeLessThanOrEqual(8);
    expect(Math.abs(half[1] - 100)).toBeLessThanOrEqual(4);
    expect(Math.abs(half[2] - 50)).toBeLessThanOrEqual(8);
    const full = pixel(decoded.rgba, width, 20, 9);
    expect(full[3]).toBe(255);
    expect(Math.abs(full[0] - 200)).toBeLessThanOrEqual(4);
    // Padding below the picture (rows 16..) is never shown; the right edge pads with transparent black.
  });

  it('refuses the same sizes as DXT1', () => {
    expect(() => new DxvDxt5Encoder(64, 4)).toThrow(/cannot encode 64x4/);
  });
});

describe('shared QuickTime writer', () => {
  it('keeps HAP sample descriptions and writes DXV ones', async () => {
    const sample = new Uint8Array([1, 2, 3, 4]);
    const hap = new HapMovWriter({ videoFourCC: 'Hap1', width: 16, height: 16, fps: 25, depth: 24 });
    hap.addVideoSample(sample);
    expect(await stsdEntry(hap.finalize())).toEqual({ fourCC: 'Hap1', compressor: 'Hap', depth: 24 });
    const dxv = new HapMovWriter({ videoFourCC: 'DXD3', width: 16, height: 16, fps: 25, depth: 24, compressorName: 'DXV 3' });
    dxv.addVideoSample(sample);
    expect(await stsdEntry(dxv.finalize())).toEqual({ fourCC: 'DXD3', compressor: 'DXV 3', depth: 24 });
  });
});

describe('DXV export settings', () => {
  it('keeps a stored DXV encoder choice', () => {
    expect(sanitizeSettings({ encoder: 'dxv' }).encoder).toBe('dxv');
    expect(sanitizeSettings({ encoder: 'nope' as never }).encoder).not.toBe('dxv');
  });
});
