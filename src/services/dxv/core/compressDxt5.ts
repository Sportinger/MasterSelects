// SPDX-License-Identifier: LGPL-2.1-or-later
// DXV DXT5 texture packing ("normal quality" with alpha). FFmpeg has no DXV
// DXT5 encoder; this writes the opcode stream that FFmpeg's decoder reads in
// libavcodec/dxv.c (dxv_decompress_dxt5), mirrored by decompressDxt5 in
// decompress.ts:
//   - first block: four literal words;
//   - alpha half (two words) of every further block: 0 copies whole earlier
//     blocks, 1 repeats the previous block's alpha for a run of blocks,
//     2 references the alpha of a block 2..65537 blocks back, 3 literal;
//   - colour half (colour and index word): two-bit opcodes as in DXT1 with
//     a stride of one block (1 = previous block, 2 = 2..257 back, 3 =
//     258..65793 back, 0 = word by word, each again a reference or literal).
// Written for MasterSelects, 2026, under the license of the decoder it mirrors.

import { WordPositionMap } from './compress';
import { buildDxvFrame } from './frame';
import { DXV_TAG_DXT5 } from './formats';

/** Farthest block distance each opcode can reach. */
const ALPHA_REF_MAX = 2 + 0xffff;
const SHORT_REF_MAX = 2 + 0xff;
const LONG_REF_MAX = 0x102 + 0xffff;

/** Reusable DXT5 packer; keeps its tables between frames of one size. */
export class DxvDxt5Packer {
  private readonly blocks: number;
  private readonly alpha: WordPositionMap;
  private readonly combo: WordPositionMap;
  private readonly color: WordPositionMap;
  private readonly lut: WordPositionMap;
  private readonly out: Uint8Array;
  private cursor = 0;
  private opWord = 0;
  private opState = 16;

  /** `textureBytes`: BC3 data size of one frame (multiple of 16). */
  constructor(textureBytes: number) {
    if (textureBytes < 16 || textureBytes % 16 !== 0) {
      throw new Error(`DXV: BC3 texture size ${textureBytes} is not a positive multiple of 16`);
    }
    this.blocks = textureBytes / 16;
    const entries = this.blocks + 2;
    this.alpha = new WordPositionMap(entries);
    this.combo = new WordPositionMap(entries);
    this.color = new WordPositionMap(entries);
    this.lut = new WordPositionMap(entries);
    // Worst case per block: 16 literal bytes plus four opcodes (one byte).
    this.out = new Uint8Array(this.blocks * 17 + 16);
  }

  /** Packed payload (without the 12-byte header) of one BC3 texture. */
  pack(texture: Uint8Array): Uint8Array {
    if (texture.length !== this.blocks * 16) {
      throw new Error(`DXV: BC3 texture has ${texture.length} bytes, expected ${this.blocks * 16}`);
    }
    const w = new Uint32Array(this.blocks * 4);
    for (let i = 0, o = 0; i < w.length; i++, o += 4) {
      w[i] = (texture[o] | (texture[o + 1] << 8) | (texture[o + 2] << 16) | (texture[o + 3] << 24)) >>> 0;
    }
    const { alpha, combo, color, lut } = this;
    alpha.clear();
    combo.clear();
    color.clear();
    lut.clear();
    this.cursor = 0;
    this.opState = 16;

    for (let i = 0; i < 4; i++) this.putLe32(w[i]);
    this.remember(w, 0);

    let run = 0;
    let b = 1;
    while (b < this.blocks) {
      const at = b * 4;
      if (run > 0) {
        run--; // the decoder repeats the previous alpha on its own
      } else if (sameBlock(w, at, at - 4)) {
        let count = 1;
        while (b + count < this.blocks && sameBlock(w, at + count * 4, at - 4)) count++;
        this.pushOp(0);
        this.putCount(count - 1, 255);
        for (let k = 0; k < count; k++) this.remember(w, b + k);
        b += count;
        continue;
      } else if (w[at] === w[at - 4] && w[at + 1] === w[at - 3]) {
        while (b + run + 1 < this.blocks && w[at + (run + 1) * 4] === w[at] && w[at + (run + 1) * 4 + 1] === w[at + 1]) run++;
        this.pushOp(1);
        this.putCount(run, 255);
      } else {
        const d = this.distance(alpha.get(w[at], w[at + 1]), b, ALPHA_REF_MAX);
        if (d >= 2) {
          this.pushOp(2);
          this.putLe16(d - 2);
        } else {
          this.pushOp(3);
          this.putLe32(w[at]);
          this.putLe32(w[at + 1]);
        }
      }
      this.packColorHalf(w, b);
      this.remember(w, b);
      b++;
    }
    return this.out.slice(0, this.cursor);
  }

