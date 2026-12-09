// SPDX-License-Identifier: LGPL-2.1-or-later
// DXV texture decompressors: the LZ-style word copies of DXT1/DXT5, the
// opcode-table schemes of the YCoCg formats (YCG6, YG10), and LZF/raw for
// the older DXV versions. They rebuild raw BC block data; turning blocks
// into pixels happens in textureBlocks.ts or on the GPU.
// Ported from FFmpeg 8.0.1, libavcodec/dxv.c and libavcodec/lzf.c:
//   Copyright (C) 2015 Vittorio Giovara
//   Copyright (C) 2018 Paul B Mahol
//   Copyright (c) 2015 Luca Barbato (lzf.c)
// This file is free software under the GNU Lesser General Public License,
// version 2.1 or (at your option) any later version; see
// licenses/LGPL-2.1.txt. TypeScript port for MasterSelects, 2026.

import { ByteReader, rl16, rl32, wl16, wl32 } from './byteReader';

export class DxvDataError extends Error {
  constructor(message: string) {
    super(`DXV: ${message}`);
    this.name = 'DxvDataError';
  }
}

function fail(message: string): never {
  throw new DxvDataError(message);
}

/** Opcode state shared by the two-bit back-reference schemes of DXT1/DXT5. */
interface Checkpoint {
  value: number;
  state: number;
  op: number;
  idx: number;
}

/**
 * Next two-bit opcode: 0 copies a new element, 1 the element `x` back,
 * 2 and 3 an element a byte- or word-coded distance back (FFmpeg CHECKPOINT).
 */
function checkpoint(gb: ByteReader, cp: Checkpoint, x: number, pos: number): void {
  if (cp.state === 0) {
    if (gb.bytesLeft < 4) fail('opcode word truncated');
    cp.value = gb.le32();
    cp.state = 16;
  }
  cp.op = cp.value & 3;
  cp.value >>>= 2;
  cp.state--;
  if (cp.op === 1) {
    cp.idx = x;
  } else if (cp.op === 2) {
    cp.idx = (gb.u8() + 2) * x;
    if (cp.idx > pos) fail(`back-reference ${cp.idx} > ${pos}`);
  } else if (cp.op === 3) {
    cp.idx = (gb.le16() + 0x102) * x;
    if (cp.idx > pos) fail(`back-reference ${cp.idx} > ${pos}`);
  }
}

/** DXT1 texture: 32-bit words, color/index pairs addressed in steps of two. */
export function decompressDxt1(gb: ByteReader, tex: Uint8Array, texSize: number): void {
  const words = new Uint32Array(tex.buffer, tex.byteOffset, tex.byteLength >>> 2);
  const end = Math.floor(texSize / 4);
  const cp: Checkpoint = { value: 0, state: 0, op: 0, idx: 0 };
  words[0] = gb.le32();
  words[1] = gb.le32();
  let pos = 2;
  while (pos + 2 <= end) {
    checkpoint(gb, cp, 2, pos);
    if (cp.op) {
      words[pos] = words[pos - cp.idx];
      pos++;
      words[pos] = words[pos - cp.idx];
      pos++;
    } else {
      checkpoint(gb, cp, 2, pos);
      words[pos] = cp.op ? words[pos - cp.idx] : gb.le32();
      pos++;
      checkpoint(gb, cp, 2, pos);
      words[pos] = cp.op ? words[pos - cp.idx] : gb.le32();
      pos++;
    }
  }
}

