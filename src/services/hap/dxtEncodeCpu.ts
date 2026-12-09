// CPU BC1/BC3 (DXT1/DXT5) block compression for HAP (and DXV) encoding.
//
// Per 4x4 block: bounding-box endpoints with a 1/16 inset, the box diagonal
// chosen by the sign of the channel covariances, then least-squares refinement
// of the endpoints (kept only while the block error drops). Single-channel
// blocks (alpha, HAP Q luma) get the same refinement.
//
// Ported from hap-web (src/bc-encode.ts, MIT, same authors). Every decision is
// integer arithmetic. The WebGPU kernel in src/engine/hap/hapBlockEncode.wgsl
// mirrors this file step by step and must produce the same bytes: change both
// together (tests/unit/hapBlockEncode.test.ts and the browser check compare them).

/**
 * 'bc3-premultiplied' is BC3 with colour multiplied by alpha first (DXV DXT5);
 * the GPU encoder computes the same integers.
 */
export type HapTextureEncodeFormat = 'bc1' | 'bc3' | 'bc3-premultiplied' | 'ycocg-bc3';

export function blockDimensions(width: number, height: number): {
  blocksX: number;
  blocksY: number;
} {
  return {
    blocksX: Math.max(1, Math.ceil(width / 4)),
    blocksY: Math.max(1, Math.ceil(height / 4)),
  };
}

export function compressedTextureByteLength(
  format: HapTextureEncodeFormat,
  width: number,
  height: number,
): number {
  const { blocksX, blocksY } = blockDimensions(width, height);
  const bytesPerBlock = format === 'bc1' ? 8 : 16;
  return blocksX * blocksY * bytesPerBlock;
}

export type RgbaPixels = Uint8Array | Uint8ClampedArray;

/** Least-squares passes over the color endpoints and over the single-channel endpoints. */
const COLOR_REFINE_STEPS = 2;
const CHANNEL_REFINE_STEPS = 2;

function clampByte(value: number): number {
  return value < 0 ? 0 : value > 255 ? 255 : value;
}

/** floor(c * levels / 255 + 0.5) per channel, in integers. */
function pack565(r: number, g: number, b: number): number {
  const r5 = Math.min(31, Math.floor((62 * r + 255) / 510));
  const g6 = Math.min(63, Math.floor((126 * g + 255) / 510));
  const b5 = Math.min(31, Math.floor((62 * b + 255) / 510));
  return (r5 << 11) | (g6 << 5) | b5;
}

// Working state of the block being encoded.
const block = new Uint8Array(64);
// Four palette colors times 3, so the 1/3 and 2/3 mixes stay integers.
const palette3 = new Int32Array(12);
const colorIndices = new Uint8Array(16);
const colorTrial = new Uint8Array(16);
const channelIndices = new Uint8Array(16);
const channelTrial = new Uint8Array(16);

// Weight of endpoint 0 per palette index: in thirds for colors, in sevenths for single channels.
const COLOR_WEIGHT = [3, 0, 2, 1];
const CHANNEL_WEIGHT = [7, 0, 6, 5, 4, 3, 2, 1];

/** Gather one 4x4 block; reads past the edge repeat the border pixel. */
function gatherBlock(rgba: RgbaPixels, width: number, height: number, blockX: number, blockY: number): void {
  for (let py = 0; py < 4; py++) {
    const sy = Math.min(height - 1, blockY * 4 + py);
    for (let px = 0; px < 4; px++) {
      const sx = Math.min(width - 1, blockX * 4 + px);
      const src = (sy * width + sx) * 4;
      const dst = (py * 4 + px) * 4;
      block[dst] = rgba[src];
      block[dst + 1] = rgba[src + 1];
      block[dst + 2] = rgba[src + 2];
      block[dst + 3] = rgba[src + 3];
    }
  }
}

/** Colour times alpha, rounded: floor((c * a + 127) / 255), the integers the GPU encoder uses too. */
function premultiplyBlock(): void {
  for (let i = 0; i < 64; i += 4) {
    const a = block[i + 3];
    block[i] = Math.floor((block[i] * a + 127) / 255);
    block[i + 1] = Math.floor((block[i + 1] * a + 127) / 255);
    block[i + 2] = Math.floor((block[i + 2] * a + 127) / 255);
  }
}

