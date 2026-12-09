// SPDX-License-Identifier: LGPL-2.1-or-later
// DXV frame header parsing and texture reconstruction: one QuickTime sample
// becomes the raw BC block data of its texture (and, for the YCoCg formats,
// its half-resolution chroma texture). Also builds the 12-byte header that
// the encoder writes.
// Ported from FFmpeg 8.0.1, libavcodec/dxv.c (dxv_decode, dxv_init), with the
// 16-pixel width alignment of FFmpeg commit 7587e1224a (2026-06-22):
//   Copyright (C) 2015 Vittorio Giovara
//   Copyright (C) 2018 Paul B Mahol
//   Copyright (C) 2024 Emma Worley (dxvenc.c, header layout)
// This file is free software under the GNU Lesser General Public License,
// version 2.1 or (at your option) any later version; see
// licenses/LGPL-2.1.txt. TypeScript port for MasterSelects, 2026.

import { ByteReader } from './byteReader';
import {
  DxvDataError,
  decompressCocg,
  decompressDxt1,
  decompressDxt5,
  decompressLzf,
  decompressRaw,
  decompressYo,
} from './decompress';
import {
  DXV_TAG_DXT1,
  DXV_TAG_DXT5,
  DXV_TAG_YCG6,
  DXV_TAG_YG10,
  type DxvTextureFormat,
} from './formats';

export const DXV_HEADER_LENGTH = 12;
const PADDING = 64;

export type DxvCompression = 'dxv' | 'lzf' | 'raw';

export interface DxvFrameTextures {
  format: DxvTextureFormat;
  versionMajor: number;
  versionMinor: number;
  compression: DxvCompression;
  /** Width the texture really covers: the display width aligned to 16. */
  codedWidth: number;
  /** Display height aligned to 4. */
  codedHeight: number;
  /**
   * Raw blocks, row-major, codedWidth/4 blocks per row:
   * DXT1 → BC1, DXT5 → BC3 with premultiplied color,
   * YCG6 → BC4 luma, YG10 → BC5 (luma in the first half, alpha in the second).
   */
  texture: Uint8Array;
  /** YCG6/YG10: BC5 at half resolution, Co in the first half of each block, Cg in the second. */
  chroma: Uint8Array | null;
  chromaWidth: number;
  chromaHeight: number;
}

function align(value: number, to: number): number {
  return Math.ceil(value / to) * to;
}

/** Decoder dimensions, as in FFmpeg's dxv_init after the 2026 width fix. */
export function dxvCodedSize(width: number, height: number): { codedWidth: number; codedHeight: number } {
  return { codedWidth: align(width, 16), codedHeight: align(height, 4) };
}

interface Layout {
  format: DxvTextureFormat;
  texRatio: number;
  rawRatio: number;
  compression: DxvCompression;
  decompress: 'dxt1' | 'dxt5' | 'ycg6' | 'yg10' | 'lzf' | 'raw';
}

function layoutForTag(tag: number): Layout | null {
  switch (tag) {
    case DXV_TAG_DXT1: return { format: 'dxt1', texRatio: 8, rawRatio: 16, compression: 'dxv', decompress: 'dxt1' };
    case DXV_TAG_DXT5: return { format: 'dxt5', texRatio: 16, rawRatio: 16, compression: 'dxv', decompress: 'dxt5' };
    case DXV_TAG_YCG6: return { format: 'ycg6', texRatio: 8, rawRatio: 4, compression: 'dxv', decompress: 'ycg6' };
    case DXV_TAG_YG10: return { format: 'yg10', texRatio: 16, rawRatio: 4, compression: 'dxv', decompress: 'yg10' };
    default: return null;
  }
}

function idiv(a: number, b: number): number {
  return Math.trunc(a / b);
}

/** Texture format a sample announces, without decompressing it (null if unreadable). */
export function peekDxvTextureFormat(sample: Uint8Array): DxvTextureFormat | null {
  if (sample.length < 4) return null;
  const tag = (sample[0] | (sample[1] << 8) | (sample[2] << 16) | (sample[3] << 24)) >>> 0;
  const layout = layoutForTag(tag);
  if (layout) return layout.format;
  const oldType = tag >>> 24;
  if (oldType & 0x40) return 'dxt5';
  if (oldType & 0x20 || (oldType & 0x0f) - 1 === 1) return 'dxt1';
  return null;
}

/**
 * Parse one DXV sample of a `width`x`height` movie and rebuild its BC texture
 * data. Throws DxvDataError on damaged or unsupported data.
 */
