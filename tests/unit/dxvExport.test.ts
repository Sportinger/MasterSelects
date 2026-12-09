import { describe, expect, it } from 'vitest';
import { DXV_TAG_DXT1, decodeDxvFrame, parseDxvFrame } from '../../src/services/dxv/core';
import { DxvDxt1Encoder, dxvEncodedSize, padDxt1Blocks } from '../../src/services/dxv/core/encoder';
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