/** DXT5 texture: runs of repeated blocks plus the DXT1-style word copies. */
export function decompressDxt5(gb: ByteReader, tex: Uint8Array, texSize: number): void {
  const words = new Uint32Array(tex.buffer, tex.byteOffset, tex.byteLength >>> 2);
  const end = Math.floor(texSize / 4);
  const cp: Checkpoint = { value: 0, state: 0, op: 0, idx: 0 };
  for (let i = 0; i < 4; i++) words[i] = gb.le32();
  let pos = 4;
  let run = 0;
  const checkIdx = () => {
    if (cp.idx > pos || (pos - cp.idx) + 2 > end) fail('DXT5 back-reference out of range');
  };
  while (pos + 2 <= end) {
    if (run) {
      run--;
      words[pos] = words[pos - 4];
      pos++;
      words[pos] = words[pos - 4];
      pos++;
    } else {
      if (gb.bytesLeft < 1) fail('DXT5 data truncated');
      if (cp.state === 0) {
        cp.value = gb.le32();
        cp.state = 16;
      }
      cp.op = cp.value & 3;
      cp.value >>>= 2;
      cp.state--;
      if (cp.op === 0) {
        let check = gb.u8() + 1;
        if (check === 256) {
          let probe: number;
          do {
            probe = gb.le16();
            check += probe;
          } while (probe === 0xffff);
        }
        while (check && pos + 4 <= end) {
          for (let i = 0; i < 4; i++, pos++) words[pos] = words[pos - 4];
          check--;
        }
        continue;
      } else if (cp.op === 1) {
        run = gb.u8();
        if (run === 255) {
          let probe: number;
          do {
            probe = gb.le16();
            run += probe;
          } while (probe === 0xffff);
        }
        words[pos] = words[pos - 4];
        pos++;
        words[pos] = words[pos - 4];
        pos++;
      } else if (cp.op === 2) {
        cp.idx = 8 + 4 * gb.le16();
        checkIdx();
        words[pos] = words[pos - cp.idx];
        pos++;
        words[pos] = words[pos - cp.idx];
        pos++;
      } else {
        words[pos++] = gb.le32();
        words[pos++] = gb.le32();
      }
    }

    checkpoint(gb, cp, 4, pos);
    if (pos + 2 > end) fail('DXT5 texture overrun');
    if (cp.op) {
      checkIdx();
      words[pos] = words[pos - cp.idx];
      pos++;
      words[pos] = words[pos - cp.idx];
      pos++;
    } else {
      checkpoint(gb, cp, 4, pos);
      if (cp.op) checkIdx();
      words[pos] = cp.op ? words[pos - cp.idx] : gb.le32();
      pos++;
      checkpoint(gb, cp, 4, pos);
      words[pos] = cp.op ? words[pos - cp.idx] : gb.le32();
      pos++;
    }
  }
}

// ---- Opcode tables of the YCoCg formats ------------------------------------

function clz32NonZero(value: number): number {
  return Math.clz32(value);
}

function fillLengthTable(gb: ByteReader, table: Uint32Array): number {
  let half = 512;
  let bits = 1023;
  let left = 1024;
  let counter = 0;
  let rshift = 10;
  let lshift = 30;
  let mask = gb.le32() >>> 2;
  while (left) {
    if (counter >= 256) fail('opcode length table too long');
    const value = (bits & mask) >>> 0;
    left = (left - value) >>> 0;
    mask >>>= rshift;
    lshift -= rshift;
    table[counter++] = value;
    if (lshift < 16) {
      if (gb.bytesLeft <= 0) fail('opcode length table truncated');
      const input = gb.le16();
      mask = (mask + ((input << lshift) >>> 0)) >>> 0;
      lshift += 16;
    }
    if (left < half) {
      half >>>= 1;
      bits >>>= 1;
      rshift--;
    }
  }
  while (counter > 0 && table[counter - 1] === 0) counter--;
  if (counter <= 0) fail('empty opcode length table');
  table.fill(0, counter);
  if (lshift >= 16) gb.seekCur(-2);
  return counter;
}

interface OpcodeTable {
  next: Int16Array;
  val1: Uint8Array;
  val2: Uint8Array;
}