/** Nearest palette entry per pixel for endpoints c0 > c1 (four-color mode). Returns the block error. */
function assignColors(c0: number, c1: number, indices: Uint8Array): number {
  for (let ch = 0; ch < 3; ch++) {
    const shift = ch === 0 ? 11 : ch === 1 ? 5 : 0;
    const bits = ch === 1 ? 6 : 5;
    const q0 = (c0 >>> shift) & ((1 << bits) - 1);
    const q1 = (c1 >>> shift) & ((1 << bits) - 1);
    const p0 = (q0 << (8 - bits)) | (q0 >>> (2 * bits - 8));
    const p1 = (q1 << (8 - bits)) | (q1 >>> (2 * bits - 8));
    palette3[ch] = 3 * p0;
    palette3[3 + ch] = 3 * p1;
    palette3[6 + ch] = 2 * p0 + p1;
    palette3[9 + ch] = p0 + 2 * p1;
  }
  let error = 0;
  for (let i = 0; i < 16; i++) {
    const r = 3 * block[i * 4];
    const g = 3 * block[i * 4 + 1];
    const b = 3 * block[i * 4 + 2];
    let best = 0;
    let bestDist = Infinity;
    for (let p = 0; p < 4; p++) {
      const dr = r - palette3[p * 3];
      const dg = g - palette3[p * 3 + 1];
      const db = b - palette3[p * 3 + 2];
      const dist = dr * dr + dg * dg + db * db;
      if (dist < bestDist) {
        bestDist = dist;
        best = p;
      }
    }
    indices[i] = best;
    error += bestDist;
  }
  return error;
}

/** Quantize a least-squares endpoint (3 * num / den, in 0..255) to `max` levels, rounding half up. */
function quantizeRefined(num: number, den: number, max: number): number {
  if (num <= 0) return 0;
  return Math.min(max, Math.floor((6 * max * num + 255 * den) / (510 * den)));
}

