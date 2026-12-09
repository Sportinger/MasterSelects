// DXV conformance probe (node-side, no browser): checks the DXV core in
// src/services/dxv/core against FFmpeg as the reference implementation.
//   A. Every sample file decodes like `ffmpeg -c:v dxv`: RGBA for DXT1/DXT5
//      (and the old DXDI versions), Y/U/V(/A) planes for YCG6/YG10.
//   B. Repacking the BC1 blocks of FFmpeg-written DXT1 frames gives the same
//      packet bytes as FFmpeg's encoder.
//   C. Movies written by our encoder (arguments `--written <file.mov>`) are
//      read by ffprobe as DXV and decode in FFmpeg to our decoder's pixels.
//   D. `--write <dir>` writes movies the way the editor export does (HAP's
//      CPU BC1 encoder, the DXV encoder, the shared QuickTime writer) from a
//      test picture and checks them as in C, plus how close they stay to the
//      picture.
// Demuxing uses mediabunny, the same path as the editor import.
//
// Sample files stay outside the repository; default directory
// ~/.cache/ms-wk/dxv (fate/ and gen/). Make FFmpeg samples with
//   ffmpeg -f lavfi -i testsrc2=size=320x180 -frames:v 4 -c:v dxv x.mov
// and fetch FFmpeg's public FATE samples from fate-suite.ffmpeg.org/dxv/.
//
// Run: npx esbuild tools/dxv-probe/dxvProbe.ts --bundle --platform=node \
//        --format=esm --packages=external --outfile=tools/dxv-probe/.build/dxvProbe.mjs
//      node tools/dxv-probe/.build/dxvProbe.mjs [sample dir] [--written file.mov ...] [--write dir]

import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ALL_FORMATS, BlobSource, EncodedPacketSink, Input } from 'mediabunny';
import {
  decodeDxvFrame,
  dxvTexturesToPlanes,
  encodeDxvDxt1Frame,
  isDxvFourCC,
  parseDxvFrame,
} from '../../src/services/dxv/core';
import { encodeDxvDxt5Frame } from '../../src/services/dxv/core/compressDxt5';
import { DxvDxt1Encoder, DxvDxt5Encoder } from '../../src/services/dxv/core/encoder';
import { DXV_WRITE_FOURCC } from '../../src/services/dxv/core/formats';
import { encodeTextureCpu } from '../../src/services/hap/dxtEncodeCpu';
import { HapMovWriter } from '../../src/services/hap/hapMovMuxer';

let failures = 0;

function check(name: string, condition: boolean, detail = ''): void {
  if (condition) {
    console.log(`  ok   ${name}${detail ? ` (${detail})` : ''}`);
  } else {
    failures += 1;
    console.error(`  FAIL ${name}${detail ? ` (${detail})` : ''}`);
  }
}

function ffmpegRaw(file: string, pixFmt: string, frames: number): Buffer {
  const result = spawnSync('ffmpeg', [
    '-v', 'error', '-i', file, '-frames:v', String(frames), '-f', 'rawvideo', '-pix_fmt', pixFmt, '-',
  ], { maxBuffer: 1 << 30 });
  if (result.status !== 0) throw new Error(`ffmpeg failed on ${file}: ${result.stderr.toString()}`);
  return result.stdout;
}

interface Movie {
  fourCC: string;
  width: number;
  height: number;
  samples: Uint8Array[];
}

async function readMovie(file: string): Promise<Movie> {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(new Blob([readFileSync(file)])) });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('no video track');
    const sink = new EncodedPacketSink(track);
    const samples: Uint8Array[] = [];
    for await (const packet of sink.packets()) samples.push(packet.data.slice());
    return {
      fourCC: String(track.internalCodecId),
      width: track.codedWidth,
      height: track.codedHeight,
      samples,
    };
  } finally {
    input.dispose();
  }
}

function firstDifference(a: Uint8Array, b: Uint8Array): string {
  const n = Math.min(a.length, b.length);
  let count = 0;
  let first = -1;
  for (let i = 0; i < n; i++) {
    if (a[i] !== b[i]) {
      count++;
      if (first < 0) first = i;
    }
  }
  return `${count} bytes differ, first at ${first}, lengths ${a.length}/${b.length}`;
}

function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

