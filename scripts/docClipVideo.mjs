// Shared by the docs clip script (doc-clip.mjs): ffmpeg encoding for docs clips, next to
// docShotWebp.mjs for still pictures. Every clip is a muted H.264 MP4 (yuv420p, BT.709 limited
// range, faststart) that fits its byte budget, plus a WebP poster of one of its frames.
//   encodeEffectClip  editor exports (effect, optionally the original) → layout → seamless loop,
//                     with the swept value burned in for a control clip (`sweep`)
//   encodePresetGrid  one export per preset → a labelled grid (2 × 2 for four) → seamless loop
//   encodeRecording   screencast frames with timestamps → constant frame rate, cropped
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function run(tool, args) {
  const result = spawnSync(tool, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.error) throw new Error(`${tool} could not start: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`${tool} failed:\n${result.stderr.trim().split('\n').slice(-8).join('\n')}`);
  return result.stdout;
}
const ffmpeg = args => run('ffmpeg', ['-hide_banner', '-v', 'error', '-y', ...args]);

/** Size, frame rate and duration of a video file's first video stream. */
export function probeVideo(file) {
  const info = JSON.parse(run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_packets',
    '-show_entries', 'stream=width,height,r_frame_rate,nb_read_packets:format=duration', '-of', 'json', file]));
  const stream = info.streams[0], [num, den] = stream.r_frame_rate.split('/').map(Number);
  return { width: stream.width, height: stream.height, fps: num / den, frames: Number(stream.nb_read_packets), duration: Number(info.format.duration) };
}

const even = value => Math.max(2, Math.round(value / 2) * 2);

/** A bold sans font file for burned-in labels (fontconfig picks the system's). */
function fontFile() {
  const file = run('fc-match', ['-f', '%{file}', 'sans-serif:bold']).trim();
  if (!file || !fs.existsSync(file)) throw new Error('No sans-serif font found for clip labels (fc-match sans-serif:bold).');
  return file;
}
// drawtext text: a quoted filter option, so ' : , \ and % are escaped (% opens an expansion).
// A literal % needs one escape more: drawtext's own option parser takes one backslash, its text expansion the
// next (with one, "Stray %" drops the whole label).
const drawtextText = text => String(text).replace(/[\\':,]/g, match => `\\${match}`).replace(/%/g, '\\\\%');

/**
 * The swept value of a control clip at clip time `t` (seconds of the export), as an ffmpeg
 * expression and as a number: `from` → `to` → `from` on a cosine (slow at both ends), one cycle
 * over `duration`, so the loop starts and ends on `from`.
 */
export function sweepValue({ from, to, keys }, duration) {
  // Keys [[t, value], …] (seconds of the export): the value as the keyframes interpolate it, linearly, held
  // before the first and after the last (a loop or a clip whose keys the setup made).
  if (keys?.length) {
    const sorted = keys.toSorted((a, b) => a[0] - b[0]);
    const at = t => {
      if (t <= sorted[0][0]) return sorted[0][1];
      const next = sorted.findIndex(key => key[0] >= t);
      if (next < 0) return sorted.at(-1)[1];
      const [t0, v0] = sorted[next - 1], [t1, v1] = sorted[next];
      return v0 + (v1 - v0) * (t - t0) / (t1 - t0 || 1);
    };
    let expression = String(sorted.at(-1)[1]);
    for (let index = sorted.length - 1; index > 0; index -= 1) {
      const [t0, v0] = sorted[index - 1], [t1, v1] = sorted[index];
      expression = `if(lt(t\\,${t1})\\,${v0}+(${v1 - v0})*(t-${t0})/${t1 - t0 || 1}\\,${expression})`;
    }
    return { at, expression: `if(lt(t\\,${sorted[0][0]})\\,${sorted[0][1]}\\,${expression})` };
  }
  const at = t => from + (to - from) * (0.5 - 0.5 * Math.cos(2 * Math.PI * t / duration));
  return { at, expression: `(${from}+(${to - from})*(0.5-0.5*cos(2*PI*t/${duration})))` };
}

/** drawtext filters that burn the swept value in, small, at the bottom left ("Band Size 22 px", "Gain -0.73"). */
export function sweepLabel(clip, { width, duration }) {
  const sweep = clip.sweep;
  const size = Math.round(width * (sweep.fontSize ?? 0.034)), margin = Math.round(size * 0.7);
  const style = `fontfile='${fontFile()}':fontsize=${size}:fontcolor=white:x=${margin}:y=h-th-${margin}:box=1:boxcolor=black@0.55:boxborderw=${Math.round(size * 0.35)}`;
  const unit = drawtextText(sweep.unit ?? ''), name = drawtextText(sweep.label);
  // Steps hold each value for an equal share of the clip; a sweep shows the value it has now.
  if (sweep.steps) {
    const share = duration / sweep.steps.length;
    return sweep.steps.map((value, index) => `drawtext=${style}:text='${name} ${drawtextText(value)}${unit}'`
      + `:enable='between(t\\,${(index * share).toFixed(4)}\\,${((index + 1) * share).toFixed(4)})'`).join(',');
  }
  const decimals = sweep.decimals ?? 0, value = sweepValue(sweep, duration).expression;
  if (!decimals) return `drawtext=${style}:text='${name} %{eif\\:round(${value})\\:d}${unit}'`;
  // Whole and fractional part of the rounded magnitude; the sign is drawn on its own while the value is
  // below zero ("-", the label font lacks U+2212), since trunc and mod of a negative value lose it.
  const scale = 10 ** decimals, scaled = `round(abs(${value})*${scale})`, negative = `lt(round(${value}*${scale})\\,0)`;
  const number = `%{eif\\:trunc(${scaled}/${scale})\\:d}.%{eif\\:mod(${scaled}\\,${scale})\\:d\\:${decimals}}`;
  return [`drawtext=${style}:text='${name} ${number}${unit}':enable='not(${negative})'`,
    `drawtext=${style}:text='${name} -${number}${unit}':enable='${negative}'`].join(',');
}
// Browser exports are full-range BT.709; docs clips are limited range, tagged BT.709.
const toLimited = 'scale=in_range=full:out_range=limited:in_color_matrix=bt709:out_color_matrix=bt709,format=yuv420p';

/**
 * The layout filter for an effect clip: input 0 is the effect export, input 1 the original.
 *   single  the crop of the effect
 *   pair    original | effect, the same crop side by side with `gap` px between them
 *   compare the pair of a docs compare slider: original | effect at exactly the same size, no gap
 *   split   one picture: the original up to `split` of the width, the effect after a thin line
 *   detail  the crop of the effect (whole frame) | a `zoom`× pixel-for-pixel detail at `detail` [x, y]
 * Returns { graph (ending in [c]), width, height }.
 */
function layoutGraph(clip, frame) {
  const [x, y, w, h] = clip.crop ?? [0, 0, frame.width, frame.height];
  const layout = clip.layout ?? 'single', gap = layout === 'compare' ? 0 : clip.gap ?? 6;
  const halves = layout === 'pair' || layout === 'compare' || layout === 'detail';
  const outWidth = clip.width ?? 960;
  const cellWidth = even(halves ? (outWidth - gap) / 2 : outWidth), cellHeight = even(cellWidth * h / w);
  const fit = (input, flags = 'lanczos') => `[${input}:v]${toLimited},crop=${w}:${h}:${x}:${y},scale=${cellWidth}:${cellHeight}:flags=${flags}`;
  const width = halves ? cellWidth * 2 + gap : cellWidth;
  if (layout === 'single') return { graph: `${fit(0)}[c]`, width, height: cellHeight };
  if (layout === 'compare') return { width, height: cellHeight, graph: `${fit(1)}[l];${fit(0)}[r];[l][r]hstack[c]` };
  if (layout === 'pair') return { width, height: cellHeight,
    graph: `${fit(1)},pad=${cellWidth + gap}:${cellHeight}:0:0:color=0x111111[l];${fit(0)}[r];[l][r]hstack[c]` };
  if (layout === 'split') {
    const cut = even(cellWidth * (clip.split ?? 0.5));
    return { width, height: cellHeight, graph: `${fit(1)}[o];${fit(0)},crop=${cellWidth - cut}:${cellHeight}:${cut}:0[e];`
      + `[o][e]overlay=x=${cut}:y=0,drawbox=x=${cut - 1}:y=0:w=2:h=${cellHeight}:color=white@0.75:t=fill[c]` };
  }
  if (layout === 'detail') {
    const zoom = clip.zoom ?? 3, [dx, dy] = clip.detail ?? [frame.width / 2, frame.height / 2];
    const dw = Math.round(cellWidth / zoom), dh = Math.round(cellHeight / zoom);
    return { width, height: cellHeight, graph: `[0:v]${toLimited},split[a][b];`
      + `[a]crop=${w}:${h}:${x}:${y},scale=${cellWidth}:${cellHeight}:flags=area,pad=${cellWidth + gap}:${cellHeight}:0:0:color=0x111111[l];`
      + `[b]crop=${dw}:${dh}:${Math.round(dx)}:${Math.round(dy)},scale=${cellWidth}:${cellHeight}:flags=neighbor[r];[l][r]hstack[c]` };
  }
  throw new Error(`${clip.name}: unknown layout "${layout}" (single, pair, compare, split or detail)`);
}

/**
 * A loop that has no seam: the last `crossfade` seconds fade into the first ones, so the clip
 * ends on the frame it starts with (it gets that much shorter). 0 keeps a plain cut.
 */
function loopGraph(input, { duration, fps, crossfade }) {
  // Square pixels: the page's width/height are the clip's own pixel size.
  if (!crossfade) return `[${input}]setsar=1,fps=${fps}[v]`;
  if (duration < crossfade * 3) throw new Error(`A ${crossfade} s crossfade needs at least ${crossfade * 3} s of video, not ${duration.toFixed(2)} s.`);
  return `[${input}]setsar=1,fps=${fps},split[a][b];[a]trim=start=${crossfade},setpts=PTS-STARTPTS[m];[b]trim=end=${crossfade},setpts=PTS-STARTPTS[h];`
    + `[m][h]xfade=transition=fade:duration=${crossfade}:offset=${(duration - 2 * crossfade).toFixed(4)}[v]`;
}

/** Encodes `[v]` of `graph` from `inputs` to `output`, raising the CRF until it fits `maxBytes`. */
function encodeWithinBudget({ inputArgs, graph, output, maxBytes, crf = 20 }) {
  for (let quality = crf; ; quality += 2) {
    ffmpeg([...inputArgs, '-filter_complex', graph, '-map', '[v]', '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', String(quality),
      '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709',
      '-color_trc', 'bt709', '-movflags', '+faststart', output]);
    const size = fs.statSync(output).size;
    if (size <= maxBytes) return { size, crf: quality };
    if (quality >= 38) throw new Error(`${path.basename(output)}: ${size} bytes at CRF ${quality}; shorten, crop or shrink the clip.`);
  }
}

/** The poster: frame at `time` seconds of the finished clip, as WebP (RGB first, so colours match the video). */
export function writePoster(video, poster, time = 0) {
  ffmpeg(['-ss', String(time), '-i', video, '-frames:v', '1', '-vf', 'scale=in_range=limited:in_color_matrix=bt709,format=rgb24',
    '-c:v', 'libwebp', '-quality', '82', poster]);
  return fs.statSync(poster).size;
}

/** Budget of a control clip (a `sweep`): it plays beside its paragraph, one of several on a page. */
export const CONTROL_CLIP = { bytes: 700_000, seconds: 8 };

/** Layouts that show the original beside the effect, so they need an export without the effect. */
export const ORIGINAL_LAYOUTS = ['pair', 'compare', 'split'];

/** Effect clip from editor exports: `effect` (and `original` for pair, compare and split) → MP4 + poster. */
export function encodeEffectClip(clip, { effect, original, output, poster }) {
  const frame = probeVideo(effect);
  if (ORIGINAL_LAYOUTS.includes(clip.layout) && !original) throw new Error(`${clip.name}: layout ${clip.layout} needs the original export`);
  const layout = layoutGraph(clip, frame);
  const fps = clip.fps ?? Math.round(frame.fps * 1000) / 1000, duration = frame.frames / frame.fps;
  // The label is drawn on the export's own time, before the loop: it stays with its frames.
  const labelled = clip.sweep ? `${layout.graph.replace(/\[c\]$/, '[u]')};[u]${sweepLabel(clip, { width: layout.width, duration })}[c]` : layout.graph;
  const graph = `${labelled};${loopGraph('c', { duration, fps, crossfade: clip.loop ?? 0.5 })}`;
  const inputArgs = ['-i', effect, ...(original ? ['-i', original] : [])];
  // A control clip stands beside its paragraph: short and light (Style guide, Budgets).
  if (clip.sweep && duration - (clip.loop ?? 0.5) > CONTROL_CLIP.seconds + 0.05) {
    throw new Error(`${clip.name}: a control clip runs at most ${CONTROL_CLIP.seconds} s; shorten its range.`);
  }
  const maxBytes = clip.maxBytes ?? (clip.sweep ? CONTROL_CLIP.bytes : 1_500_000);
  const encoded = encodeWithinBudget({ inputArgs, graph, output, maxBytes, crf: clip.crf });
  return { ...encoded, ...probeVideo(output), posterBytes: writePoster(output, poster, clip.poster ?? 0) };
}

/** The labelled grid of `exports` ({ file, label }) as a filter graph ending in [c]. */
function gridGraph(clip, exports) {
  const frame = probeVideo(exports[0].file);
  const [x, y, w, h] = clip.crop ?? [0, 0, frame.width, frame.height];
  const columns = clip.columns ?? (exports.length === 4 ? 2 : Math.min(exports.length, 3)), rows = Math.ceil(exports.length / columns);
  const gap = clip.gap ?? 6, cellWidth = even(clip.cellWidth ?? ((clip.width ?? 960) - gap * (columns - 1)) / columns), cellHeight = even(cellWidth * h / w);
  // The names sit on one line height (not their own glyphs' box), so a name with a descender stays level.
  const band = even(cellWidth * 0.11), size = Math.round(band * 0.5), font = fontFile();
  const cells = exports.map(({ label }, index) => `[${index}:v]${toLimited},crop=${w}:${h}:${x}:${y},scale=${cellWidth}:${cellHeight}:flags=lanczos,`
    + `pad=${cellWidth}:${cellHeight + band}:0:0:color=0x111111,drawtext=fontfile='${font}':text='${drawtextText(label)}':fontsize=${size}:fontcolor=0xf2f2f2`
    + `:x=(w-tw)/2:y=${cellHeight + Math.round((band - size * 0.74) / 2)}[p${index}]`);
  // Empty cells of a last, shorter row stay dark.
  const blanks = Array.from({ length: rows * columns - exports.length }, (_, index) => `color=c=0x111111:s=${cellWidth}x${cellHeight + band}:r=${frame.fps}:d=${frame.duration}[b${index}]`);
  const inputs = [...exports.map((_, index) => `[p${index}]`), ...blanks.map((_, index) => `[b${index}]`)];
  const placement = inputs.map((_, index) => `${(index % columns) * (cellWidth + gap)}_${Math.floor(index / columns) * (cellHeight + band + gap)}`).join('|');
  const width = columns * cellWidth + (columns - 1) * gap, height = rows * (cellHeight + band) + (rows - 1) * gap;
  const grid = `${[...cells, ...blanks].join(';')};${inputs.join('')}xstack=inputs=${inputs.length}:layout=${placement}:fill=0x111111,crop=${width}:${height}:0:0[c]`;
  return { grid, frame, width, height };
}

/**
 * Presets or variants grid: `exports` are { file, label }, one export of the same range per cell. Each is
 * cropped (`crop`), scaled to a cell and labelled in a band below it; the cells fill `columns` (default 2 for
 * four, else up to 3) of a grid `width` px wide (default 960; or `cellWidth` per cell) with `gap` px between
 * them, and the grid loops seamlessly.
 */
export function encodePresetGrid(clip, { exports, output, poster }) {
  const { grid, frame } = gridGraph(clip, exports);
  const fps = clip.fps ?? Math.round(frame.fps * 1000) / 1000;
  const graph = `${grid};${loopGraph('c', { duration: frame.frames / frame.fps, fps, crossfade: clip.loop ?? 0.5 })}`;
  const encoded = encodeWithinBudget({ inputArgs: exports.flatMap(item => ['-i', item.file]), graph, output, maxBytes: clip.maxBytes ?? 1_500_000, crf: clip.crf });
  return { ...encoded, ...probeVideo(output), posterBytes: writePoster(output, poster, clip.poster ?? 0) };
}

/**
 * Screen recording → MP4 + poster. `frames` are { file, time } (seconds, ascending), `end` the
 * time the recording stops; `crop` is { x, y, width, height } in the frames' own pixels.
 */
/** Width and height of a JPEG file (its start-of-frame marker), or undefined. */
export function jpegSize(file) {
  const data = fs.readFileSync(file);
  for (let index = 2; index + 9 < data.length;) {
    if (data[index] !== 0xff) { index += 1; continue; }
    const marker = data[index + 1];
    if (marker >= 0xc0 && marker <= 0xc3) return { width: data.readUInt16BE(index + 7), height: data.readUInt16BE(index + 5) };
    index += 2 + data.readUInt16BE(index + 2);
  }
  return undefined;
}

export function encodeRecording(clip, { frames, end, crop: firstCrop, output, poster, workDir }) {
  // Chrome's screencast sends some frames at another size (CSS instead of device pixels while the page is busy):
  // every frame is scaled to the largest size first, so the crop (in the first frame's pixels) stays in place. The
  // filter graph is kept across the size changes (-reinit_filter 0): rebuilding it at each change drops frames.
  const sizes = frames.map(frame => jpegSize(frame.file)).filter(Boolean);
  const first = sizes[0], largest = sizes.reduce((big, size) => (size.width > big.width ? size : big), first);
  const factor = largest.width / first.width;
  const crop = factor === 1 ? firstCrop : { x: Math.round(firstCrop.x * factor), y: Math.round(firstCrop.y * factor),
    width: Math.round(firstCrop.width * factor), height: Math.round(firstCrop.height * factor) };
  const mixed = sizes.some(size => size.width !== largest.width || size.height !== largest.height);
  const list = path.join(workDir, 'frames.txt');
  const lines = frames.map((frame, index) => `file '${frame.file}'\nduration ${((frames[index + 1]?.time ?? end) - frame.time).toFixed(4)}`);
  // The concat demuxer drops the last entry's duration unless the file is listed again.
  fs.writeFileSync(list, `${lines.join('\n')}\nfile '${frames.at(-1).file}'\n`);
  const width = even(clip.width ?? 1280), height = even(width * crop.height / crop.width);
  const graph = `[0:v]${mixed ? `scale=${largest.width}:${largest.height}:flags=lanczos,` : ''}crop=${even(crop.width)}:${even(crop.height)}:${crop.x}:${crop.y},scale=${width}:${height}:flags=lanczos,`
    // Screencast frames are JPEG: full-range BT.601.
    + `scale=in_range=full:in_color_matrix=bt601:out_color_matrix=bt709:out_range=limited,format=yuv420p,setsar=1,fps=${clip.fps ?? 30}[v]`;
  const encoded = encodeWithinBudget({ inputArgs: [...(mixed ? ['-reinit_filter', '0'] : []), '-f', 'concat', '-safe', '0', '-i', list], graph, output, maxBytes: clip.maxBytes ?? 1_500_000, crf: clip.crf ?? 22 });
  return { ...encoded, ...probeVideo(output), posterBytes: writePoster(output, poster, clip.poster ?? 0) };
}

/**
 * A still WebP of `[v]` of `graph` (one frame, the first of the inputs), at most `maxWidth` px wide and
 * `maxBytes` (the docs picture budget, 200 KB): the quality drops until it fits.
 */
function encodeStill({ inputArgs, graph, output, maxBytes = 200_000, maxWidth = 1600 }) {
  const limited = `${graph.replace(/\[c\]$/, '[s]')};[s]scale='min(iw,${maxWidth})':-2:flags=lanczos[v]`;
  for (let quality = 88; ; quality -= 6) {
    ffmpeg([...inputArgs, '-filter_complex', limited, '-map', '[v]', '-frames:v', '1', '-c:v', 'libwebp', '-quality', String(quality), output]);
    const size = fs.statSync(output).size;
    if (size <= maxBytes) return { size, quality, ...probeVideo(output) };
    if (quality <= 40) throw new Error(`${path.basename(output)}: ${size} bytes at quality ${quality}; crop or shrink the picture.`);
  }
}
// Stills go out as RGB (WebP); exports and screenshots come in as full-range BT.709 video or sRGB PNG.
const toRgb = 'scale=in_range=full:in_color_matrix=bt709,format=rgb24';

/** A still of an effect or loop clip: the layout of its exports at their first frame (`at` of the recipe), as WebP. */
export function encodeLayoutStill(clip, { effect, original, output }) {
  const frame = probeVideo(effect);
  const layout = layoutGraph({ ...clip, width: clip.width ?? (clip.layout === 'compare' ? 1600 : 960) }, frame);
  const graph = `${layout.graph.replace(/\[c\]$/, '[l]')};[l]${toRgb}[c]`;
  return encodeStill({ inputArgs: ['-i', effect, ...(original ? ['-i', original] : [])], graph, output, maxBytes: clip.maxBytes ?? 200_000 });
}

/** A still grid of variants (`at`): the labelled grid of the exports' first frames, as WebP. */
export function encodeGridStill(clip, { exports, output }) {
  const { grid } = gridGraph(clip, exports);
  return encodeStill({ inputArgs: exports.flatMap(item => ['-i', item.file]), graph: `${grid.replace(/\[c\]$/, '[g]')};[g]${toRgb}[c]`, output, maxBytes: clip.maxBytes ?? 200_000 });
}

/**
 * The pair of a docs compare slider from two screenshots of the same size (`left` without, `right` with), cropped
 * by `crop` [x, y, w, h] (device px of the screenshots) when given: both halves side by side without a gap,
 * `width` px in all (default 1600, at most the screenshots' own width × 2).
 */
export function exportStillPair(clip, { left, right, output }) {
  const frame = probeVideo(left), [x, y, w, h] = clip.crop ?? [0, 0, frame.width, frame.height];
  const half = even(Math.min((clip.width ?? 1600) / 2, w)), cellHeight = even(half * h / w);
  const fit = input => `[${input}:v]format=rgb24,crop=${w}:${h}:${x}:${y},scale=${half}:${cellHeight}:flags=lanczos`;
  return encodeStill({ inputArgs: ['-i', left, '-i', right], graph: `${fit(0)}[l];${fit(1)}[r];[l][r]hstack[c]`, output, maxBytes: clip.maxBytes ?? 200_000 });
}
