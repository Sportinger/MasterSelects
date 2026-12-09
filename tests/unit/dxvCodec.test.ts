import { describe, expect, it } from 'vitest';
import {
  DXV_TAG_DXT1,
  DXV_TAG_DXT5,
  DxvDataError,
  DxvDxt1Packer,
  buildDxvFrame,
  decodeDxvFrame,
  dxvFourCC,
  dxvFourCCLabel,
  dxvTexturesToPlanes,
  encodeDxvDxt1Frame,
  parseDxvFrame,
} from '../../src/services/dxv/core';
import { selectRuntimeFrameProviderPlan } from '../../src/services/mediaRuntime/providerSelection';

function le32(value: number): number[] {
  return [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff];
}

function pixel(rgba: Uint8Array, width: number, x: number, y: number): number[] {
  const o = (y * width + x) * 4;
  return Array.from(rgba.subarray(o, o + 4));
}

/** BC4 block with both endpoints `value` and all indices 0: a flat plane of `value`. */
function flatBc4(value: number): number[] {
  return [value, value, 0, 0, 0, 0, 0, 0];
}

describe('DXV DXT1', () => {
  it('decodes BC1 with FFmpeg arithmetic: three-color index 3 is opaque black', () => {
    // 16x8 → 4x2 blocks. color0 = blue (0x001f) < color1 = red (0xf800): three-color block.
    const block = [0x1f, 0x00, 0x00, 0xf8, 0b11100100, 0, 0, 0];
    const texture = new Uint8Array(Array.from({ length: 8 }, () => block).flat());
    const frame = encodeDxvDxt1Frame(texture);
    const { rgba, format, hasAlpha } = decodeDxvFrame(frame, 16, 8);
    expect(format).toBe('dxt1');
    expect(hasAlpha).toBe(false);
    expect(pixel(rgba, 16, 0, 0)).toEqual([0, 0, 255, 255]);
    expect(pixel(rgba, 16, 1, 0)).toEqual([255, 0, 0, 255]);
    expect(pixel(rgba, 16, 2, 0)).toEqual([127, 0, 127, 255]);
    expect(pixel(rgba, 16, 3, 0)).toEqual([0, 0, 0, 255]);
  });

  it('round-trips textures through the packer, also past the look-back window', () => {
    // 1040x1024 holds 133120 words, more than the 0x20202-word look-back window.
    let seed = 12345;
    const random = () => {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      return seed >>> 16;
    };
    const blocks = (1040 / 4) * (1024 / 4);
    const texture = new Uint8Array(blocks * 8);
    for (let b = 0; b < blocks; b++) {
      const kind = random() % 4;
      const o = b * 8;
      if (kind === 0 && b > 300) {
        texture.copyWithin(o, o - 8 * (1 + (random() % 300)), o - 8 * (1 + (random() % 300)) + 8);
      } else if (kind === 1 && b > 0) {
        texture.copyWithin(o, (random() % b) * 8, (random() % b) * 8 + 4);
        for (let i = 4; i < 8; i++) texture[o + i] = random() & 0xff;
      } else {
        for (let i = 0; i < 8; i++) texture[o + i] = random() & (kind === 2 ? 0x0f : 0xff);
      }
    }
    const packer = new DxvDxt1Packer(texture.length);
    const frame = encodeDxvDxt1Frame(texture, packer);
    expect(frame.length).toBeLessThan(texture.length + 12);
    expect(Array.from(parseDxvFrame(frame, 1040, 1024).texture)).toEqual(Array.from(texture));
    // The packer is reusable for the next frame of the same size.
    texture.reverse();
    expect(Array.from(parseDxvFrame(encodeDxvDxt1Frame(texture, packer), 1040, 1024).texture)).toEqual(Array.from(texture));
  });

  it('reads the width as padded to 16 pixels, like Resolume and FFmpeg after its 2026 fix', () => {
    // 20x8 is stored as 32x8: 8x2 blocks; the visible picture is the left 20 columns.
    const red = [0x00, 0xf8, 0x00, 0xf8, 0, 0, 0, 0];
    const green = [0xe0, 0x07, 0xe0, 0x07, 0, 0, 0, 0];
    // A 4-pixel pitch (5 blocks per row) would start the second block row with green.
    const row = [red, red, red, red, green, green, green, green];
    const texture = new Uint8Array([...row, ...row].flat());
    const textures = parseDxvFrame(encodeDxvDxt1Frame(texture), 20, 8);
    expect(textures.codedWidth).toBe(32);
    const { rgba } = decodeDxvFrame(encodeDxvDxt1Frame(texture), 20, 8);
    expect(rgba.length).toBe(20 * 8 * 4);
    expect(pixel(rgba, 20, 19, 7)).toEqual([0, 255, 0, 255]);
    expect(pixel(rgba, 20, 0, 0)).toEqual([255, 0, 0, 255]);
    expect(pixel(rgba, 20, 0, 4)).toEqual([255, 0, 0, 255]);
  });
});