async function checkDecode(file: string): Promise<void> {
  const movie = await readMovie(file);
  const name = file.split('/').slice(-2).join('/');
  check(`${name}: mediabunny reports a DXV track`, isDxvFourCC(movie.fourCC), movie.fourCC);
  const { width, height, samples } = movie;
  const first = parseDxvFrame(samples[0], width, height);
  const label = `${name} ${first.format} v${first.versionMajor} ${first.compression} ${width}x${height}`;
  if (width % 16 !== 0) {
    // FFmpeg 8.0.1 decodes such files with a 4-pixel row pitch; fixed upstream in 7587e1224a.
    console.log(`  skip ${label}: width not a multiple of 16, FFmpeg 8.0.1 predates its fix`);
    return;
  }
  if (first.format === 'dxt1' || first.format === 'dxt5') {
    const reference = ffmpegRaw(file, 'rgba', samples.length);
    const frameBytes = width * height * 4;
    samples.forEach((sample, i) => {
      const ours = decodeDxvFrame(sample, width, height).rgba;
      const theirs = reference.subarray(i * frameBytes, (i + 1) * frameBytes);
      check(`${label} frame ${i} RGBA = FFmpeg`, equalBytes(ours, theirs), equalBytes(ours, theirs) ? '' : firstDifference(ours, theirs));
    });
    return;
  }
  const alpha = first.format === 'yg10';
  const reference = ffmpegRaw(file, alpha ? 'yuva420p' : 'yuv420p', samples.length);
  const cw = Math.ceil(width / 2);
  const chh = Math.ceil(height / 2);
  const frameBytes = width * height * (alpha ? 2 : 1) + cw * chh * 2;
  samples.forEach((sample, i) => {
    const planes = dxvTexturesToPlanes(parseDxvFrame(sample, width, height), width, height);
    const ours = new Uint8Array(frameBytes);
    let o = 0;
    for (const plane of [planes.y, planes.cg, planes.co, ...(planes.alpha ? [planes.alpha] : [])]) {
      ours.set(plane, o);
      o += plane.length;
    }
    const theirs = reference.subarray(i * frameBytes, (i + 1) * frameBytes);
    check(`${label} frame ${i} planes = FFmpeg`, equalBytes(ours, theirs), equalBytes(ours, theirs) ? '' : firstDifference(ours, theirs));
    const rgba = decodeDxvFrame(sample, width, height).rgba;
    check(`${label} frame ${i} RGBA conversion runs`, rgba.length === width * height * 4);
  });
}

async function checkRepack(file: string): Promise<void> {
  const movie = await readMovie(file);
  const name = file.split('/').slice(-2).join('/');
  movie.samples.forEach((sample, i) => {
    const textures = parseDxvFrame(sample, movie.width, movie.height);
    if (textures.format === 'dxt5' && textures.versionMajor === 3) {
      // No FFmpeg DXT5 encoder to match byte for byte: our packing must carry the same blocks.
      const repacked = parseDxvFrame(encodeDxvDxt5Frame(textures.texture), movie.width, movie.height).texture;
      check(`${name} frame ${i} DXT5 repack keeps the blocks`, equalBytes(repacked, textures.texture));
      return;
    }
    if (textures.format !== 'dxt1' || textures.compression !== 'dxv' || textures.versionMajor !== 3) return;
    // FFmpeg's encoder covers the frame padded to 16x16; the decoder only needs 4-row alignment.
    const paddedRows = Math.ceil(movie.height / 16) * 16;
    if (paddedRows !== textures.codedHeight) {
      const full = parseDxvFrame(sample, movie.width, paddedRows);
      check(`${name} frame ${i} repack = FFmpeg packet`, equalBytes(encodeDxvDxt1Frame(full.texture), sample));
      return;
    }
    const repacked = encodeDxvDxt1Frame(textures.texture);
    check(`${name} frame ${i} repack = FFmpeg packet`, equalBytes(repacked, sample), equalBytes(repacked, sample) ? '' : firstDifference(repacked, sample));
  });
}

async function checkWritten(file: string): Promise<void> {
  const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,codec_tag_string,width,height,nb_frames', '-of', 'compact', file], { encoding: 'utf8' });
  check(`${file}: ffprobe reads it as DXV`, probe.status === 0 && probe.stdout.includes('codec_name=dxv'), probe.stdout.trim());
  await checkDecode(file);
}

/** A moving test picture: colour bars, a gradient and a square that moves per frame. */
function testPicture(width: number, height: number, frame: number, alpha = false): Uint8Array {
  const rgba = new Uint8Array(width * height * 4);
  const bars = [[255, 255, 255], [255, 255, 0], [0, 255, 255], [0, 255, 0], [255, 0, 255], [255, 0, 0], [0, 0, 255]];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const color = y < height / 2
        ? bars[Math.floor((x * bars.length) / width)]
        : [Math.round((x * 255) / (width - 1)), Math.round((y * 255) / (height - 1)), 128];
      const inSquare = Math.abs(x - (20 + frame * 7)) < 12 && Math.abs(y - height / 2) < 12;
      rgba.set(inSquare ? [0, 0, 0] : color, i);
      // With alpha: a transparent quarter, a vertical alpha ramp, then opaque.
      rgba[i + 3] = !alpha || x >= width / 2 ? 255 : x < width / 4 ? 0 : Math.round((y * 255) / (height - 1));
    }
  }
  return rgba;
}

