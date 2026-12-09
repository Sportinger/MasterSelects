// SPDX-License-Identifier: MIT
// BC1 (DXT1), BC3-premultiplied (DXT4) and BC4 (RGTC1) block decompression
// with exactly FFmpeg's integer arithmetic, so DXV decodes bit for bit like
// `ffmpeg -c:v dxv`. Ported from FFmpeg 8.0.1, libavcodec/texturedsp.c:
//   Copyright (C) 2009 Benjamin Dobell, Glass Echidna
//   Copyright (C) 2012 Matthäus G. "Anteru" Chajdas (http://anteru.net)
//   Copyright (C) 2015 Vittorio Giovara
//
// Permission is hereby granted, free of charge, to any person obtaining a
// copy of this software and associated documentation files (the "Software"),
// to deal in the Software without restriction, including without limitation
// the rights to use, copy, modify, merge, publish, distribute, sublicense,
// and/or sell copies of the Software, and to permit persons to whom the
// Software is furnished to do so, subject to the following conditions:
// The above copyright notice and this permission notice shall be included
// in all copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS
// IN THE SOFTWARE.

const colors = new Uint8Array(16);
const alphaTable = new Uint8Array(8);
const indices = new Uint8Array(16);

function expandColors(color0: number, color1: number, fourColors: boolean): void {
  let tmp = (color0 >>> 11) * 255 + 16;
  const r0 = ((Math.trunc(tmp / 32) + tmp) >>> 5) & 0xff;
  tmp = ((color0 & 0x07e0) >>> 5) * 255 + 32;
  const g0 = ((Math.trunc(tmp / 64) + tmp) >>> 6) & 0xff;
  tmp = (color0 & 0x001f) * 255 + 16;
  const b0 = ((Math.trunc(tmp / 32) + tmp) >>> 5) & 0xff;
  tmp = (color1 >>> 11) * 255 + 16;
  const r1 = ((Math.trunc(tmp / 32) + tmp) >>> 5) & 0xff;
  tmp = ((color1 & 0x07e0) >>> 5) * 255 + 32;
  const g1 = ((Math.trunc(tmp / 64) + tmp) >>> 6) & 0xff;
  tmp = (color1 & 0x001f) * 255 + 16;
  const b1 = ((Math.trunc(tmp / 32) + tmp) >>> 5) & 0xff;

  colors[0] = r0; colors[1] = g0; colors[2] = b0;
  colors[4] = r1; colors[5] = g1; colors[6] = b1;
  if (fourColors || color0 > color1) {
    colors[8] = Math.trunc((2 * r0 + r1) / 3);
    colors[9] = Math.trunc((2 * g0 + g1) / 3);
    colors[10] = Math.trunc((2 * b0 + b1) / 3);
    colors[12] = Math.trunc((2 * r1 + r0) / 3);
    colors[13] = Math.trunc((2 * g1 + g0) / 3);
    colors[14] = Math.trunc((2 * b1 + b0) / 3);
  } else {
    colors[8] = (r0 + r1) >>> 1;
    colors[9] = (g0 + g1) >>> 1;
    colors[10] = (b0 + b1) >>> 1;
    colors[12] = 0;
    colors[13] = 0;
    colors[14] = 0;
  }
}

function unpackIndices(block: Uint8Array, offset: number): void {
  for (let half = 0; half < 2; half++) {
    const base = offset + half * 3;
    const bits = block[base] | (block[base + 1] << 8) | (block[base + 2] << 16);
    for (let i = 0; i < 8; i++) indices[half * 8 + i] = (bits >>> (i * 3)) & 0x7;
  }
}

function buildAlphaTable(a0: number, a1: number): void {
  alphaTable[0] = a0;
  alphaTable[1] = a1;
  if (a0 > a1) {
    for (let code = 2; code < 8; code++) {
      alphaTable[code] = Math.trunc(((8 - code) * a0 + (code - 1) * a1) / 7);
    }
  } else {
    for (let code = 2; code < 6; code++) {
      alphaTable[code] = Math.trunc(((6 - code) * a0 + (code - 1) * a1) / 5);
    }
    alphaTable[6] = 0;
    alphaTable[7] = 255;
  }
}

