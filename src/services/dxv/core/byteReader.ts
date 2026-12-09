// SPDX-License-Identifier: LGPL-2.1-or-later
// Little-endian byte reader with the clamping semantics of FFmpeg's
// GetByteContext (libavcodec/bytestream.h): reads past the end return 0 and
// move to the end instead of throwing, because the DXV decompressors rely on
// that behaviour for their bounds checks.
// Ported from FFmpeg 8.0.1, libavcodec/bytestream.h:
//   Copyright (c) 2006 Baptiste Coudurier
//   Copyright (c) 2012 Aneesh Dogra (lionaneesh)
// This file is free software under the GNU Lesser General Public License,
// version 2.1 or (at your option) any later version; see
// licenses/LGPL-2.1.txt. TypeScript port for MasterSelects, 2026.

export class ByteReader {
  readonly buffer: Uint8Array;
  private position = 0;

  constructor(buffer: Uint8Array) {
    this.buffer = buffer;
  }

  get bytesLeft(): number {
    return this.buffer.length - this.position;
  }

  tell(): number {
    return this.position;
  }

  u8(): number {
    if (this.bytesLeft < 1) {
      this.position = this.buffer.length;
      return 0;
    }
    return this.buffer[this.position++];
  }

  le16(): number {
    if (this.bytesLeft < 2) {
      this.position = this.buffer.length;
      return 0;
    }
    const p = this.position;
    this.position += 2;
    return this.buffer[p] | (this.buffer[p + 1] << 8);
  }

  le32(): number {
    if (this.bytesLeft < 4) {
      this.position = this.buffer.length;
      return 0;
    }
    const p = this.position;
    this.position += 4;
    return (
      this.buffer[p]
      | (this.buffer[p + 1] << 8)
      | (this.buffer[p + 2] << 16)
      | (this.buffer[p + 3] << 24)
    ) >>> 0;
  }

  peekU8(): number {
    return this.bytesLeft < 1 ? 0 : this.buffer[this.position];
  }

  skip(count: number): void {
    this.position += Math.max(0, Math.min(count, this.bytesLeft));
  }

  seekSet(offset: number): void {
    this.position = Math.max(0, Math.min(offset, this.buffer.length));
  }

  seekCur(offset: number): void {
    this.position += Math.max(-this.position, Math.min(offset, this.bytesLeft));
  }

  /** Copy up to `count` bytes into `target`; returns how many were copied. */
  readInto(target: Uint8Array, targetOffset: number, count: number): number {
    const n = Math.max(0, Math.min(count, this.bytesLeft, target.length - targetOffset));
    target.set(this.buffer.subarray(this.position, this.position + n), targetOffset);
    this.position += n;
    return n;
  }
}

export function rl16(buffer: Uint8Array, offset: number): number {
  return buffer[offset] | (buffer[offset + 1] << 8);
}

export function rl32(buffer: Uint8Array, offset: number): number {
  return (
    buffer[offset]
    | (buffer[offset + 1] << 8)
    | (buffer[offset + 2] << 16)
    | (buffer[offset + 3] << 24)
  ) >>> 0;
}

export function wl16(buffer: Uint8Array, offset: number, value: number): void {
  buffer[offset] = value & 0xff;
  buffer[offset + 1] = (value >>> 8) & 0xff;
}

export function wl32(buffer: Uint8Array, offset: number, value: number): void {
  buffer[offset] = value & 0xff;
  buffer[offset + 1] = (value >>> 8) & 0xff;
  buffer[offset + 2] = (value >>> 16) & 0xff;
  buffer[offset + 3] = (value >>> 24) & 0xff;
}