function fillOpcodeTable(table0: Uint32Array, nbElements: number): OpcodeTable {
  const table1: OpcodeTable = {
    next: new Int16Array(1024),
    val1: new Uint8Array(1024),
    val2: new Uint8Array(1024),
  };
  const table2 = new Uint32Array(256);
  table2[0] = table0[0];
  for (let i = 0; i < nbElements - 1; i++) {
    table2[i + 1] = (table0[i + 1] + table2[i]) >>> 0;
  }
  let k = 0;
  if (!table2[0]) {
    do {
      k++;
    } while (k < 256 && !table2[k]);
  }
  let x = 0;
  let j = 2;
  for (let i = 1024; i > 0; i--) {
    table1.val1[x] = k & 0xff;
    while (k < 256 && j > table2[k]) k++;
    x = (x - 383) & 0x3ff;
    j++;
  }
  if (nbElements > 0) table2.set(table0.subarray(0, nbElements));
  for (let i = 0; i < 1024; i++) {
    const val0 = table1.val1[i];
    const val1 = table2[val0];
    table2[val0] = (table2[val0] + 1) >>> 0;
    if (val1 === 0) fail('invalid opcode table');
    const bitsUsed = 31 - clz32NonZero(val1);
    if (bitsUsed > 10) fail('invalid opcode table');
    table1.val2[i] = 10 - bitsUsed;
    table1.next[i] = ((val1 << table1.val2[i]) - 1024) << 16 >> 16;
  }
  return table1;
}

function readOpcodes(
  gb: ByteReader,
  table: Uint32Array,
  dst: Uint8Array,
  opSize: number,
  nbElements: number,
): void {
  const src = gb.buffer;
  const base = gb.tell();
  const optable = fillOpcodeTable(table, nbElements);
  const sizeInBits = gb.le32();
  const endOffset = (Math.floor((sizeInBits + 7) / 8) - 4) >>> 0;
  if ((endOffset | 0) <= 0 || gb.bytesLeft < endOffset) fail('opcode stream truncated');
  if (base + endOffset + 4 > src.length) fail('opcode stream truncated');
  let offset = endOffset;
  let next = rl32(src, base + endOffset);
  const rshift = ((((sizeInBits & 0xff) - 1) & 7) + 15);
  let lshift = 32 - rshift;
  let idx = (next >>> rshift) & 0x3ff;
  for (let i = 0; i < opSize; i++) {
    dst[i] = optable.val1[idx];
    const val = optable.val2[idx];
    const sum = val + lshift;
    const x = (((next << lshift) >>> 0) >>> 1) >>> (31 - val);
    offset = (offset - (sum >>> 3)) >>> 0;
    lshift = sum & 7;
    idx = x + optable.next[idx];
    if (offset > endOffset) fail('opcode stream overrun');
    if (idx < 0 || idx >= 1024) fail('opcode index out of range');
    next = rl32(src, base + offset);
  }
  gb.skip(Math.floor((sizeInBits + 7) / 8) - 4);
}

/** Read one opcode array (stored, constant, or entropy-coded); returns bytes consumed. */
function decompressOpcodes(gb: ByteReader, dst: Uint8Array, opSize: number): number {
  const start = gb.tell();
  const flag = gb.peekU8();
  if ((flag & 3) === 0) {
    gb.skip(1);
    if (gb.readInto(dst, 0, opSize) !== opSize) fail('stored opcodes truncated');
  } else if ((flag & 3) === 1) {
    gb.skip(1);
    dst.fill(gb.u8(), 0, opSize);
  } else {
    const table = new Uint32Array(256);
    const elements = fillLengthTable(gb, table);
    readOpcodes(gb, table, dst, opSize, elements);
  }
  return gb.tell() - start;
}

const NO_ENTRY = -1;

function hash16(value: number): number {
  return Math.imul(0x9e3779b1, value & 0xffff) >>> 24;
}

function hash24(value: number): number {
  return Math.imul(0x9e3779b1, value & 0xffffff) >>> 24;
}

interface CgoState {
  dst: number;
  oi: number;
  state: number;
}

function tableEntry(table: Int32Array, gb: ByteReader): number {
  const entry = table[gb.u8()];
  if (entry === NO_ENTRY) fail('opcode refers to an empty table slot');
  return entry;
}