/**
 * One opaque BC1 block (FFmpeg `dxt1_block`) into RGBA8 at `dst` with
 * `stride` bytes per row. Index 3 of a three-color block is opaque black.
 */
export function decodeDxt1Block(
  dst: Uint8Array,
  dstOffset: number,
  stride: number,
  block: Uint8Array,
  blockOffset: number,
): void {
  const color0 = block[blockOffset] | (block[blockOffset + 1] << 8);
  const color1 = block[blockOffset + 2] | (block[blockOffset + 3] << 8);
  expandColors(color0, color1, false);
  for (let y = 0; y < 4; y++) {
    const code = block[blockOffset + 4 + y];
    let p = dstOffset + y * stride;
    for (let x = 0; x < 4; x++, p += 4) {
      const c = ((code >>> (x * 2)) & 3) * 4;
      dst[p] = colors[c];
      dst[p + 1] = colors[c + 1];
      dst[p + 2] = colors[c + 2];
      dst[p + 3] = 255;
    }
  }
}

/**
 * One BC3 block holding premultiplied alpha (FFmpeg `dxt4_block`), converted
 * to straight alpha the way FFmpeg does (`premult2straight`).
 */
export function decodeDxt4Block(
  dst: Uint8Array,
  dstOffset: number,
  stride: number,
  block: Uint8Array,
  blockOffset: number,
): void {
  buildAlphaTable(block[blockOffset], block[blockOffset + 1]);
  unpackIndices(block, blockOffset + 2);
  const color0 = block[blockOffset + 8] | (block[blockOffset + 9] << 8);
  const color1 = block[blockOffset + 10] | (block[blockOffset + 11] << 8);
  expandColors(color0, color1, true);
  for (let y = 0; y < 4; y++) {
    const code = block[blockOffset + 12 + y];
    let p = dstOffset + y * stride;
    for (let x = 0; x < 4; x++, p += 4) {
      const c = ((code >>> (x * 2)) & 3) * 4;
      const a = alphaTable[indices[y * 4 + x]];
      let r = colors[c];
      let g = colors[c + 1];
      let b = colors[c + 2];
      if (a !== 0) {
        r = Math.min(Math.trunc((r * 255) / a), 255);
        g = Math.min(Math.trunc((g * 255) / a), 255);
        b = Math.min(Math.trunc((b * 255) / a), 255);
      }
      dst[p] = r;
      dst[p + 1] = g;
      dst[p + 2] = b;
      dst[p + 3] = a;
    }
  }
}

/** One BC4 block (FFmpeg `rgtc1u_gray_block`) into an 8-bit plane. */
export function decodeRgtc1GrayBlock(
  dst: Uint8Array,
  dstOffset: number,
  stride: number,
  block: Uint8Array,
  blockOffset: number,
): void {
  buildAlphaTable(block[blockOffset], block[blockOffset + 1]);
  unpackIndices(block, blockOffset + 2);
  for (let y = 0; y < 4; y++) {
    const row = dstOffset + y * stride;
    for (let x = 0; x < 4; x++) dst[row + x] = alphaTable[indices[y * 4 + x]];
  }
}

export type BlockDecoder = typeof decodeDxt1Block;

/**
 * Run a block decoder over a `width`x`height` area (whole blocks only, as
 * FFmpeg's texturedsp does) into a plane with `pixelBytes` per pixel.
 * `blockStride` is the distance between blocks in `tex`, which lets the
 * two halves of a BC5-style block be decoded separately.
 */
export function decodeBlockGrid(
  decode: BlockDecoder,
  tex: Uint8Array,
  texOffset: number,
  blockStride: number,
  width: number,
  height: number,
  dst: Uint8Array,
  stride: number,
  pixelBytes: number,
): void {
  const blocksX = Math.floor(width / 4);
  const blocksY = Math.floor(height / 4);
  for (let by = 0; by < blocksY; by++) {
    const row = by * 4 * stride;
    const first = by * blocksX;
    for (let bx = 0; bx < blocksX; bx++) {
      decode(dst, row + bx * 4 * pixelBytes, stride, tex, texOffset + (first + bx) * blockStride);
    }
  }
}
