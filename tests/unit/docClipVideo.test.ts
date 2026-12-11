// Docs clip encoding: the value a control clip burns in keeps its sign. ffmpeg draws the label on a white
// frame; the label's dark box is wider while the value is negative (the "-" is drawn) and as wide at -0.5
// as "0.50" plus a minus sign, never "0.50" alone (trunc and mod of a negative value used to drop the sign).
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { encodeRecording, sweepLabel } from '../../scripts/docClipVideo.mjs';

const available = (tool: string, args: string[]) => spawnSync(tool, args, { encoding: 'utf8' }).status === 0;
const tools = available('ffmpeg', ['-version']) && available('fc-match', ['--version']);

/** Width in px of the label box at clip time `t`: columns in the bottom band that have a dark pixel. */
function boxWidth(filter: string, t: number) {
  const width = 480, height = 120;
  const result = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `color=white:size=${width}x${height}:rate=10:duration=3`,
    '-vf', `${filter},format=gray`, '-ss', String(t), '-frames:v', '1', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 24 });
  expect(result.status, String(result.stderr)).toBe(0);
  const pixels = result.stdout as Buffer;
  let columns = 0;
  for (let x = 0; x < width; x += 1) {
    for (let y = height / 2; y < height; y += 1) if (pixels[y * width + x] < 200) { columns += 1; break; }
  }
  return columns;
}

describe('docs clip sweep label', () => {
  it.skipIf(!tools)('shows the minus sign of a negative swept value', () => {
    // -1 → 1 → -1 over 3 s: -0.5 at 0.5 s, +0.5 at 1 s.
    const filter = sweepLabel({ sweep: { param: 'gain', label: 'Gain', from: -1, to: 1, decimals: 2 } }, { width: 480, duration: 3 });
    const negative = boxWidth(filter, 0.5), positive = boxWidth(filter, 1);
    expect(positive).toBeGreaterThan(40);
    expect(negative).toBeGreaterThan(positive + 3);
    // Whole numbers keep their sign as before.
    const whole = sweepLabel({ sweep: { param: 'angle', label: 'Angle', from: -90, to: 90 } }, { width: 480, duration: 3 });
    expect(boxWidth(whole, 0.5)).toBeGreaterThan(boxWidth(whole, 1));
  });

  it.skipIf(!tools)('draws a label with a % unit (one escape too few used to drop the whole label)', () => {
    const filter = sweepLabel({ sweep: { param: 'opacity', label: 'Opacity', from: 0, to: 100, unit: ' %' } }, { width: 480, duration: 3 });
    expect(boxWidth(filter, 1)).toBeGreaterThan(40);
  });

  it.skipIf(!tools)('follows keys [[t, value], …] that a setup animated, held after the last', () => {
    // 0 → 100 over the first second: "Opacity 0 %" is narrower than "Opacity 100 %", which stays.
    const filter = sweepLabel({ sweep: { label: 'Opacity', keys: [[0, 0], [1, 100]], unit: ' %' } }, { width: 480, duration: 3 });
    const start = boxWidth(filter, 0), end = boxWidth(filter, 2.5);
    expect(start).toBeGreaterThan(40);
    expect(end).toBeGreaterThan(start + 10);
    expect(boxWidth(filter, 1.5)).toBe(end);
  });
});

// Chrome's screencast sends some frames at another size (CSS instead of device pixels). The crop is taken in the
// first frame's pixels; a recording that mixes sizes must keep the same part of the page, not jump to a zoomed one.
describe('docs clip recording with mixed frame sizes', () => {
  it.skipIf(!tools)('scales every frame to the largest size before cropping', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'doc-clip-mixed-'));
    // The page: left half red, right half blue, recorded at 320x180 and (every other frame) at 480x270.
    const frame = (name: string, width: number, height: number) => {
      const file = path.join(dir, name);
      const result = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `color=red:size=${width / 2}x${height}`, '-f', 'lavfi',
        '-i', `color=blue:size=${width / 2}x${height}`, '-filter_complex', 'hstack', '-frames:v', '1', '-q:v', '2', file]);
      expect(result.status, String(result.stderr)).toBe(0);
      return file;
    };
    const frames = Array.from({ length: 12 }, (_, index) => ({ file: frame(`${index}.jpg`, index % 2 ? 480 : 320, index % 2 ? 270 : 180), time: index * 0.1 }));
    const output = path.join(dir, 'clip.mp4');
    // The right half of the 320x180 page: all blue in every output frame.
    encodeRecording({ name: 'mixed', width: 160, fps: 10 }, { frames, end: 1.2, crop: { x: 160, y: 0, width: 160, height: 180 }, output, poster: path.join(dir, 'poster.webp'), workDir: dir });
    const result = spawnSync('ffmpeg', ['-v', 'error', '-i', output, '-vf', 'scale=4:4,format=rgb24', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 24 });
    expect(result.status, String(result.stderr)).toBe(0);
    const pixels = result.stdout as Buffer;
    expect(pixels.length).toBe(48 * 12);
    for (let index = 0; index < pixels.length; index += 3) expect(pixels[index + 2] - pixels[index]).toBeGreaterThan(100);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