/** One BC1 color block (8 bytes), always in four-color mode. */
function writeColorBlock(out: Uint8Array, offset: number): void {
  let minR = 255; let minG = 255; let minB = 255;
  let maxR = 0; let maxG = 0; let maxB = 0;
  for (let i = 0; i < 64; i += 4) {
    const r = block[i]; const g = block[i + 1]; const b = block[i + 2];
    if (r < minR) minR = r; if (r > maxR) maxR = r;
    if (g < minG) minG = g; if (g > maxG) maxG = g;
    if (b < minB) minB = b; if (b > maxB) maxB = b;
  }

  // Which diagonal of the box do the colors follow? Red and blue each run with
  // or against green, by the sign of their covariance around the box center.
  const midR = minR + maxR; const midG = minG + maxG; const midB = minB + maxB;
  let covRG = 0;
  let covBG = 0;
  for (let i = 0; i < 64; i += 4) {
    const g = 2 * block[i + 1] - midG;
    covRG += (2 * block[i] - midR) * g;
    covBG += (2 * block[i + 2] - midB) * g;
  }

  const insetR = (maxR - minR) >>> 4;
  const insetG = (maxG - minG) >>> 4;
  const insetB = (maxB - minB) >>> 4;
  let hiR = maxR - insetR; let loR = minR + insetR;
  const hiG = maxG - insetG; const loG = minG + insetG;
  let hiB = maxB - insetB; let loB = minB + insetB;
  if (covRG < 0) { const swap = hiR; hiR = loR; loR = swap; }
  if (covBG < 0) { const swap = hiB; hiB = loB; loB = swap; }

  let c0 = pack565(hiR, hiG, hiB);
  let c1 = pack565(loR, loG, loB);
  if (c0 < c1) { const swap = c0; c0 = c1; c1 = swap; }

  if (c0 === c1) {
    colorIndices.fill(0);
  } else {
    let error = assignColors(c0, c1, colorIndices);
    for (let step = 0; step < COLOR_REFINE_STEPS; step++) {
      // Least squares for both endpoints given the current indices.
      let a = 0; let b = 0; let c = 0;
      let atR = 0; let atG = 0; let atB = 0;
      let btR = 0; let btG = 0; let btB = 0;
      for (let i = 0; i < 16; i++) {
        const w = COLOR_WEIGHT[colorIndices[i]];
        const v = 3 - w;
        a += w * w; b += w * v; c += v * v;
        atR += w * block[i * 4]; atG += w * block[i * 4 + 1]; atB += w * block[i * 4 + 2];
        btR += v * block[i * 4]; btG += v * block[i * 4 + 1]; btB += v * block[i * 4 + 2];
      }
      const den = a * c - b * b;
      if (den === 0) break;
      let n0 = (quantizeRefined(atR * c - btR * b, den, 31) << 11)
        | (quantizeRefined(atG * c - btG * b, den, 63) << 5)
        | quantizeRefined(atB * c - btB * b, den, 31);
      let n1 = (quantizeRefined(btR * a - atR * b, den, 31) << 11)
        | (quantizeRefined(btG * a - atG * b, den, 63) << 5)
        | quantizeRefined(btB * a - atB * b, den, 31);
      if (n0 === n1) break;
      if (n0 < n1) { const swap = n0; n0 = n1; n1 = swap; }
      const trialError = assignColors(n0, n1, colorTrial);
      if (trialError >= error) break;
      error = trialError;
      c0 = n0;
      c1 = n1;
      colorIndices.set(colorTrial);
    }
  }

  out[offset] = c0 & 0xff;
  out[offset + 1] = c0 >>> 8;
  out[offset + 2] = c1 & 0xff;
  out[offset + 3] = c1 >>> 8;
  for (let row = 0; row < 4; row++) {
    out[offset + 4 + row] = colorIndices[row * 4]
      | (colorIndices[row * 4 + 1] << 2)
      | (colorIndices[row * 4 + 2] << 4)
      | (colorIndices[row * 4 + 3] << 6);
  }
}

/** Nearest of the eight ramp values per pixel for endpoints a0 > a1. Returns the block error. */
function assignChannel(channel: number, a0: number, a1: number, indices: Uint8Array): number {
  let error = 0;
  for (let i = 0; i < 16; i++) {
    // In sevenths: ramp value p is ((8 - p) * a0 + (p - 1) * a1) / 7.
    const value7 = 7 * block[i * 4 + channel];
    let best = 0;
    let bestDist = Math.abs(value7 - 7 * a0);
    const d1 = Math.abs(value7 - 7 * a1);
    if (d1 < bestDist) { bestDist = d1; best = 1; }
    for (let p = 2; p < 8; p++) {
      const d = Math.abs(value7 - ((8 - p) * a0 + (p - 1) * a1));
      if (d < bestDist) { bestDist = d; best = p; }
    }
    indices[i] = best;
    error += bestDist * bestDist;
  }
  return error;
}

