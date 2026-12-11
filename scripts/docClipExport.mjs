// Shared by doc-clip.mjs: the clips and stills that come from the editor's own export (debugExport →
// FrameExporter) of a timeline range, as opposed to a screen recording (docClipOperation.mjs).
//
//   effectClip    the footage with one effect (params, flock preset, `then` setup entries after it)
//   presetsClip   one export per preset of an effect (or per flock preset), as a labelled grid
//   loopClip      any project state built by `setup`; compare/pair/split leave out the part named in `without`
//   variantGrid   one fresh project per variant (`variants: [{ label, setup }]` after the common setup), as a grid
// With `at` instead of `range`, each export is two frames from `at` and the result a still WebP.
import fs from 'node:fs';
import path from 'node:path';
import { exportRange, openDocProject } from './docClipProject.mjs';
import { runSetup, setupWithout } from './docClipSetup.mjs';
import { ORIGINAL_LAYOUTS, encodeEffectClip, encodeGridStill, encodeLayoutStill, encodePresetGrid, sweepValue } from './docClipVideo.mjs';
import { docShotSettings } from './docShotSettings.mjs';

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The exported span: `range` [start, end], or two frames from `at` for a still. */
function span(clip, duration, fps) {
  // A still is exported with a run-up (`preroll` s, default 1) and keeps only its frames from `at`: an export that
  // starts at `at` itself can meet sources the preview never prepared (mid-transition the outgoing clip goes
  // missing or the export stops), one with a run-up renders `at` the way playback reaches it.
  if (clip.at !== undefined) return { start: Math.max(0, clip.at - (clip.preroll ?? 1)), end: clip.at + 2 / fps, keepFrom: clip.at, still: true };
  const [start, end] = clip.range ?? [0, duration];
  return { start, end, still: false };
}

/** Writes the clip or still of exports through `encode` (clip) or `still` (WebP) and returns the result for the report. */
function finish(clip, out, { clipEncode, stillEncode, still }) {
  if (still) {
    const output = path.join(out, `${clip.name}.webp`);
    return { ...stillEncode(output), still: true, output };
  }
  return clipEncode({ output: path.join(out, `${clip.name}.mp4`), poster: path.join(out, `${clip.name}.webp`) });
}

/**
 * Keyframes of a control clip over [start, end] (clip time = timeline time, the clip starts at 0):
 * the cosine sweep every 0.1 s, linear in between, or one held value per step.
 */
function sweepKeys(sweep, start, end) {
  const duration = end - start;
  if (sweep.steps) return sweep.steps.map((value, index) => [start + index * duration / sweep.steps.length, value, 'hold']);
  const { at } = sweepValue(sweep, duration), count = Math.ceil(duration / 0.1);
  return Array.from({ length: count + 1 }, (_, index) => {
    const t = Math.min(duration, index * 0.1);
    return [start + t, Math.round(at(t) * 1e4) / 1e4, 'linear'];
  });
}

/** Adds the clip's effect (params, flock preset) and runs its `then` entries; returns the effect id. */
async function addClipEffect(page, clip, project, { flockPreset, params } = {}) {
  const { tool, clipId } = project;
  const added = await tool('addEffect', { clipId, effectType: clip.effect, params: params ?? clip.params ?? {} });
  for (const note of [added?.warnings, added?.notes, added?.paramWarnings].flat().filter(Boolean)) console.log(`${clip.name}: ${JSON.stringify(note)}`);
  const preset = flockPreset ?? clip.flock?.preset;
  if (preset) await tool('applyFlockPreset', { clipId, presetId: preset });
  project.ctx.last = clipId;
  project.ctx.vars.effect = added.effectId;
  if (clip.then?.length) await runSetup(page, project.ctx, clip.then);
  return added.effectId;
}

export async function effectClip(page, clip, { work, out, open }) {
  const project = await open();
  const { tool, item, clipId, duration } = project;
  const fps = clip.exportFps ?? item.fps ?? 30;
  const { start, end, keepFrom, still } = span(clip, duration, fps);
  const frame = docShotSettings().frame;
  const range = { start, end, keepFrom, fps, width: frame.width, height: frame.height };
  if (clip.setup?.length) await runSetup(page, project.ctx, clip.setup);
  const original = ORIGINAL_LAYOUTS.includes(clip.layout) ? await exportRange(page, range, path.join(work, `${clip.name}.original.mp4`)) : undefined;
  const effectId = await addClipEffect(page, clip, project);
  if (clip.sweep) await tool('addKeyframe', { clipId, effectId, keys: { [clip.sweep.param]: sweepKeys(clip.sweep, start, end) } });
  await pause(1000);
  const effect = await exportRange(page, range, path.join(work, `${clip.name}.effect.mp4`));
  return finish(clip, out, { still, clipEncode: files => encodeEffectClip(clip, { effect, original, ...files }),
    stillEncode: output => encodeLayoutStill(clip, { effect, original, output }) });
}