  private packColorHalf(w: Uint32Array, b: number): void {
    const at = b * 4 + 2;
    if (w[at] === w[at - 4] && w[at + 1] === w[at - 3]) {
      this.pushOp(1);
      return;
    }
    const pair = this.distance(this.combo.get(w[at], w[at + 1]), b, LONG_REF_MAX);
    if (pair >= 2) {
      this.pushReference(pair);
      return;
    }
    this.pushOp(0);
    this.packWord(w, at, this.color.get(w[at]), b);
    this.packWord(w, at + 1, this.lut.get(w[at + 1]), b);
  }

  private packWord(w: Uint32Array, at: number, previous: number, b: number): void {
    if (w[at] === w[at - 4]) {
      this.pushOp(1);
      return;
    }
    const d = this.distance(previous, b, LONG_REF_MAX);
    if (d >= 2) {
      this.pushReference(d);
    } else {
      this.pushOp(0);
      this.putLe32(w[at]);
    }
  }

  /** Opcode 2 or 3 for a colour-half reference `d` (2..65793) blocks back. */
  private pushReference(d: number): void {
    if (d <= SHORT_REF_MAX) {
      this.pushOp(2);
      this.out[this.cursor++] = d - 2;
    } else {
      this.pushOp(3);
      this.putLe16(d - 0x102);
    }
  }

  /** Blocks between `b` and an earlier block, or 0 when none is in reach. */
  private distance(previous: number, b: number, max: number): number {
    if (previous < 0) return 0;
    const d = b - previous;
    return d >= 1 && d <= max ? d : 0;
  }

  private remember(w: Uint32Array, b: number): void {
    const at = b * 4;
    this.alpha.set(w[at], w[at + 1], b);
    this.combo.set(w[at + 2], w[at + 3], b);
    this.color.set(w[at + 2], 0, b);
    this.lut.set(w[at + 3], 0, b);
  }

  /** Two-bit opcode; a new 32-bit opcode word starts every 16 opcodes, before its first payload. */
  private pushOp(op: number): void {
    if (this.opState === 16) {
      this.opWord = this.cursor;
      this.putLe32(0);
      this.opState = 0;
    }
    this.out[this.opWord + (this.opState >>> 2)] |= op << ((this.opState & 3) * 2);
    this.opState++;
  }

  /** A byte, extended by 16-bit words when it is `limit` (how the decoder reads runs and copy counts). */
  private putCount(value: number, limit: number): void {
    if (value < limit) {
      this.out[this.cursor++] = value;
      return;
    }
    this.out[this.cursor++] = limit;
    let rest = value - limit;
    while (rest >= 0xffff) {
      this.putLe16(0xffff);
      rest -= 0xffff;
    }
    this.putLe16(rest);
  }

  private putLe16(v: number): void {
    this.out[this.cursor++] = v & 0xff;
    this.out[this.cursor++] = (v >>> 8) & 0xff;
  }

  private putLe32(v: number): void {
    this.putLe16(v & 0xffff);
    this.putLe16(v >>> 16);
  }
}

function sameBlock(w: Uint32Array, a: number, b: number): boolean {
  return w[a] === w[b] && w[a + 1] === w[b + 1] && w[a + 2] === w[b + 2] && w[a + 3] === w[b + 3];
}

/** One complete DXV 3 DXT5 frame (header + packed texture) from premultiplied BC3 blocks. */
export function encodeDxvDxt5Frame(texture: Uint8Array, packer = new DxvDxt5Packer(texture.length)): Uint8Array {
  return buildDxvFrame(DXV_TAG_DXT5, packer.pack(texture));
}