/** One BC4-style single-channel block (8 bytes), eight-value ramp. */
function writeChannelBlock(channel: number, out: Uint8Array, offset: number): void {
  let a1 = 255;
  let a0 = 0;
  for (let i = channel; i < 64; i += 4) {
    if (block[i] < a1) a1 = block[i];
    if (block[i] > a0) a0 = block[i];
  }

  if (a0 === a1) {
    channelIndices.fill(0);
  } else {
    let error = assignChannel(channel, a0, a1, channelIndices);
    for (let step = 0; step < CHANNEL_REFINE_STEPS; step++) {
      let a = 0; let b = 0; let c = 0; let at = 0; let bt = 0;
      for (let i = 0; i < 16; i++) {
        const w = CHANNEL_WEIGHT[channelIndices[i]];
        const v = 7 - w;
        const value = block[i * 4 + channel];
        a += w * w; b += w * v; c += v * v;
        at += w * value; bt += v * value;
      }
      const den = a * c - b * b;
      if (den === 0) break;
      // Endpoint = 7 * num / den, rounded half up and clamped to a byte.
      const num0 = at * c - bt * b;
      const num1 = bt * a - at * b;
      let n0 = num0 <= 0 ? 0 : Math.min(255, Math.floor((14 * num0 + den) / (2 * den)));
      let n1 = num1 <= 0 ? 0 : Math.min(255, Math.floor((14 * num1 + den) / (2 * den)));
      if (n0 === n1) break;
      if (n0 < n1) { const swap = n0; n0 = n1; n1 = swap; }
      const trialError = assignChannel(channel, n0, n1, channelTrial);
      if (trialError >= error) break;
      error = trialError;
      a0 = n0;
      a1 = n1;
      channelIndices.set(channelTrial);
    }
  }

  out[offset] = a0;
  out[offset + 1] = a1;
  let bitBuffer = 0;
  let bitCount = 0;
  let write = offset + 2;
  for (let i = 0; i < 16; i++) {
    bitBuffer |= channelIndices[i] << bitCount;
    bitCount += 3;
    while (bitCount >= 8) {
      out[write++] = bitBuffer & 0xff;
      bitBuffer >>>= 8;
      bitCount -= 8;
    }
  }
}

/**
 * Turn the gathered block into scaled YCoCg in place (the HAP Q layout):
 * R = Co * scale + 128, G = Cg * scale + 128, B = (scale - 1) * 8, A = Y,
 * each rounded half up. BC3 then keeps Y in its precise alpha ramp.
 */
function blockToScaledYCoCg(): void {
  let maxCo2 = 0; // twice |Co|
  let maxCg4 = 0; // four times |Cg|
  for (let i = 0; i < 64; i += 4) {
    const r = block[i]; const g = block[i + 1]; const b = block[i + 2];
    const co2 = Math.abs(r - b);
    const cg4 = Math.abs(2 * g - r - b);
    if (co2 > maxCo2) maxCo2 = co2;
    if (cg4 > maxCg4) maxCg4 = cg4;
  }
  const scale = maxCo2 < 64 && maxCg4 < 128 ? 4 : maxCo2 < 128 && maxCg4 < 256 ? 2 : 1;
  for (let i = 0; i < 64; i += 4) {
    const r = block[i]; const g = block[i + 1]; const b = block[i + 2];
    block[i] = clampByte(((r - b) * scale + 257) >> 1);
    block[i + 1] = clampByte(((2 * g - r - b) * scale + 514) >> 2);
    block[i + 2] = (scale - 1) * 8;
    block[i + 3] = (r + 2 * g + b + 2) >> 2;
  }
}

/**
 * Compress an RGBA8 image into the requested BC layout.
 * Returns tightly packed blocks in row-major block order.
 */
export function encodeTextureCpu(
  format: HapTextureEncodeFormat,
  rgba: RgbaPixels,
  width: number,
  height: number,
): Uint8Array {
  if (width <= 0 || height <= 0) throw new Error('HAP encode requires positive dimensions');
  if (rgba.length < width * height * 4) {
    throw new Error(`HAP encode input too small: ${rgba.length} < ${width * height * 4}`);
  }

  const { blocksX, blocksY } = blockDimensions(width, height);
  const bytesPerBlock = format === 'bc1' ? 8 : 16;
  const out = new Uint8Array(blocksX * blocksY * bytesPerBlock);

  for (let by = 0; by < blocksY; by++) {
    for (let bx = 0; bx < blocksX; bx++) {
      gatherBlock(rgba, width, height, bx, by);
      const offset = (by * blocksX + bx) * bytesPerBlock;
      if (format === 'bc1') {
        writeColorBlock(out, offset);
      } else if (format === 'bc3' || format === 'bc3-premultiplied') {
        if (format === 'bc3-premultiplied') premultiplyBlock();
        writeChannelBlock(3, out, offset);
        writeColorBlock(out, offset + 8);
      } else {
        blockToScaledYCoCg();
        writeChannelBlock(3, out, offset);
        writeColorBlock(out, offset + 8);
      }
    }
  }
  return out;
}