async function writeExportMovie(dir: string, width: number, height: number, alpha = false, frames = 3, still = false): Promise<string> {
  const encoder = alpha ? new DxvDxt5Encoder(width, height) : new DxvDxt1Encoder(width, height);
  const writer = new HapMovWriter({ videoFourCC: DXV_WRITE_FOURCC, depth: alpha ? 32 : 24, compressorName: 'DXV 3', width, height, fps: 25 });
  for (let f = 0; f < frames; f++) {
    const blocks = encodeTextureCpu(alpha ? 'bc3-premultiplied' : 'bc1', testPicture(width, height, still ? 0 : f, alpha), width, height);
    writer.addVideoSample(encoder.encode(blocks));
  }
  const file = join(dir, `ms-dxv${alpha ? '-alpha' : ''}${still ? '-still' : ''}-${width}x${height}.mov`);
  writeFileSync(file, new Uint8Array(await writer.finalize().arrayBuffer()));
  return file;
}

/** Mean difference to the source picture, compared premultiplied so transparent pixels count as black. */
async function checkWrittenAgainstPicture(file: string, width: number, height: number, alpha = false): Promise<void> {
  const movie = await readMovie(file);
  for (let f = 0; f < movie.samples.length; f++) {
    const decoded = decodeDxvFrame(movie.samples[f], width, height).rgba;
    const source = testPicture(width, height, f, alpha);
    let sum = 0;
    let alphaMax = 0;
    for (let i = 0; i < source.length; i += 4) {
      for (let k = 0; k < 3; k++) sum += Math.abs((decoded[i + k] * decoded[i + 3] - source[i + k] * source[i + 3]) / 255);
      alphaMax = Math.max(alphaMax, Math.abs(decoded[i + 3] - source[i + 3]));
    }
    const mean = sum / (width * height * 3);
    check(`${file} frame ${f}: close to the test picture`, mean < 6, `mean difference ${mean.toFixed(2)}`);
    if (alpha) {
      check(`${file} frame ${f}: alpha within 8 of the source`, alphaMax <= 8, `max alpha difference ${alphaMax}`);
      check(`${file} frame ${f}: transparent quarter stays transparent black`, decoded[(2 * width + 1) * 4 + 3] === 0
        && decoded[(2 * width + 1) * 4] === 0);
      check(`${file} frame ${f}: opaque half stays opaque`, decoded[(2 * width + width - 2) * 4 + 3] === 255);
    }
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const written: string[] = [];
  const dirs: string[] = [];
  let writeDir: string | null = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--written') written.push(args[++i]);
    else if (args[i] === '--write') writeDir = args[++i];
    else if (args[i] === '--alpha-source' || args[i] === '--alpha-still') {
      // A 1920x1080, 5 s DXT5 clip with alpha (moving or still), as editor input for export tests.
      const file = await writeExportMovie(args[i + 1], 1920, 1080, true, 125, args[i] === '--alpha-still');
      console.log(file);
      return;
    }
    else dirs.push(args[i]);
  }
  if (writeDir) {
    mkdirSync(writeDir, { recursive: true });
    // 336x186: height padded to 192; 330x186 needs the width padding FFmpeg 8.0.1 does not read yet.
    for (const alpha of [false, true]) {
      for (const [width, height] of [[320, 180], [336, 186], [330, 186]]) {
        const file = await writeExportMovie(writeDir, width, height, alpha);
        console.log(file);
        await checkWritten(file);
        await checkWrittenAgainstPicture(file, width, height, alpha);
      }
    }
  }
  if (dirs.length === 0 && written.length === 0 && !writeDir) dirs.push(join(homedir(), '.cache', 'ms-wk', 'dxv'));
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) walk(path);
      else if (entry.endsWith('.mov')) files.push(path);
    }
  };
  dirs.forEach(walk);
  for (const file of files.toSorted()) {
    console.log(file);
    await checkDecode(file);
    await checkRepack(file);
  }
  for (const file of written) {
    console.log(file);
    await checkWritten(file);
  }
  console.log(failures ? `${failures} check(s) failed` : 'all checks passed');
  process.exitCode = failures ? 1 : 0;
}

await main();
