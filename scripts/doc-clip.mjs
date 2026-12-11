// Docs clips: short muted MP4 loops (with a WebP poster), still compares and grids for the feature docs,
// made in the real editor of this checkout, in a throwaway project per clip (window-less hardware-GPU
// Chrome, scripts/docShotBrowser.mjs).
//
//   node scripts/doc-clip.mjs scripts/doc-clips/analog.json [--only <name>[,<name>...]] [--url http://localhost:5196]
//     [--include-blocked]   (clips with "blocked": "<reason>" are skipped with one line unless this is given)
//       [--media <folder>] [--out <folder>] [--keep <folder> [--reencode]]
//
// --keep keeps the editor exports and screencast frames there; with --reencode a clip whose exports
// or recording are already kept is only encoded again (layout, crop, loop, poster or size changes
// need no browser). The kept <name>.sources.json names the effect code and footage of the export, and
// that is what the manifest records for the new encode, so an effect fixed since then stays stale.
// Prints the docs <figure> of every clip. The shot file is { "out", "source", "sources", "clips": [clip, ...] };
// "out" (default docs/Features/assets/clips; a clip's own "out" wins) holds <name>.mp4 and <name>.webp (the poster, or the still).
// Media: "sources" (a list, per clip or for all) are imported into the Media panel; "source" (one file) is also
// placed on the timeline, filling the docs frame, for effect and presets clips and for operation clips without a
// setup. A name is looked up in --media, $DOC_CLIP_MEDIA, the footage folder of scripts/docShotSettings.mjs
// (tests/browser/effect-lab/footage) and the test images, or is a path. Effect clips render in the docs frame of
// the settings (1920 × 1080) whatever the footage size, so `crop` is in its pixels. Each clip is recorded in
// scripts/docs-media-manifest.json (scripts/docs-media.mjs), unless --out sends it somewhere else.
//
// Setup ("setup": [entry, ...]) brings the project into the state a clip starts from, before anything is
// exported or recorded: editor tool calls with "$media:<file>", "$clip:<name>", "$last", "$effect" references,
// store actions, app functions, panels, Properties tabs, timeline zoom, playhead, waits, and pointer or key steps
// (full list: scripts/docClipSetup.mjs). An entry with "part": "<name>" can be left out by a compare ("without").
//
// Effect clip (no kind) – the placed footage with an effect, exported by the editor (debugExport →
// FrameExporter, the export panel's own path) and made into a loop:
//   effect, params   effect id and parameters on top of its defaults; flock: { preset } applies a Flocking
//                    preset after it; then: setup entries after the effect ("$effect" is its id)
//   range            [start, end] timeline seconds exported (default: the whole source); at: a still instead
//   loop             seconds of crossfade from the end into the start (default 0.5; 0: plain cut)
//   overBudget       why a clip needs more than the docs' clip budget of 12 s. Without it a clip that ends up
//                    longer fails (a range at once, before any browser; recorded steps after the encode, with a
//                    warning from their estimated length beforehand)
//   layout           single (default) | pair (original | effect) | compare (original | effect without a
//                    gap, for a docs compare slider) | split (original left, effect right of `split`,
//                    default 0.5) | detail (crop | `zoom`× detail at `detail` [x, y])
//   crop             [x, y, w, h] px of the exported frame; width (output px, default 960), gap (6)
//   fps, exportFps (both default to the source's), maxBytes (default 1.5 MB), crf (start value,
//   default 20), poster (seconds into the clip)
//   sweep            a control clip: { param, label, from, to, unit, decimals } keys the parameter
//                    from → to → from over the range (a cosine) and burns the current value in, small;
//                    { param, label, steps: [values] } holds each value for an equal share instead;
//                    a control clip stays within 8 s and, by default, 700 KB
// Presets clip ("kind": "presets") – every preset the effect declares (read from the registry, in card
//   order), or the Flocking presets of flock: { presets: [ids] }, exported over the same `range` and laid out
//   as a labelled grid, in sync: effect, range, crop, width (whole grid, default 960) or cellWidth, columns
//   (default 2 for four), gap, loop, maxBytes, crf, poster; `at` makes a still grid
// Loop ("kind": "loop", also "export-loop"; "still" is a loop with `at`) – any project state: `setup` builds it, then `range` is exported
//   and laid out like an effect clip (layout, crop, width, loop, sweep label, maxBytes, poster); `at` makes a
//   still. pair, compare and split export the original first, with the setup minus the entries of part
//   `without`, then run those entries and export again. frameSize [w, h] (default the docs frame), exportFps (30).
// Variant grid ("kind": "variant-grid") – one fresh project per variant: the common `setup`, then the variant's
//   own (`variants: [{ label, setup }]`), each exported over the same `range` (or two frames at `at` for a still)
//   and laid out as a labelled grid like a presets clip.
// Operation clip ("kind": "operation") – a screen recording of the editor with a visible pointer:
//   setup, viewport { width, height }, scale (device pixels per CSS px, default 2), pointerScale (1),
//   dock { "<split id>": ratio }, properties (a Properties tab to open, true = Effects, false = none; default
//   Effects without a setup, none with one), playhead and effects (on the placed footage, without a setup)
//   panels  dock groups shown ("preview-group", "right-group", "timeline-group", "left-group"), pad (CSS px)
//   frame   instead of panels: the union of these boxes – "row:<card row label>", "preview:x0,y0,x1,y1"
//           (part of the preview, 0–1), "panel:<group id>" or any step target
//   start   where the pointer rests first (a step target)
//   steps   { "move": target } | { "click": target, "button", "modifiers", "label" } | { "dblclick": target }
//           | { "dragFrom": target, "to": target or [targets], "button", "modifiers": ["Shift"], "label", "ms",
//             "holdAtEnd" } | { "drag": "<card row label>", "to": value or [values] } (a slider)
//           | { "dragFrom": target, "by": [dx, dy] } (from a target by CSS px: relative controls, the Feather slider)
//           | { "key": "Shift+C", "label": "Shift+C" or false } (with a key cap) | { "type": "text" }
//           | { "pause": ms } | any setup entry ({ "tool": "play" }, { "wait": target })
//           "ms" sets a move's duration; "timeoutMs" a step's limit (60 s, tool calls 300 s). The setup (and an
//           editor compare's `without` part) as a whole has setupTimeoutMs, by default 300 s or the sum of its
//           entries' timeoutMs plus a minute, whichever is longer.
//   Targets: the exact visible text ("+ Add Effect"; "text:<words>" too), "slider:<row label>",
//           "preview:<x>,<y>" (0–1), "@<x>,<y>" (CSS px), and the editor targets of
//           scripts/docShotCanvasTargets.mjs: media:, track:<name>@<s>, track-header:, ruler@<s>, timeline-top@<s>,
//           playhead, clip:<name>[:start|end|<0–1>|<s>s], fade:<clip>:in|out, transition:<clip>[:start|end|middle],
//           keyframe:[<clip>:]<property>@<s>, mask:<n>:<point>|inside|handle:…|edge:…, slot:A1, node:<id or title>,
//           aria:<label>, css:<selector>
//   A setup step with "popup": true (a dblclick that opens the Score or Piano Roll window) makes the clip record that
//   window instead: pointer, steps, frame (default the whole window) and callouts work there. capture: "screencast"
//   (default) | "screenshots" (default for a popup, whose screencast sends only a few frames; about 15 a second).
//   callouts [{ "n": 1, "target", "from": s, "to": s, "side": "above|below|left|right" }]: numbered docs-yellow
//           badges beside their targets while the recording runs (they follow a moving target)
//   width (default 1280), fps (30), maxBytes (default 1.5 MB), poster, jpegQuality (screencast, 88)
// Editor compare ("kind": "editor-compare") – the operation clip's frame (panels or frame) as a screenshot,
//   once with the setup minus part `without` and once after it, as the pair of a compare slider (WebP, ≤ 200 KB).
// A step or setup entry that finds no target, or does not finish in time, stops the clip with a screenshot of the
// page and of the target's area (<keep or temp>/<name>.failed.png, .failed-area.png) and the text the area showed.
// All: alt, caption, float ("left" | "right") go into the printed figure.
// Needs the Vite of this checkout and ffmpeg.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { answerFolderPicker, launchDocShotBrowser } from './docShotBrowser.mjs';
import { docLogicalPath, docOutput, findMedia, mediaDirs } from './docShotSettings.mjs';
import { recordShotList, shotListParts } from './docsMediaRecipes.mjs';
import { encodeEffectClip, encodeGridStill, encodeLayoutStill, encodePresetGrid, encodeRecording } from './docClipVideo.mjs';
import { effectClip, loopClip, openDocProject, presetsClip, variantGrid } from './docClipExport.mjs';
import { editorCompare, operationClip } from './docClipOperation.mjs';
import { lengthPrecheck, lengthProblem } from './docClipLength.mjs';