describe('DXV DXT5', () => {
  it('turns premultiplied color into straight alpha like FFmpeg', () => {
    // Stored raw (header flag). Alpha 128, color 0x8410 = (132, 130, 132) premultiplied.
    const block = [128, 128, 0, 0, 0, 0, 0, 0, 0x10, 0x84, 0x10, 0x84, 0, 0, 0, 0];
    const texture = new Uint8Array(Array.from({ length: 8 }, () => block).flat());
    const frame = buildDxvFrame(DXV_TAG_DXT5, texture, true);
    const { rgba, hasAlpha } = decodeDxvFrame(frame, 16, 8);
    expect(hasAlpha).toBe(true);
    expect(pixel(rgba, 16, 5, 5)).toEqual([255, 255, 255, 128]);
  });
});

describe('DXV old versions', () => {
  it('decodes an LZF-packed DXT1 frame of version 2', () => {
    const block = [0x00, 0xf8, 0x00, 0xf8, 0, 0, 0, 0];
    // Literal block (8 bytes), then seven 8-byte back-references to 8 bytes back.
    const payload = [7, ...block];
    for (let i = 0; i < 7; i++) payload.push((8 - 2) << 5, 8 - 1);
    // FFmpeg stops with two bytes left, so a stream ends with at least one spare byte.
    payload.push(0);
    const oldType = 0x23; // LZF, DXT1, major version 2
    const frame = new Uint8Array([...le32((payload.length | (oldType << 24)) >>> 0), ...payload]);
    const textures = parseDxvFrame(frame, 16, 8);
    expect(textures.compression).toBe('lzf');
    expect(textures.versionMajor).toBe(2);
    const { rgba } = decodeDxvFrame(frame, 16, 8);
    expect(pixel(rgba, 16, 15, 7)).toEqual([255, 0, 0, 255]);
  });
});

describe('DXV YCoCg (high quality)', () => {
  it('decodes YCG6 planes and converts them to RGB', () => {
    // Luma: 8 BC4 blocks; one literal block, then opcode 1 (repeat) seven times,
    // stored as a constant opcode array [flag 1, value 1].
    const luma = [...le32(16), ...le32(7), ...flatBc4(200), 0x01, 0x01];
    // Chroma: 2 BC5 blocks (Co, Cg); one literal block, then one repeat per channel.
    const chroma = [...le32(28), ...le32(1), ...le32(1), ...flatBc4(150), ...flatBc4(100), 0x01, 0x01, 0x01, 0x01];
    const payload = [...luma, ...chroma];
    const frame = buildDxvFrame(0x59434736 /* 'YCG6' */, new Uint8Array(payload));
    const textures = parseDxvFrame(frame, 16, 8);
    expect(textures.format).toBe('ycg6');
    const planes = dxvTexturesToPlanes(textures, 16, 8);
    expect(new Set(planes.y)).toEqual(new Set([200]));
    expect(new Set(planes.co)).toEqual(new Set([150]));
    expect(new Set(planes.cg)).toEqual(new Set([100]));
    expect(planes.alpha).toBeNull();
    const { rgba, hasAlpha } = decodeDxvFrame(frame, 16, 8);
    expect(hasAlpha).toBe(false);
    // co = 22, cg = -28: R = Y + co - cg, G = Y + cg, B = Y - co - cg.
    expect(pixel(rgba, 16, 7, 3)).toEqual([250, 172, 206, 255]);
  });
});

describe('DXV damaged data', () => {
  it('rejects a frame whose header size does not match', () => {
    const frame = encodeDxvDxt1Frame(new Uint8Array(64));
    expect(() => parseDxvFrame(frame.subarray(0, frame.length - 1), 16, 8)).toThrow(DxvDataError);
  });

  it('rejects frames below 8 rows and unknown headers', () => {
    expect(() => parseDxvFrame(encodeDxvDxt1Frame(new Uint8Array(64)), 16, 4)).toThrow(/below 8/);
    expect(() => parseDxvFrame(new Uint8Array([0, 0, 0, 0x10, 0, 0, 0, 0]), 16, 8)).toThrow(/unsupported header/);
  });

  it('writes the DXT1 tag and version 3 into the header', () => {
    const frame = encodeDxvDxt1Frame(new Uint8Array(64));
    expect(Array.from(frame.subarray(0, 8))).toEqual([...le32(DXV_TAG_DXT1), 4, 0, 0, 0]);
  });
});

describe('DXV identity', () => {
  it('recognizes DXD3 and DXDI and routes them to the DXV provider', () => {
    expect(dxvFourCC('DXD3')).toBe('DXD3');
    expect(dxvFourCC('dxdi')).toBe('DXDI');
    expect(dxvFourCC('Hap1')).toBeUndefined();
    expect(dxvFourCCLabel('DXD3')).toBe('DXV 3');
    expect(selectRuntimeFrameProviderPlan({ videoCodecId: 'DXD3', turboResEnabled: true }))
      .toEqual({ backend: 'dxv', fourCC: 'DXD3' });
    expect(selectRuntimeFrameProviderPlan({ videoCodecId: 'Hap1', turboResEnabled: true }).backend).toBe('hap');
  });
});
