// DXV encoding from BC blocks: pads the texture to 16x16 pixels as Resolume
// requires (the padding is zero blocks: black, transparent with alpha, like
// FFmpeg's zero pixels), then packs it. BC compression itself is the
// caller's: BC1 for DXT1, BC3 with premultiplied colour for DXT5 (the editor
// shares HAP's WebGPU and CPU encoders).

import { DxvDxt1Packer, encodeDxvDxt1Frame } from './compress';
import { DxvDxt5Packer, encodeDxvDxt5Frame } from './compressDxt5';
import { DXV_MAX_DIMENSION } from './formats';

/** Smallest picture height a DXV decoder accepts. */
export const DXV_MIN_HEIGHT = 5;

/** Texture size the encoder writes: width and height padded to 16 pixels. */
export function dxvEncodedSize(width: number, height: number): { width: number; height: number } {
  return { width: Math.ceil(width / 16) * 16, height: Math.ceil(height / 16) * 16 };
}

/**
 * Copy BC blocks of a `width`x`height` picture (ceil(width/4) x ceil(height/4)
 * blocks of `blockBytes`, row-major) into the 16x16-padded block grid; new
 * blocks are zero, which decodes as black (transparent black for DXT5).
 */
export function padDxvBlocks(blocks: Uint8Array, width: number, height: number, blockBytes: 8 | 16): Uint8Array {
  const blocksX = Math.ceil(width / 4);
  const blocksY = Math.ceil(height / 4);
  const rowBytes = blocksX * blockBytes;
  if (blocks.length !== rowBytes * blocksY) {
    throw new Error(`DXV: ${width}x${height} needs ${rowBytes * blocksY} bytes of BC blocks, got ${blocks.length}`);
  }
  const padded = dxvEncodedSize(width, height);
  const paddedX = padded.width / 4;
  const paddedY = padded.height / 4;
  if (paddedX === blocksX && paddedY === blocksY) return blocks;
  const out = new Uint8Array(paddedX * paddedY * blockBytes);
  for (let y = 0; y < blocksY; y++) {
    out.set(blocks.subarray(y * rowBytes, (y + 1) * rowBytes), y * paddedX * blockBytes);
  }
  return out;
}

/** {@link padDxvBlocks} for BC1 blocks. */
export function padDxt1Blocks(blocks: Uint8Array, width: number, height: number): Uint8Array {
  return padDxvBlocks(blocks, width, height, 8);
}

function checkEncodableSize(width: number, height: number): void {
  // Decoders read the height in 4-row steps and need at least 8 such rows
  // (FFmpeg dxv.c: coded_height / 2 / 4 >= 1), so 5 rows is the minimum.
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < DXV_MIN_HEIGHT
    || width > DXV_MAX_DIMENSION || height > DXV_MAX_DIMENSION) {
    throw new Error(`DXV: cannot encode ${width}x${height} (${DXV_MIN_HEIGHT} to ${DXV_MAX_DIMENSION} rows, 1 to ${DXV_MAX_DIMENSION} columns)`);
  }
}

function paddedBlockCount(width: number, height: number): number {
  const padded = dxvEncodedSize(width, height);
  return (padded.width / 4) * (padded.height / 4);
}

/** Encodes DXV 3 DXT1 ("normal quality", no alpha) frames of one size from BC1 blocks. */
export class DxvDxt1Encoder {
  readonly width: number;
  readonly height: number;
  private readonly packer: DxvDxt1Packer;

  constructor(width: number, height: number) {
    checkEncodableSize(width, height);
    this.width = width;
    this.height = height;
    this.packer = new DxvDxt1Packer(paddedBlockCount(width, height) * 8);
  }

  /** One frame (a QuickTime sample) from the BC1 blocks of the unpadded picture. */
  encode(blocks: Uint8Array): Uint8Array {
    return encodeDxvDxt1Frame(padDxt1Blocks(blocks, this.width, this.height), this.packer);
  }
}

/**
 * Encodes DXV 3 DXT5 ("normal quality" with alpha) frames of one size from BC3
 * blocks whose colour is premultiplied by alpha (encode format
 * 'bc3-premultiplied'); decoders divide it out again.
 */
export class DxvDxt5Encoder {
  readonly width: number;
  readonly height: number;
  private readonly packer: DxvDxt5Packer;

  constructor(width: number, height: number) {
    checkEncodableSize(width, height);
    this.width = width;
    this.height = height;
    this.packer = new DxvDxt5Packer(paddedBlockCount(width, height) * 16);
  }

  /** One frame (a QuickTime sample) from the premultiplied BC3 blocks of the unpadded picture. */
  encode(blocks: Uint8Array): Uint8Array {
    return encodeDxvDxt5Frame(padDxvBlocks(blocks, this.width, this.height, 16), this.packer);
  }
}