/** Every preset of the effect (or the flock presets named in `flock.presets`) over the same range, as a labelled grid. */
export async function presetsClip(page, clip, { work, out, open }) {
  const project = await open();
  const { tool, item, clipId, duration } = project;
  const fps = clip.exportFps ?? item.fps ?? 30;
  const { start, end, keepFrom, still } = span(clip, duration, fps);
  const frame = docShotSettings().frame;
  const range = { start, end, keepFrom, fps, width: frame.width, height: frame.height };
  const presets = clip.flock?.presets?.map(id => ({ name: id, flock: id }))
    ?? await page.evaluate(async id => (await window.__docShot.importApp('/src/effects/index.ts')).getEffect(id)?.presets?.map(preset => ({ name: preset.name, params: preset.params })), clip.effect);
  if (!presets?.length) throw new Error(`${clip.name}: ${clip.effect} declares no presets`);
  if (clip.flock?.presets) {
    // Flock presets are named by their graph: the label is the name the editor shows for the preset.
    const names = await tool('listFlockOperators', {}).then(data => Object.fromEntries((data.presets ?? []).map(preset => [preset.id, preset.name ?? preset.label]))).catch(() => ({}));
    for (const preset of presets) preset.name = names[preset.flock] ?? preset.name;
  }
  const exports = [];
  for (const [index, preset] of presets.entries()) {
    // A fresh effect per preset: the preset's values on top of the defaults, as the Preset row sets them.
    const effectId = await addClipEffect(page, clip, project, { params: preset.params ?? clip.params, flockPreset: preset.flock });
    await pause(1000);
    exports.push({ file: await exportRange(page, range, path.join(work, `${clip.name}.preset-${index}.mp4`)), label: preset.name });
    await tool('removeEffect', { clipId, effectId });
  }
  fs.writeFileSync(path.join(work, `${clip.name}.presets.json`), JSON.stringify(exports));
  console.log(`${clip.name}: presets ${presets.map(preset => preset.name).join(', ')}`);
  return finish(clip, out, { still, clipEncode: files => encodePresetGrid(clip, { exports, ...files }), stillEncode: output => encodeGridStill(clip, { exports, output }) });
}

/** The docs frame and export frame rate of a project state: the recipe's, else the settings' frame and 30 fps. */
function exportFrame(clip) {
  const frame = docShotSettings().frame;
  return { width: clip.frameSize?.[0] ?? frame.width, height: clip.frameSize?.[1] ?? frame.height, fps: clip.exportFps ?? 30 };
}

/**
 * A loop (or still) of any project state: `setup` builds it, then `range` (or `at`) is exported. pair, compare and
 * split export the original first, with the setup minus the entries of part `without`; those entries run after it.
 */
export async function loopClip(page, clip, { work, out, open }) {
  const project = await open();
  const { ctx } = project;
  const { width, height, fps } = exportFrame(clip);
  const { start, end, keepFrom, still } = span(clip, clip.duration ?? 5, fps);
  if (!clip.range && clip.at === undefined) throw new Error(`${clip.name}: a loop names its "range" [start, end] (or "at" for a still)`);
  const range = { start, end, keepFrom, fps, width, height };
  const needsOriginal = ORIGINAL_LAYOUTS.includes(clip.layout);
  if (needsOriginal && !clip.without) throw new Error(`${clip.name}: layout ${clip.layout} needs "without": the setup part its original leaves out`);
  const part = needsOriginal ? (clip.setup ?? []).filter(entry => [clip.without].flat().includes(entry.part)) : [];
  if (needsOriginal && !part.length) throw new Error(`${clip.name}: no setup entry has "part": "${clip.without}"`);
  await runSetup(page, ctx, needsOriginal ? setupWithout(clip.setup, clip.without) : clip.setup ?? []);
  await pause(clip.settle ?? 1000);
  const original = needsOriginal ? await exportRange(page, range, path.join(work, `${clip.name}.original.mp4`)) : undefined;
  if (part.length) { await runSetup(page, ctx, part); await pause(clip.settle ?? 1000); }
  const effect = await exportRange(page, range, path.join(work, `${clip.name}.effect.mp4`));
  return finish(clip, out, { still, clipEncode: files => encodeEffectClip(clip, { effect, original, ...files }),
    stillEncode: output => encodeLayoutStill(clip, { effect, original, output }) });
}

/** One fresh project per variant: the common `setup`, then the variant's, exported over the same span; a labelled grid. */
export async function variantGrid(page, clip, { work, out, open }) {
  if (!clip.variants?.length) throw new Error(`${clip.name}: a variant grid lists its "variants": [{ "label", "setup" }]`);
  const { width, height, fps } = exportFrame(clip);
  if (!clip.range && clip.at === undefined) throw new Error(`${clip.name}: a variant grid names its "range" [start, end] (or "at" for a still)`);
  const { start, end, keepFrom, still } = span(clip, 0, fps);
  const exports = [];
  for (const [index, variant] of clip.variants.entries()) {
    // Each cell in a project of its own name: a second project of the same name in the same browser storage
    // reopened the earlier one (cell 3 got cell 2's clips, and its setup then edited those).
    const project = await open(index ? { project: `My project ${index + 1}` } : {});
    try {
      await runSetup(page, project.ctx, [...(clip.setup ?? []), ...(variant.setup ?? [])]);
    } catch (error) {
      error.message = `variant "${variant.label}": ${error.message}`;
      throw error;
    }
    await pause(clip.settle ?? 1000);
    exports.push({ file: await exportRange(page, { start, end, keepFrom, fps, width, height }, path.join(work, `${clip.name}.variant-${index}.mp4`)), label: variant.label });
  }
  fs.writeFileSync(path.join(work, `${clip.name}.presets.json`), JSON.stringify(exports));
  return finish(clip, out, { still, clipEncode: files => encodePresetGrid(clip, { exports, ...files }), stillEncode: output => encodeGridStill(clip, { exports, output }) });
}

export { openDocProject };