/**
 * Rebuild one 8-byte BC4 block from opcodes. `offset` is 8 when two channels
 * interleave (the previous block of the same channel is 16 bytes back).
 */
function decompressCgo(
  gb: ByteReader,
  tex: Uint8Array,
  texSize: number,
  opData: Uint8Array,
  opSize: number,
  s: CgoState,
  tab0: Int32Array,
  tab1: Int32Array,
  offset: number,
): void {
  const dst = s.dst;
  const prev = 8 + offset;
  const setTab0 = () => { tab0[hash16(rl16(tex, dst))] = dst; };
  const setTab1 = () => { tab1[hash24(rl32(tex, dst + 2))] = dst + 2; };
  const backRef = () => {
    const v = prev * (gb.le16() + 1);
    if (v < 0 || v > dst) fail('block back-reference out of range');
    return dst - v;
  };
  if (s.state <= 0) {
    if (s.oi >= opSize) fail('opcodes exhausted');
    const opcode = opData[s.oi++];
    if (!opcode) {
      let v = gb.u8();
      if (v === 255) {
        let word: number;
        do {
          if (gb.bytesLeft <= 0) fail('run length truncated');
          word = gb.le16();
          v += word;
        } while (word === 0xffff);
      }
      wl32(tex, dst, rl32(tex, dst - prev));
      wl32(tex, dst + 4, rl32(tex, dst - (4 + offset)));
      // FFmpeg jumps into the repeat branch here, which copies again and counts one down.
      s.state = v + 3;
    } else {
      switch (opcode) {
        case 1:
          wl32(tex, dst, rl32(tex, dst - prev));
          wl32(tex, dst + 4, rl32(tex, dst - (4 + offset)));
          break;
        case 2: {
          const t0 = backRef();
          const v = rl32(tex, t0);
          wl32(tex, dst, v);
          wl32(tex, dst + 4, rl32(tex, t0 + 4));
          tab0[hash16(v)] = dst;
          setTab1();
          break;
        }
        case 3:
          wl32(tex, dst, gb.le32());
          wl32(tex, dst + 4, gb.le32());
          setTab0();
          setTab1();
          break;
        case 4: {
          const t3 = tableEntry(tab1, gb);
          wl16(tex, dst, gb.le16());
          wl16(tex, dst + 2, rl16(tex, t3));
          tex[dst + 4] = tex[t3 + 2];
          wl16(tex, dst + 5, gb.le16());
          tex[dst + 7] = gb.u8();
          setTab0();
          break;
        }
        case 5: {
          const t3 = tableEntry(tab1, gb);
          wl16(tex, dst, gb.le16());
          wl16(tex, dst + 2, gb.le16());
          tex[dst + 4] = gb.u8();
          wl16(tex, dst + 5, rl16(tex, t3));
          tex[dst + 7] = tex[t3 + 2];
          setTab0();
          setTab1();
          break;
        }
        case 6: {
          const t0 = tableEntry(tab1, gb);
          const t1 = tableEntry(tab1, gb);
          wl16(tex, dst, gb.le16());
          wl16(tex, dst + 2, rl16(tex, t0));
          tex[dst + 4] = tex[t0 + 2];
          wl16(tex, dst + 5, rl16(tex, t1));
          tex[dst + 7] = tex[t1 + 2];
          setTab0();
          break;
        }
        case 7: {
          const t0 = backRef();
          wl16(tex, dst, gb.le16());
          wl16(tex, dst + 2, rl16(tex, t0 + 2));
          wl32(tex, dst + 4, rl32(tex, t0 + 4));
          setTab0();
          setTab1();
          break;
        }
        case 8: {
          const t1 = tableEntry(tab0, gb);
          wl16(tex, dst, rl16(tex, t1));
          wl16(tex, dst + 2, gb.le16());
          wl32(tex, dst + 4, gb.le32());
          setTab1();
          break;
        }
        case 9: {
          const t1 = tableEntry(tab0, gb);
          const t3 = tableEntry(tab1, gb);
          wl16(tex, dst, rl16(tex, t1));
          wl16(tex, dst + 2, rl16(tex, t3));
          tex[dst + 4] = tex[t3 + 2];
          wl16(tex, dst + 5, gb.le16());
          tex[dst + 7] = gb.u8();
          setTab1();
          break;
        }
        case 10: {
          const t1 = tableEntry(tab0, gb);
          const t3 = tableEntry(tab1, gb);
          wl16(tex, dst, rl16(tex, t1));
          wl16(tex, dst + 2, gb.le16());
          tex[dst + 4] = gb.u8();
          wl16(tex, dst + 5, rl16(tex, t3));
          tex[dst + 7] = tex[t3 + 2];
          setTab1();
          break;
        }
        case 11: {
          const t0 = tableEntry(tab0, gb);
          const t3 = tableEntry(tab1, gb);
          const t1 = tableEntry(tab1, gb);
          wl16(tex, dst, rl16(tex, t0));
          wl16(tex, dst + 2, rl16(tex, t3));
          tex[dst + 4] = tex[t3 + 2];
          wl16(tex, dst + 5, rl16(tex, t1));
          tex[dst + 7] = tex[t1 + 2];
          break;
        }
        case 12: {
          const t1 = tableEntry(tab0, gb);
          const t0 = backRef();
          wl16(tex, dst, rl16(tex, t1));
          wl16(tex, dst + 2, rl16(tex, t0 + 2));
          wl32(tex, dst + 4, rl32(tex, t0 + 4));
          setTab1();
          break;
        }
        case 13:
          wl16(tex, dst, rl16(tex, dst - prev));
          wl16(tex, dst + 2, gb.le16());
          wl32(tex, dst + 4, gb.le32());
          setTab1();
          break;
        case 14: {
          const t3 = tableEntry(tab1, gb);
          wl16(tex, dst, rl16(tex, dst - prev));
          wl16(tex, dst + 2, rl16(tex, t3));
          tex[dst + 4] = tex[t3 + 2];
          wl16(tex, dst + 5, gb.le16());
          tex[dst + 7] = gb.u8();
          setTab1();
          break;
        }
        case 15: {
          const t3 = tableEntry(tab1, gb);
          wl16(tex, dst, rl16(tex, dst - prev));
          wl16(tex, dst + 2, gb.le16());
          tex[dst + 4] = gb.u8();
          wl16(tex, dst + 5, rl16(tex, t3));
          tex[dst + 7] = tex[t3 + 2];
          setTab1();
          break;
        }
        case 16: {
          const t3 = tableEntry(tab1, gb);
          const t1 = tableEntry(tab1, gb);
          wl16(tex, dst, rl16(tex, dst - prev));
          wl16(tex, dst + 2, rl16(tex, t3));
          tex[dst + 4] = tex[t3 + 2];
          wl16(tex, dst + 5, rl16(tex, t1));
          tex[dst + 7] = tex[t1 + 2];
          break;
        }
        case 17: {
          const v = prev * (gb.le16() + 1);
          if (v < 0 || v > dst) fail('block back-reference out of range');
          wl16(tex, dst, rl16(tex, dst - prev));
          wl16(tex, dst + 2, rl16(tex, dst - v + 2));
          wl32(tex, dst + 4, rl32(tex, dst - v + 4));
          setTab1();
          break;
        }
        default:
          break;
      }
    }
  } else {
    wl32(tex, dst, rl32(tex, dst - prev));
    wl32(tex, dst + 4, rl32(tex, dst - (4 + offset)));
    s.state--;
  }
  if (dst + 8 > texSize) fail('block texture overrun');
  s.dst = dst + 8;
}

