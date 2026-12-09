// DXV frame decoding to pixels. DXT1/DXT5 decode to RGBA exactly like
// FFmpeg; the YCoCg formats decode to Y/Cg/Co(/A) planes exactly like
// FFmpeg's yuv420p/yuva420p output, and to RGBA through a full-range YCoCg
// conversion with 9-3-3-1 chroma upsampling (FFmpeg itself cannot convert
// these frames to RGB).

import {
  decodeBlockGrid,
  decodeDxt1Block,
  decodeDxt4Block,
  decodeRgtc1GrayBlock,
} from './textureBlocks';
import { DXV_MAX_DIMENSION, dxvTextureHasAlpha, type DxvTextureFormat } from './formats';
import { parseDxvFrame, type DxvFrameTextures } from './frame';

export interface DecodedDxvFrame {
  /** RGBA8, straight alpha, width*height*4 bytes. */
  rgba: Uint8Array;
  width: number;
  height: number;
  format: DxvTextureFormat;
  hasAlpha: boolean;
}

/** Planar output of the YCoCg formats, cropped like FFmpeg's yuv(a)420p frames. */
export interface DxvPlanes {
  width: number;
  height: number;
  /** ceil(width / 2) x ceil(height / 2). */
  chromaWidth: number;
  chromaHeight: number;
  y: Uint8Array;
  /** Cg, offset by 128 (FFmpeg's U plane). */
  cg: Uint8Array;
  /** Co, offset by 128 (FFmpeg's V plane). */
  co: Uint8Array;
  /** YG10 only. */
  alpha: Uint8Array | null;
}

function assertSize(width: number, height: number): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1
    || width > DXV_MAX_DIMENSION || height > DXV_MAX_DIMENSION) {
    throw new Error(`DXV: invalid frame size ${width}x${height}`);
  }
}

/** Copy rows of a wider/taller plane into a tight one, repeating the last source row/column. */
function crop(
  src: Uint8Array,
  srcWidth: number,
  srcRows: number,
  pixelBytes: number,
  width: number,
  height: number,
  target?: Uint8Array,
): Uint8Array {
  const out = target ?? new Uint8Array(width * height * pixelBytes);
  const rowBytes = width * pixelBytes;
  const copyBytes = Math.min(width, srcWidth) * pixelBytes;
  for (let y = 0; y < height; y++) {
    const sy = Math.min(y, srcRows - 1);
    const srcRow = sy * srcWidth * pixelBytes;
    const dstRow = y * rowBytes;
    out.set(src.subarray(srcRow, srcRow + copyBytes), dstRow);
    for (let x = copyBytes; x < rowBytes; x++) out[dstRow + x] = out[dstRow + x - pixelBytes];
  }
  return out;
}

function decodeRgbaTextures(t: DxvFrameTextures, width: number, height: number, target?: Uint8Array): Uint8Array {
  const decode = t.format === 'dxt1' ? decodeDxt1Block : decodeDxt4Block;
  const blockBytes = t.format === 'dxt1' ? 8 : 16;
  if (t.codedWidth === width && t.codedHeight === height) {
    const out = target ?? new Uint8Array(width * height * 4);
    decodeBlockGrid(decode, t.texture, 0, blockBytes, width, height, out, width * 4, 4);
    return out;
  }
  const full = new Uint8Array(t.codedWidth * t.codedHeight * 4);
  decodeBlockGrid(decode, t.texture, 0, blockBytes, t.codedWidth, t.codedHeight, full, t.codedWidth * 4, 4);
  return crop(full, t.codedWidth, t.codedHeight, 4, width, height, target);
}

/** Y/Cg/Co(/A) planes of a YCG6 or YG10 frame, identical to FFmpeg's decoder output. */
export function dxvTexturesToPlanes(t: DxvFrameTextures, width: number, height: number): DxvPlanes {
  if (t.format !== 'ycg6' && t.format !== 'yg10') {
    throw new Error(`DXV: ${t.format} frames have no YCoCg planes`);
  }
  if (!t.chroma) throw new Error('DXV: YCoCg frame without chroma texture');
  const cw = t.codedWidth;
  const ch = t.codedHeight;
  const lumaBlock = t.format === 'ycg6' ? 8 : 16;
  const yFull = new Uint8Array(cw * ch);
  decodeBlockGrid(decodeRgtc1GrayBlock, t.texture, 0, lumaBlock, cw, ch, yFull, cw, 1);
  let alpha: Uint8Array | null = null;
  if (t.format === 'yg10') {
    const aFull = new Uint8Array(cw * ch);
    decodeBlockGrid(decodeRgtc1GrayBlock, t.texture, 8, 16, cw, ch, aFull, cw, 1);
    alpha = crop(aFull, cw, ch, 1, width, height);
  }
  // Chroma covers whole 4x4 blocks only (as in FFmpeg); rows below repeat the last one.
  const chromaRows = Math.floor(t.chromaHeight / 4) * 4;
  const coFull = new Uint8Array(t.chromaWidth * t.chromaHeight);
  const cgFull = new Uint8Array(t.chromaWidth * t.chromaHeight);
  decodeBlockGrid(decodeRgtc1GrayBlock, t.chroma, 0, 16, t.chromaWidth, t.chromaHeight, coFull, t.chromaWidth, 1);
  decodeBlockGrid(decodeRgtc1GrayBlock, t.chroma, 8, 16, t.chromaWidth, t.chromaHeight, cgFull, t.chromaWidth, 1);
  const chromaWidth = Math.ceil(width / 2);
  const chromaHeight = Math.ceil(height / 2);
  return {
    width,
    height,
    chromaWidth,
    chromaHeight,
    y: crop(yFull, cw, ch, 1, width, height),
    cg: crop(cgFull, t.chromaWidth, chromaRows, 1, chromaWidth, chromaHeight),
    co: crop(coFull, t.chromaWidth, chromaRows, 1, chromaWidth, chromaHeight),
    alpha,
  };
}

