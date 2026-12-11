// Shared by doc-clip.mjs and effect-graph-shot.mjs (editor graphs): a throwaway docs project in the
// running editor and the editor's own export of a timeline range.
//
//   openDocProject(page, { url, sources, place, theme })  a new project with the media imported; `place`
//                      (one file name) also puts that file on the timeline, filling the docs frame
//   exportRange(page, { start, end, fps, width, height }, file)  debugExport → FrameExporter → MP4 file
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { docShotSettings } from './docShotSettings.mjs';
import { editorTool, openProject } from './docShotSteps.mjs';
import { probeVideo } from './docClipVideo.mjs';

/** Calls an editor tool (window.aiTools); throws with the tool's own error. */
export const toolCaller = editorTool;

/**
 * A new project named "Docs clip" (docShotSteps.openProject: theme, page helpers) with `sources` (absolute files)
 * imported into the Media panel. With `place` (the base name of one of them), that file goes on the timeline from
 * 0 over its whole length, scaled to fill the frame (the effect clips' footage). Returns { tool, ctx (the step
 * context, ctx.tool too), media: { <file name>: item }, item, clipId, duration }.
 */
export async function openDocProject(page, { url, sources = [], place, theme = docShotSettings().theme, name = 'Docs clip', project, failDir }) {
  const ctx = await openProject(page, { url, name, media: sources, theme, failDir, ...(project ? { project } : {}) });
  const tool = ctx.tool = editorTool(page);
  // A fresh project has an empty timeline. One that is not (an earlier project reopened) would take the setup on
  // top of old clips and give a wrong picture without any error.
  const left = await page.evaluate(() => window.__docShot.stores.timeline.getState().clips.map(clip => clip.name));
  if (left.length) throw new Error(`${name}: the new project is not empty (${left.length} clips: ${[...new Set(left)].join(', ')}); an earlier project was opened again`);
  const items = (await tool('getMediaItems', {})).files ?? [];
  const media = Object.fromEntries(items.filter(item => ctx.media[item.name] === item.id).map(item => [item.name, item]));
  if (!place) return { tool, ctx, media };
  const item = media[place];
  if (!item) throw new Error(`"${place}" is not among the imported media (${Object.keys(media).join(', ')})`);
  const duration = item.duration ?? 5;
  // The footage fills the docs frame whatever its size, so a recipe's crop reads the same on any footage.
  const added = await tool('addClipSegment', { mediaFileId: item.id, trackId: null, startTime: 0, inPoint: 0, outPoint: duration, visualScaleMode: 'fill' });
  ctx.last = added.clips[0].id;
  return { tool, ctx, media, item, clipId: ctx.last, duration };
}

/**
 * Exports [start, end] through the editor's FrameExporter (the export panel's path) and saves the MP4. A source the
 * exporter finds not ready gets one more try after the playhead moved to `start` and the preview had time to load it.
 */
export async function exportRange(page, { start, end, keepFrom, fps, width, height }, file) {
  for (let attempt = 1; ; attempt += 1) {
    const download = page.waitForEvent('download', { timeout: 300000 });
    download.catch(() => {}); // a failed export never downloads; its wait must not end the run when the page closes
    const result = await page.evaluate(input => window.aiTools.execute('debugExport', input), {
      startTime: start, endTime: end, width, height, fps, includeAudio: false,
      codec: 'h264', container: 'mp4', bitrate: 40_000_000, download: true, maxRuntimeMs: 280000 });
    if (result?.success) { await (await download).saveAs(file); break; }
    const message = `Export failed: ${result?.error} ${JSON.stringify(result?.data?.errors ?? []).slice(0, 400)}`;
    if (attempt > 1 || !/is not ready at/.test(String(result?.error))) throw new Error(message);
    console.warn(`${path.basename(file)}: ${result.error} Seeking to ${start} s, waiting and exporting once more.`);
    await page.evaluate(time => window.__docShot?.stores.timeline.getState().setPlayheadPosition(time), start);
    await page.waitForTimeout(3000);
  }
  const probe = probeVideo(file);
  const expected = Math.round((end - start) * fps);
  if (Math.abs(probe.frames - expected) > 1) throw new Error(`${path.basename(file)}: ${probe.frames} frames, expected ${expected}`);
  // `keepFrom`: the run-up before it is cut off (losslessly re-encoded), so the file starts at that time.
  if (keepFrom !== undefined && keepFrom > start) {
    const cut = `${file}.cut.mp4`;
    const run = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', file, '-vf', `trim=start=${(keepFrom - start).toFixed(4)},setpts=PTS-STARTPTS`,
      '-an', '-c:v', 'libx264', '-qp', '0', '-pix_fmt', 'yuv420p', cut], { encoding: 'utf8' });
    if (run.status !== 0) throw new Error(`${path.basename(file)}: cutting the run-up failed: ${run.stderr.slice(0, 300)}`);
    fs.renameSync(cut, file);
  }
  return file;
}