const args = process.argv.slice(2);
const valued = ['--only', '--url', '--media', '--out', '--keep'];
const option = (name, fallback) => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : fallback; };
const shotFile = args.find((arg, index) => !arg.startsWith('--') && !valued.includes(args[index - 1]));
if (!shotFile) throw new Error('Name a shot file, e.g. scripts/doc-clips/analog.json');
const shotList = JSON.parse(fs.readFileSync(shotFile, 'utf8'));
const only = option('--only')?.split(',').map(name => name.trim()).filter(Boolean);
const listed = shotList.clips.filter(clip => !only || only.includes(clip.name));
const unknown = (only ?? []).filter(name => !listed.some(clip => clip.name === name));
if (unknown.length || !listed.length) throw new Error(`No clip named ${unknown.join(', ') || only} in ${shotFile}`);
// A blocked clip ("blocked": "<reason>", on the clip or the whole list) waits for a product fix or a hurdle: named
// here and skipped; --include-blocked records it anyway (the recipe test then wants no file for it).
const includeBlocked = args.includes('--include-blocked');
const blockedOf = clip => clip.blocked ?? shotList.blocked;
for (const clip of listed.filter(entry => blockedOf(entry) !== undefined)) {
  console.log(`blocked  ${clip.name}: ${blockedOf(clip)}${includeBlocked ? ' (taken anyway: --include-blocked)' : ' (skipped; --include-blocked takes it anyway)'}`);
}
const clips = listed.filter(clip => includeBlocked || blockedOf(clip) === undefined);
if (!clips.length) { console.log(`${shotFile}: every clip is blocked; nothing to record.`); process.exit(0); }
const url = option('--url', 'http://localhost:5196').replace(/\/$/, '');
const out = docOutput(option('--out', shotList.out ?? 'docs/Features/assets/clips'));
const keep = option('--keep');
const reencode = args.includes('--reencode');
if (reencode && !keep) throw new Error('--reencode needs --keep <folder> with earlier exports');
const KINDS = ['effect', 'presets', 'loop', 'export-loop', 'still', 'variant-grid', 'operation', 'editor-compare'];
// export-loop is a loop; still is a loop with `at` (a still of any project state).
const kindOf = clip => (['export-loop', 'still'].includes(clip.kind) ? 'loop' : clip.kind ?? 'effect');
/** A clip's output folder: its own `out`, else the list's. */
const outOf = clip => (clip.out ? docOutput(clip.out) : out);
/** Why a clip cannot run at all (checked before its browser starts), or undefined. */
function recipeProblem(clip) {
  if (clip.kind && !KINDS.includes(clip.kind)) return `unknown kind "${clip.kind}" (${KINDS.join(', ')})`;
  if (clip.kind === 'still' && clip.at === undefined) return 'a still names its time "at"';
  for (const field of ['setup', 'steps', 'then']) {
    if (clip[field] !== undefined && !Array.isArray(clip[field])) return `"${field}" is not a list of steps: ${JSON.stringify(clip[field]).slice(0, 160)}`;
  }
  const open = [...(clip.setup ?? []), ...(clip.steps ?? []), ...(clip.then ?? []), ...(clip.variants ?? []).flatMap(variant => variant.setup ?? [])]
    .filter(step => step?.note && Object.keys(step).length === 1);
  if (open.length) return `a step is only a note: ${open.map(step => step.note).join(' | ').slice(0, 200)}`;
  return undefined;
}
/** A still instead of a clip: `at` instead of a range, or an editor compare. */
const isStill = clip => clip.at !== undefined || clip.kind === 'editor-compare';

