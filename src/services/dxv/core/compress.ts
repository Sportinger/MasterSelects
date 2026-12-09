// SPDX-License-Identifier: LGPL-2.1-or-later
// DXV DXT1 texture packing: back-references to earlier color words, index
// words and whole blocks, so FFmpeg and the Resolume software decode it as
// DXV 3 "normal quality". From the same BC1 blocks this writes byte for byte
// the packets of FFmpeg's encoder.
// Ported from FFmpeg 8.0.1, libavcodec/dxvenc.c (dxv_compress_dxt1, with the
// combo table of commit d4556c98f0 "improve compatibility with Resolume
// products"):
//   Copyright (C) 2024 Emma Worley
// This file is free software under the GNU Lesser General Public License,
// version 2.1 or (at your option) any later version; see
// licenses/LGPL-2.1.txt. TypeScript port for MasterSelects, 2026.

import { buildDxvFrame } from './frame';
import { DXV_TAG_DXT1 } from './formats';

/** How far back (in 32-bit words) a reference may reach. */
const LOOKBACK_WORDS = 0x20202;

/**
 * Hash map from one or two 32-bit words to a word position: linear probing
 * with backward-shift deletion, cleared in O(1) by bumping a generation.
 * Holds the same entries as FFmpeg's FFHashtableContext in dxvenc.c.
 */
export class WordPositionMap {
  private readonly mask: number;
  private readonly keyA: Uint32Array;
  private readonly keyB: Uint32Array;
  private readonly value: Uint32Array;
  private readonly used: Uint32Array;
  private generation = 1;

  constructor(maxEntries: number) {
    let capacity = 16;
    while (capacity < maxEntries * 2) capacity *= 2;
    this.mask = capacity - 1;
    this.keyA = new Uint32Array(capacity);
    this.keyB = new Uint32Array(capacity);
    this.value = new Uint32Array(capacity);
    this.used = new Uint32Array(capacity);
  }

  clear(): void {
    this.generation++;
    if (this.generation === 0xffffffff) {
      this.used.fill(0);
      this.generation = 1;
    }
  }

  private home(a: number, b: number): number {
    return (Math.imul(a ^ Math.imul(b, 0x85ebca6b), 0x9e3779b1) >>> 0) & this.mask;
  }

  private find(a: number, b: number): number {
    let slot = this.home(a, b);
    while (this.used[slot] === this.generation) {
      if (this.keyA[slot] === a && this.keyB[slot] === b) return slot;
      slot = (slot + 1) & this.mask;
    }
    return -1;
  }

  /** Stored position, or -1. */
  get(a: number, b = 0): number {
    const slot = this.find(a, b);
    return slot < 0 ? -1 : this.value[slot];
  }

  set(a: number, b: number, position: number): void {
    let slot = this.home(a, b);
    while (this.used[slot] === this.generation) {
      if (this.keyA[slot] === a && this.keyB[slot] === b) {
        this.value[slot] = position;
        return;
      }
      slot = (slot + 1) & this.mask;
    }
    this.used[slot] = this.generation;
    this.keyA[slot] = a;
    this.keyB[slot] = b;
    this.value[slot] = position;
  }

  delete(a: number, b = 0): void {
    let hole = this.find(a, b);
    if (hole < 0) return;
    let slot = hole;
    for (;;) {
      slot = (slot + 1) & this.mask;
      if (this.used[slot] !== this.generation) break;
      const home = this.home(this.keyA[slot], this.keyB[slot]);
      // Move the entry into the hole unless its home lies cyclically in (hole, slot].
      const inRange = hole <= slot ? home > hole && home <= slot : home > hole || home <= slot;
      if (inRange) continue;
      this.keyA[hole] = this.keyA[slot];
      this.keyB[hole] = this.keyB[slot];
      this.value[hole] = this.value[slot];
      hole = slot;
    }
    this.used[hole] = 0;
  }
}

/** Reusable DXT1 packer; keeps its tables between frames of one size. */
export class DxvDxt1Packer {
  private readonly words: number;
  private readonly color: WordPositionMap;
  private readonly lut: WordPositionMap;
  private readonly combo: WordPositionMap;
  private readonly out: Uint8Array;