export function parseDxvFrame(sample: Uint8Array, width: number, height: number): DxvFrameTextures {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new DxvDataError(`invalid frame size ${width}x${height}`);
  }
  const { codedWidth, codedHeight } = dxvCodedSize(width, height);
  const gb = new ByteReader(sample);
  const tag = gb.le32();
  let layout = layoutForTag(tag);
  let versionMajor: number;
  let versionMinor = 0;
  let size: number;

  if (layout) {
    versionMajor = gb.u8() - 1;
    versionMinor = gb.u8();
    // The encoder stores the texture as is when packing does not pay off.
    if (gb.u8()) layout = { ...layout, compression: 'raw', decompress: 'raw' };
    gb.skip(1);
    size = gb.le32();
  } else {
    // Old versions have no real header, just a size and a type byte.
    size = tag & 0x00ffffff;
    const oldType = tag >>> 24;
    versionMajor = (oldType & 0x0f) - 1;
    const compression: DxvCompression = oldType & 0x80 ? 'raw' : 'lzf';
    if (oldType & 0x40) {
      layout = { format: 'dxt5', texRatio: 16, rawRatio: 16, compression, decompress: compression };
    } else if (oldType & 0x20 || versionMajor === 1) {
      layout = { format: 'dxt1', texRatio: 8, rawRatio: 16, compression, decompress: compression };
    } else {
      throw new DxvDataError(`unsupported header 0x${tag.toString(16).padStart(8, '0')}`);
    }
  }
  if (idiv(idiv(codedHeight, 2), 4) < 1) throw new DxvDataError(`frame height ${height} is below 8`);
  if (size !== gb.bytesLeft) {
    throw new DxvDataError(`incomplete or invalid frame (header ${size}, left ${gb.bytesLeft})`);
  }

  const yuv = layout.format === 'ycg6' || layout.format === 'yg10';
  const texSize = idiv(idiv(codedWidth, idiv(layout.rawRatio, yuv ? 1 : 4)) * codedHeight, 4) * layout.texRatio;
  const lzfSlack = layout.decompress === 'lzf' ? 65536 : 0;
  const texture = new Uint8Array(texSize + PADDING + lzfSlack);
  let chroma: Uint8Array | null = null;
  let chromaSize = 0;

  switch (layout.decompress) {
    case 'dxt1': decompressDxt1(gb, texture, texSize); break;
    case 'dxt5': decompressDxt5(gb, texture, texSize); break;
    case 'lzf': decompressLzf(gb, texture); break;
    case 'raw': decompressRaw(gb, texture, texSize); break;
    case 'ycg6':
    case 'yg10': {
      chromaSize = idiv(idiv(idiv(idiv(codedWidth, 2), 4) * codedHeight, 2), 4) * 16;
      chroma = new Uint8Array(chromaSize + PADDING);
      const pixels = codedWidth * codedHeight;
      const op0 = new Uint8Array(idiv(pixels, 16));
      const op1 = new Uint8Array(idiv(pixels, 32));
      const op2 = new Uint8Array(idiv(pixels, 32));
      if (layout.decompress === 'ycg6') {
        decompressYo(gb, texture, texSize, op0);
      } else {
        decompressCocg(gb, texture, texSize, op0, new Uint8Array(idiv(pixels, 16)));
      }
      decompressCocg(gb, chroma, chromaSize, op1, op2);
      break;
    }
  }

  return {
    format: layout.format,
    versionMajor,
    versionMinor,
    compression: layout.compression,
    codedWidth,
    codedHeight,
    texture: texture.subarray(0, texSize),
    chroma: chroma ? chroma.subarray(0, chromaSize) : null,
    chromaWidth: idiv(codedWidth, 2),
    chromaHeight: idiv(codedHeight, 2),
  };
}

/** Write the 12-byte header of a version 3 frame in front of `payload`. */
export function buildDxvFrame(tag: number, payload: Uint8Array, raw = false): Uint8Array {
  const out = new Uint8Array(DXV_HEADER_LENGTH + payload.length);
  out[0] = tag & 0xff;
  out[1] = (tag >>> 8) & 0xff;
  out[2] = (tag >>> 16) & 0xff;
  out[3] = (tag >>> 24) & 0xff;
  out[4] = 4; // major version 3, stored plus one
  out[5] = 0;
  out[6] = raw ? 1 : 0;
  out[7] = 0;
  const size = payload.length;
  out[8] = size & 0xff;
  out[9] = (size >>> 8) & 0xff;
  out[10] = (size >>> 16) & 0xff;
  out[11] = (size >>> 24) & 0xff;
  out.set(payload, DXV_HEADER_LENGTH);
  return out;
}