function newTable(): Int32Array {
  return new Int32Array(256).fill(NO_ENTRY);
}

/** Two interleaved BC4 channels (a BC5 texture): Co/Cg, or Y/alpha in YG10. */
export function decompressCocg(
  gb: ByteReader,
  tex: Uint8Array,
  texSize: number,
  opData0: Uint8Array,
  opData1: Uint8Array,
): void {
  const tab0 = newTable();
  const tab1 = newTable();
  const tab2 = newTable();
  const tab3 = newTable();
  const opOffset = gb.le32() | 0;
  const opSize0 = gb.le32();
  const opSize1 = gb.le32();
  const dataStart = gb.tell();
  if (opOffset < 12 || opOffset - 12 > gb.bytesLeft) fail('chroma opcode offset out of range');
  gb.skip(opOffset - 12);
  if (opSize0 > opData0.length) fail('chroma opcode count too large');
  const skip0 = decompressOpcodes(gb, opData0, opSize0);
  if (opSize1 > opData1.length) fail('chroma opcode count too large');
  const skip1 = decompressOpcodes(gb, opData1, opSize1);
  gb.seekSet(dataStart);

  for (let i = 0; i < 4; i++) wl32(tex, i * 4, gb.le32());
  tab0[hash16(rl16(tex, 0))] = 0;
  tab1[hash24(rl32(tex, 2))] = 2;
  tab2[hash16(rl16(tex, 8))] = 8;
  tab3[hash24(rl32(tex, 10))] = 10;
  const s0: CgoState = { dst: 16, oi: 0, state: 0 };
  const s1: CgoState = { dst: 0, oi: 0, state: 0 };
  while (s0.dst + 10 < texSize) {
    decompressCgo(gb, tex, texSize, opData0, opSize0, s0, tab0, tab1, 8);
    s1.dst = s0.dst;
    decompressCgo(gb, tex, texSize, opData1, opSize1, s1, tab2, tab3, 8);
    s0.dst = s1.dst;
  }
  gb.seekSet(dataStart - 12 + opOffset + skip0 + skip1);
}