function clamp8(value: number): number {
  return value < 0 ? 0 : value > 255 ? 255 : value;
}

/** 2x chroma upsampling with center siting: weights 9/3/3/1 of the four nearest samples. */
function upsampleRow(
  plane: Uint8Array,
  pw: number,
  ph: number,
  y: number,
  width: number,
  out: Int32Array,
): void {
  // Output row 2k lies between chroma rows k-1 and k (closer to k), row 2k+1 between k and k+1.
  const nearRow = Math.min(ph - 1, y >> 1);
  const farRow = Math.max(0, Math.min(ph - 1, (y & 1) ? (y >> 1) + 1 : (y >> 1) - 1));
  for (let x = 0; x < width; x++) {
    const nearCol = Math.min(pw - 1, x >> 1);
    const farCol = Math.max(0, Math.min(pw - 1, (x & 1) ? (x >> 1) + 1 : (x >> 1) - 1));
    out[x] = 9 * plane[nearRow * pw + nearCol]
      + 3 * plane[nearRow * pw + farCol]
      + 3 * plane[farRow * pw + nearCol]
      + plane[farRow * pw + farCol];
  }
}

/** RGBA from YCoCg planes: R = Y + Co - Cg, G = Y + Cg, B = Y - Co - Cg (full range). */
export function dxvPlanesToRgba(planes: DxvPlanes, target?: Uint8Array): Uint8Array {
  const { width, height, chromaWidth, chromaHeight } = planes;
  const out = target ?? new Uint8Array(width * height * 4);
  const cgRow = new Int32Array(width);
  const coRow = new Int32Array(width);
  for (let y = 0; y < height; y++) {
    upsampleRow(planes.cg, chromaWidth, chromaHeight, y, width, cgRow);
    upsampleRow(planes.co, chromaWidth, chromaHeight, y, width, coRow);
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const luma = planes.y[i];
      const cg = ((cgRow[x] + 8) >> 4) - 128;
      const co = ((coRow[x] + 8) >> 4) - 128;
      const o = i * 4;
      out[o] = clamp8(luma + co - cg);
      out[o + 1] = clamp8(luma + cg);
      out[o + 2] = clamp8(luma - co - cg);
      out[o + 3] = planes.alpha ? planes.alpha[i] : 255;
    }
  }
  return out;
}

/**
 * Decode one DXV sample of a `width`x`height` movie to RGBA8 (straight alpha).
 * `target`, if given, must hold width*height*4 bytes and is written in place.
 */
export function decodeDxvFrame(
  sample: Uint8Array,
  width: number,
  height: number,
  target?: Uint8Array,
): DecodedDxvFrame {
  assertSize(width, height);
  if (target && target.length !== width * height * 4) {
    throw new Error(`DXV: target has ${target.length} bytes, a ${width}x${height} frame needs ${width * height * 4}`);
  }
  const textures = parseDxvFrame(sample, width, height);
  const rgba = textures.format === 'dxt1' || textures.format === 'dxt5'
    ? decodeRgbaTextures(textures, width, height, target)
    : dxvPlanesToRgba(dxvTexturesToPlanes(textures, width, height), target);
  return { rgba, width, height, format: textures.format, hasAlpha: dxvTextureHasAlpha(textures.format) };
}

/** Decodes DXV samples on the calling thread (use it inside a worker for playback). */
export class DxvDecoder {
  /** Format of the last decoded frame. */
  format: DxvTextureFormat | null = null;

  decode(sample: Uint8Array, width: number, height: number, target?: Uint8Array): DecodedDxvFrame {
    const frame = decodeDxvFrame(sample, width, height, target);
    this.format = frame.format;
    return frame;
  }

  /** Raw BC textures of one sample, for uploading as compressed GPU textures. */
  textures(sample: Uint8Array, width: number, height: number): DxvFrameTextures {
    assertSize(width, height);
    const textures = parseDxvFrame(sample, width, height);
    this.format = textures.format;
    return textures;
  }
}
