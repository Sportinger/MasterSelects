// HAP block-encoder quality: our CPU encoder against FFmpeg's HAP encoder on
// the same pictures. Both movies are decoded by FFmpeg, so only the block
// choice differs. Prints PSNR (dB, RGB) per picture and format, and the mean.
//
// Pictures: the Effect Lab photos in tests/browser/effect-lab/images (or the
// files given as arguments). Needs ffmpeg on PATH.
//
// Run: npx esbuild tools/hap-probe/hapQuality.ts --bundle --platform=node \
//        --format=esm --packages=external --outfile=tools/hap-probe/.build/hapQuality.mjs
//      node tools/hap-probe/.build/hapQuality.mjs [picture ...]

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodeTextureCpu, type HapTextureEncodeFormat } from '../../src/services/hap/dxtEncodeCpu';
import { hapContainerFourCC, type HapEncodeVariant } from '../../src/services/hap/hapCodecIdentity';
import {
  HAP_FORMAT_RGBA_DXT5,
  HAP_FORMAT_RGB_DXT1,
  HAP_FORMAT_YCOCG_DXT5,
  buildHapFrame,
  type HapTextureFormatNibble,
} from '../../src/services/hap/hapFrame';
import { HapMovWriter } from '../../src/services/hap/hapMovMuxer';

const VARIANTS: { variant: HapEncodeVariant; format: HapTextureEncodeFormat; nibble: HapTextureFormatNibble }[] = [
  { variant: 'hap', format: 'bc1', nibble: HAP_FORMAT_RGB_DXT1 },
  { variant: 'hap_alpha', format: 'bc3', nibble: HAP_FORMAT_RGBA_DXT5 },
  { variant: 'hap_q', format: 'ycocg-bc3', nibble: HAP_FORMAT_YCOCG_DXT5 },
];

function ffmpeg(args: string[]): Buffer {
  const result = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { maxBuffer: 1 << 30 });
  if (result.status !== 0) throw new Error(`ffmpeg ${args.join(' ')}: ${result.stderr.toString()}`);
  return result.stdout;
}

function size(file: string): { width: number; height: number } {
  const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file], { encoding: 'utf8' });
  const [width, height] = probe.stdout.trim().split(',').map(Number);
  return { width, height };
}

function psnr(a: Uint8Array, b: Uint8Array): number {
  let sum = 0;
  let count = 0;
  for (let i = 0; i < a.length; i += 4) {
    for (let k = 0; k < 3; k++) {
      const d = a[i + k] - b[i + k];
      sum += d * d;
      count++;
    }
  }
  return sum === 0 ? 99 : 10 * Math.log10((255 * 255) / (sum / count));
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const dir = 'tests/browser/effect-lab/images';
  const pictures = args.length > 0
    ? args
    : readdirSync(dir).filter((f) => /\.(jpg|png)$/.test(f) && f !== 'black.jpg').map((f) => join(dir, f));
  const work = mkdtempSync(join(tmpdir(), 'hap-quality-'));
  const totals = new Map<string, number[]>();
  try {
    for (const picture of pictures) {
      // Even size, so FFmpeg's HAP encoder takes it as is.
      const { width: w0, height: h0 } = size(picture);
      const width = w0 - (w0 % 4);
      const height = h0 - (h0 % 4);
      const crop = `crop=${width}:${height}:0:0,format=rgba`;
      const source = new Uint8Array(ffmpeg(['-i', picture, '-vf', crop, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-']));
      const row: string[] = [];
      for (const { variant, format, nibble } of VARIANTS) {
        const ours = join(work, `ours-${variant}.mov`);
        const writer = new HapMovWriter({ videoFourCC: hapContainerFourCC(variant), width, height, fps: 25 });
        writer.addVideoSample(buildHapFrame({ formatNibble: nibble, texture: encodeTextureCpu(format, source, width, height) }));
        writeFileSync(ours, new Uint8Array(await writer.finalize().arrayBuffer()));
        const theirs = join(work, `ffmpeg-${variant}.mov`);
        ffmpeg(['-i', picture, '-vf', crop, '-frames:v', '1', '-c:v', 'hap', '-format', variant, theirs]);
        const decode = (file: string) => new Uint8Array(ffmpeg(['-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-']));
        const ourPsnr = psnr(source, decode(ours));
        const theirPsnr = psnr(source, decode(theirs));
        row.push(`${variant} ours ${ourPsnr.toFixed(2)} ffmpeg ${theirPsnr.toFixed(2)}`);
        totals.set(`ours ${variant}`, [...(totals.get(`ours ${variant}`) ?? []), ourPsnr]);
        totals.set(`ffmpeg ${variant}`, [...(totals.get(`ffmpeg ${variant}`) ?? []), theirPsnr]);
      }
      console.log(picture, row.join('  '));
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  for (const [key, values] of totals) {
    console.log(`${key}: mean ${(values.reduce((s, v) => s + v, 0) / values.length).toFixed(2)} dB`);
  }
}

await main();