/** One BC4 channel (the luma of YCG6). */
export function decompressYo(
  gb: ByteReader,
  tex: Uint8Array,
  texSize: number,
  opData: Uint8Array,
): void {
  const table0 = newTable();
  const table1 = newTable();
  const opOffset = gb.le32() | 0;
  const opSize = gb.le32();
  const dataStart = gb.tell();
  if (opOffset < 8 || opOffset - 8 > gb.bytesLeft) fail('luma opcode offset out of range');
  gb.skip(opOffset - 8);
  if (opSize > opData.length) fail('luma opcode count too large');
  const skip = decompressOpcodes(gb, opData, opSize);
  gb.seekSet(dataStart);

  const v = gb.le32();
  wl32(tex, 0, v);
  const vv = gb.le32();
  table0[hash16(v)] = 0;
  wl32(tex, 4, vv);
  table1[hash24(rl32(tex, 2))] = 2;
  const s: CgoState = { dst: 8, oi: 0, state: 0 };
  while (s.dst < texSize) {
    decompressCgo(gb, tex, texSize, opData, opSize, s, table0, table1, 0);
  }
  gb.seekSet(dataStart + opOffset + skip - 8);
}

/** LZF (older DXV versions). Returns the decompressed byte count. */
export function decompressLzf(gb: ByteReader, tex: Uint8Array): number {
  let len = 0;
  while (gb.bytesLeft > 2) {
    const s = gb.u8();
    if (s < 32) {
      const count = s + 1;
      if (count > tex.length - len) fail('LZF output larger than the frame');
      if (gb.readInto(tex, len, count) !== count) fail('LZF literal truncated');
      len += count;
    } else {
      let l = 2 + (s >>> 5);
      let off = ((s & 0x1f) << 8) + 1;
      if (l === 9) l += gb.u8();
      off += gb.u8();
      if (off > len) fail('LZF back-reference out of range');
      if (l > tex.length - len) fail('LZF output larger than the frame');
      for (let i = 0; i < l; i++, len++) tex[len] = tex[len - off];
    }
  }
  return len;
}

/** Uncompressed texture data. */
export function decompressRaw(gb: ByteReader, tex: Uint8Array, texSize: number): void {
  if (gb.bytesLeft < texSize) fail('raw texture truncated');
  gb.readInto(tex, 0, texSize);
}
