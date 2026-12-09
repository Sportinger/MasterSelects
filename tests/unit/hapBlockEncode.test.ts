import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { encodeTextureCpu, type HapTextureEncodeFormat } from '../../src/services/hap/dxtEncodeCpu';

/** Deterministic noise (same generator as hap-web's tests). */
function randomBytes(length: number, seed: number): Uint8Array {
  const out = new Uint8Array(length);
  let s = seed;
  for (let i = 0; i < length; i++) {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    out[i] = s >>> 24;
  }
  return out;
}

describe('HAP block encoder output', () => {
  // The same picture and digests as hap-web's "encoder output" test: equal digests
  // prove the port of hap-web's block encoder is exact. Left half smooth ramps,
  // right half noise, one flat band.
  const W = 96;
  const H = 64;
  const pixels = randomBytes(W * H * 4, 4242);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W / 2; x++) {
      const flat = y >= 48;
      pixels.set(flat ? [90, 160, 30, 200] : [(x * 5) & 255, 255 - ((y * 4) & 255), ((x + y) * 3) & 255, (x * 6 + y) & 255], (y * W + x) * 4);
    }
  }
  const CHANGED = 'The block encoder writes other bytes than before. If that is intended: change '
    + 'src/engine/hap/hapBlockEncode.wgsl the same way, check GPU = CPU in the browser, '
    + 'run tools/hap-probe/hapQuality.ts and tools/dxv-probe (DXV uses this BC1 encoder), then update the digest.';

  it.each([
    ['bc1', '66df0fbc39d6d84d'],
    ['bc3', '74132ed48c84fdb3'],
    ['ycocg-bc3', '15faa801fae90acf'],
    // MasterSelects' own format (DXV DXT5), not in hap-web.
    ['bc3-premultiplied', 'bf9972716ef80614'],
  ] as [HapTextureEncodeFormat, string][])('%s blocks are pinned (the first three as in hap-web)', (format, digest) => {
    const actual = createHash('sha256').update(encodeTextureCpu(format, pixels, W, H)).digest('hex').slice(0, 16);
    expect(actual, CHANGED).toBe(digest);
  });

  it('keeps a flat block exact', () => {
    const flat = new Uint8Array(4 * 4 * 4);
    for (let i = 0; i < 16; i++) flat.set([255, 255, 8, 255], i * 4);
    const block = encodeTextureCpu('bc1', flat, 4, 4);
    // 255 -> r5 31, 255 -> g6 63, 8 -> b5 1 (all exact in RGB565): equal endpoints, indices 0.
    expect(Array.from(block)).toEqual([0xe1, 0xff, 0xe1, 0xff, 0, 0, 0, 0]);
  });
});