function mediaPath(name) {
  if (!name) throw new Error('No "source" media named for the clip or the shot file');
  const found = findMedia(name, { media: option('--media') });
  if (!found) throw new Error(`Media ${name} not found; pass --media <folder> (searched ${mediaDirs({ media: option('--media') }).join(', ')})`);
  return found;
}

/** Imported media and the placed footage of a clip (see the header). */
function mediaOf(clip) {
  const source = clip.source ?? shotList.source;
  const sources = clip.sources ?? shotList.sources ?? (source ? [source] : []);
  const placeFootage = ['effect', 'presets'].includes(kindOf(clip)) || (kindOf(clip) === 'operation' && !clip.setup);
  const place = clip.place ?? (placeFootage ? source ?? sources[0] : undefined);
  const files = [...new Set([...sources, ...(place ? [place] : [])])].map(mediaPath);
  return { files, place: place && path.basename(mediaPath(place)) };
}

function figure(clip, size) {
  const label = (clip.alt ?? clip.name).replace(/"/g, '&quot;');
  const float = clip.float ? ` docs-shot--float-${clip.float}` : '';
  // "labels": [before, after] names the two sides of a compare (the site's tags; default "Original" and the page).
  const attr = text => String(text).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  const sides = clip.labels?.length === 2 ? ` data-before="${attr(clip.labels[0])}" data-after="${attr(clip.labels[1])}"` : '';
  if (isStill(clip)) {
    const src = path.relative(path.resolve('docs/Features'), docLogicalPath(path.join(outOf(clip), `${clip.name}.webp`)));
    const compare = kindOf(clip) === 'editor-compare' || clip.layout === 'compare' ? ' docs-compare' : '';
    return `<figure class="docs-shot${compare}${float}"${compare ? sides : ''}>\n\n![${clip.alt ?? clip.name}](${src})\n\n<figcaption>${clip.caption ?? ''}</figcaption>\n</figure>`;
  }
  const src = path.relative(path.resolve('docs/Features'), docLogicalPath(path.join(outOf(clip), `${clip.name}.mp4`)));
  const compare = clip.layout === 'compare' ? ' docs-compare' : '';
  return `<figure class="docs-shot docs-clip${compare}${float}"${compare ? sides : ''}>\n<video src="${src}" poster="${src.replace(/\.mp4$/, '.webp')}" width="${size.width}" height="${size.height}" `
    + `autoplay muted loop playsinline preload="none" aria-label="${label}"></video>\n<figcaption>${clip.caption ?? ''}</figcaption>\n</figure>`;
}

/** The code and media a kept export was made from, saved next to it so --reencode records that, not today's. */
const sourcesFile = name => path.join(work, `${name}.sources.json`);

function report(clip, result, errors, { reencoded = false } = {}) {
  const written = path.join(outOf(clip), `${clip.name}.${isStill(clip) ? 'webp' : 'mp4'}`);
  if (!reencoded) {
    if (keep) fs.writeFileSync(sourcesFile(clip.name), JSON.stringify(shotListParts('clip', shotFile, clip.name, { media: option('--media') }) ?? null));
    recordShotList('clip', shotFile, [clip.name], { media: option('--media'), written });
  } else {
    const parts = fs.existsSync(sourcesFile(clip.name)) ? JSON.parse(fs.readFileSync(sourcesFile(clip.name), 'utf8')) : null;
    if (parts) recordShotList('clip', shotFile, [clip.name], { media: option('--media'), written, parts });
    else console.warn(`${clip.name}: encoded again from exports kept without ${path.basename(sourcesFile(clip.name))}; no fingerprint recorded (node scripts/docs-media.mjs --stale remakes it from the current code).`);
  }
  const pageErrors = [...new Set(errors)];
  const summary = isStill(clip) ? `${result.width}x${result.height} still, ${result.size} bytes (quality ${result.quality})`
    : `${result.width}x${result.height}, ${result.duration.toFixed(2)} s at ${Math.round(result.fps)} fps, ${result.size} bytes (CRF ${result.crf}); poster ${result.posterBytes} bytes`;
  console.log(`\n${path.relative(process.cwd(), written)}: ${summary}${pageErrors.length ? `; page errors: ${pageErrors.join(' | ')}` : ''}\n`);
  console.log(figure(clip, result));
  // The docs sync warns about clips over its budget; here that shows when the clip is made, not at the sync.
  const length = isStill(clip) ? undefined : lengthProblem(clip, kindOf(clip), result.duration);
  if (length && !length.fail) console.warn(length.message);
  return length?.fail ? length.message : undefined;
}

/** Encodes a clip again from what --keep kept; false when nothing usable is kept. */
function encodeKept(clip) {
  const kept = name => path.join(work, `${clip.name}.${name}.mp4`);
  const files = { output: path.join(outOf(clip), `${clip.name}.mp4`), poster: path.join(outOf(clip), `${clip.name}.webp`) };
  const still = path.join(outOf(clip), `${clip.name}.webp`);
  const recording = path.join(work, `${clip.name}.recording.json`), grid = path.join(work, `${clip.name}.presets.json`);
  const kind = kindOf(clip);
  if (kind === 'operation' && fs.existsSync(recording)) return encodeRecording(clip, { ...JSON.parse(fs.readFileSync(recording, 'utf8')), workDir: work, ...files });
  if (['presets', 'variant-grid'].includes(kind) && fs.existsSync(grid)) {
    const exports = JSON.parse(fs.readFileSync(grid, 'utf8'));
    return isStill(clip) ? encodeGridStill(clip, { exports, output: still }) : encodePresetGrid(clip, { exports, ...files });
  }
  if (['effect', 'loop'].includes(kind) && fs.existsSync(kept('effect'))) {
    const original = fs.existsSync(kept('original')) ? kept('original') : undefined;
    return isStill(clip) ? encodeLayoutStill(clip, { effect: kept('effect'), original, output: still })
      : encodeEffectClip(clip, { effect: kept('effect'), original, ...files });
  }
  return false;
}

const work = keep ? path.resolve(keep) : fs.mkdtempSync(path.join(os.tmpdir(), 'doc-clip-'));
fs.mkdirSync(work, { recursive: true });
fs.mkdirSync(out, { recursive: true });
const failures = [];
const failIf = (clip, problem) => {
  if (!problem) return;
  console.error(`\nFAILED ${clip.name}: ${problem} (the file is written; look at it, then shorten the recipe)\n`);
  failures.push(clip.name);
};
// Lengths first, before any browser: a recipe over the clip budget shows now, not at the docs sync.
const tooLong = new Set();
for (const clip of clips) {
  const check = lengthPrecheck(clip, kindOf(clip));
  if (!check) continue;
  if (check.fail) {
    console.error(`FAILED ${clip.name}: ${check.message}`);
    failures.push(clip.name);
    tooLong.add(clip.name);
  } else console.warn(check.message);
}
try {
  // One browser per clip: a fresh project in its own private file system, one GPU device at a time.
  for (const clip of clips) {
    if (reencode) {
      const result = encodeKept(clip);
      if (result) { failIf(clip, report(clip, result, [], { reencoded: true })); continue; }
    }
    if (tooLong.has(clip.name)) continue;
    const problem = recipeProblem(clip);
    if (problem) {
      console.error(`\nFAILED ${clip.name}: ${problem}\n`);
      failures.push(clip.name);
      continue;
    }
    const recorded = ['operation', 'editor-compare'].includes(kindOf(clip));
    const viewport = clip.viewport ?? { width: 1600, height: 900 };
    // Window-less, muted Chrome on the real GPU (scripts/docShotBrowser.mjs).
    const docBrowser = await launchDocShotBrowser({ name: 'doc-clip', window: viewport });
    const { browser } = docBrowser;
    try {
      const context = await browser.newContext({ viewport, deviceScaleFactor: recorded ? clip.scale ?? 2 : 1, acceptDownloads: true });
      // Project folders come from the browser's private file system instead of the native picker (docShotSteps then
      // clears a same-named throwaway project before each new one), and the session does not count as product usage.
      await answerFolderPicker(context, 'doc-clip');
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const media = mediaOf(clip);
      const open = (extra = {}) => openDocProject(page, { url, name: clip.name, sources: media.files, place: media.place, failDir: work, ...extra });
      const kind = kindOf(clip);
      const run = { work, out: outOf(clip), open, viewport };
      fs.mkdirSync(run.out, { recursive: true });
      const result = kind === 'operation' ? await operationClip(page, clip, { ...run, project: await open() })
        : kind === 'editor-compare' ? await editorCompare(page, clip, { ...run, project: await open() })
          : kind === 'presets' ? await presetsClip(page, clip, run)
            : kind === 'loop' ? await loopClip(page, clip, run)
              : kind === 'variant-grid' ? await variantGrid(page, clip, run) : await effectClip(page, clip, run);
      failIf(clip, report(clip, result, errors));
    } catch (error) {
      // The other clips of the list still run; the run fails at the end.
      console.error(`\nFAILED ${clip.name}: ${error.message.replace(`${clip.name}: `, "")}\n`);
      failures.push(clip.name);
    } finally {
      await docBrowser.close();
    }
  }
} finally {
  if (!keep && !failures.length) fs.rmSync(work, { recursive: true, force: true });
}
if (failures.length) {
  console.error(`${failures.length} of ${clips.length} clips failed: ${failures.join(', ')}${keep ? '' : ` (their screenshots stay in ${work})`}`);
  process.exitCode = 1;
}