  /** `textureBytes`: BC1 data size of one frame (multiple of 8). */
  constructor(textureBytes: number) {
    if (textureBytes < 8 || textureBytes % 8 !== 0) {
      throw new Error(`DXV: BC1 texture size ${textureBytes} is not a positive multiple of 8`);
    }
    this.words = textureBytes / 4;
    const entries = Math.min(this.words, LOOKBACK_WORDS) / 2 + 2;
    this.color = new WordPositionMap(entries);
    this.lut = new WordPositionMap(entries);
    this.combo = new WordPositionMap(entries);
    this.out = new Uint8Array(textureBytes + Math.ceil((textureBytes - 8) / 128) * 12);
  }

  /** Packed payload (without the 12-byte header) of one BC1 texture. */
  pack(texture: Uint8Array): Uint8Array {
    if (texture.length !== this.words * 4) {
      throw new Error(`DXV: BC1 texture has ${texture.length} bytes, expected ${this.words * 4}`);
    }
    const w = new Uint32Array(this.words);
    for (let i = 0, o = 0; i < this.words; i++, o += 4) {
      w[i] = (texture[o] | (texture[o + 1] << 8) | (texture[o + 2] << 16) | (texture[o + 3] << 24)) >>> 0;
    }
    const out = this.out;
    let cursor = 0;
    let state = 16;
    let opWord = 0;
    const putLe32 = (v: number) => {
      out[cursor] = v & 0xff;
      out[cursor + 1] = (v >>> 8) & 0xff;
      out[cursor + 2] = (v >>> 16) & 0xff;
      out[cursor + 3] = (v >>> 24) & 0xff;
      cursor += 4;
    };
    // Inverse of the decoder's two-bit opcodes; x = 2 words per element.
    const pushOp = (idx: number) => {
      if (state === 16) {
        opWord = cursor;
        putLe32(0);
        state = 0;
      }
      let op: number;
      if (idx >= 0x102 * 2) {
        op = 3;
        const v = idx / 2 - 0x102;
        out[cursor++] = v & 0xff;
        out[cursor++] = (v >>> 8) & 0xff;
      } else if (idx >= 4) {
        op = 2;
        out[cursor++] = idx / 2 - 2;
      } else if (idx === 2) {
        op = 1;
      } else {
        op = 0;
      }
      out[opWord + (state >>> 2)] |= op << ((state & 3) * 2);
      state++;
    };

    const { color, lut, combo } = this;
    color.clear();
    lut.clear();
    combo.clear();

    let pos = 0;
    combo.set(w[0], w[1], pos);
    putLe32(w[0]);
    color.set(w[0], 0, pos);
    pos++;
    putLe32(w[1]);
    lut.set(w[1], 0, pos);
    pos++;

    while (pos + 2 <= this.words) {
      const comboPrev = combo.get(w[pos], w[pos + 1]);
      const comboIdx = comboPrev >= 0 ? pos - comboPrev : 0;
      pushOp(comboIdx);
      if (pos >= LOOKBACK_WORDS) {
        const old = pos - LOOKBACK_WORDS;
        const prev = combo.get(w[old], w[old + 1]);
        if (prev >= 0 && prev <= old) combo.delete(w[old], w[old + 1]);
      }
      combo.set(w[pos], w[pos + 1], pos);

      if (!comboIdx) {
        const prev = color.get(w[pos]);
        const idx = prev >= 0 ? pos - prev : 0;
        pushOp(idx);
        if (!idx) putLe32(w[pos]);
      }
      if (pos >= LOOKBACK_WORDS) {
        const old = pos - LOOKBACK_WORDS;
        const prev = color.get(w[old]);
        if (prev >= 0 && prev <= old) color.delete(w[old]);
      }
      color.set(w[pos], 0, pos);
      pos++;

      if (!comboIdx) {
        const prev = lut.get(w[pos]);
        const idx = prev >= 0 ? pos - prev : 0;
        pushOp(idx);
        if (!idx) putLe32(w[pos]);
      }
      if (pos >= LOOKBACK_WORDS) {
        const old = pos - LOOKBACK_WORDS;
        const prev = lut.get(w[old]);
        if (prev >= 0 && prev <= old) lut.delete(w[old]);
      }
      lut.set(w[pos], 0, pos);
      pos++;
    }
    return out.slice(0, cursor);
  }
}

/** One complete DXV 3 DXT1 frame (header + packed texture) from BC1 blocks. */
export function encodeDxvDxt1Frame(texture: Uint8Array, packer = new DxvDxt1Packer(texture.length)): Uint8Array {
  const payload = packer.pack(texture);
  return buildDxvFrame(DXV_TAG_DXT1, payload);
}
