// DXV encoding from BC1 blocks: pads the texture to 16x16 pixels as Resolume
// requires (the padding is black, like FFmpeg's zero pixels), then packs it.
// BC compression itself is the caller's: any BC1 encoder works (the editor
// shares HAP's WebGPU and CPU encoders).

import { DxvDxt1Packer, encodeDxvDxt1Frame } from './compress';
import { DXV_MAX_DIMENSION } from './formats';

/** Smallest picture height a DXV decoder accepts. */
export const DXV_MIN_HEIGHT = 5;

/** Texture size the encoder writes: width and height padded to 16 pixels. */
export function dxvEncodedSize(width: number, height: number): { width: number; height: number } {
  return { width: Math.ceil(width / 16) * 16, height: Math.ceil(height / 16) * 16 };
}

/**
 * Copy BC1 blocks of a `width`x`height` picture (ceil(width/4) x ceil(height/4)
 * blocks, row-major) into the 16x16-padded block grid; new blocks are zero,
 * which decodes as black.
 */
export function padDxt1Blocks(blocks: Uint8Array, width: number, height: number): Uint8Array {
  const blocksX = Math.ceil(width / 4);
  const blocksY = Math.ceil(height / 4);
  if (blocks.length !== blocksX * blocksY * 8) {
    throw new Error(`DXV: ${width}x${height} needs ${blocksX * blocksY * 8} bytes of BC1 blocks, got ${blocks.length}`);
  }
  const padded = dxvEncodedSize(width, height);
  const paddedX = padded.width / 4;
  const paddedY = padded.height / 4;
  if (paddedX === blocksX && paddedY === blocksY) return blocks;
  const out = new Uint8Array(paddedX * paddedY * 8);
  for (let y = 0; y < blocksY; y++) {
    out.set(blocks.subarray(y * blocksX * 8, (y + 1) * blocksX * 8), y * paddedX * 8);
  }
  return out;
}

/** Encodes DXV 3 DXT1 ("normal quality", no alpha) frames of one size from BC1 blocks. */
export class DxvDxt1Encoder {
  readonly width: number;
  readonly height: number;
  private readonly packer: DxvDxt1Packer;

  constructor(width: number, height: number) {
    // Decoders read the height in 4-row steps and need at least 8 such rows
    // (FFmpeg dxv.c: coded_height / 2 / 4 >= 1), so 5 rows is the minimum.
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < DXV_MIN_HEIGHT
      || width > DXV_MAX_DIMENSION || height > DXV_MAX_DIMENSION) {
      throw new Error(`DXV: cannot encode ${width}x${height} (${DXV_MIN_HEIGHT} to ${DXV_MAX_DIMENSION} rows, 1 to ${DXV_MAX_DIMENSION} columns)`);
    }
    this.width = width;
    this.height = height;
    const padded = dxvEncodedSize(width, height);
    this.packer = new DxvDxt1Packer((padded.width / 4) * (padded.height / 4) * 8);
  }

  /** One frame (a QuickTime sample) from the BC1 blocks of the unpadded picture. */
  encode(blocks: Uint8Array): Uint8Array {
    return encodeDxvDxt1Frame(padDxt1Blocks(blocks, this.width, this.height), this.packer);
  }
}
