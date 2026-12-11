// Shared by doc-clip.mjs: operation clips (a screen recording of the editor with a drawn pointer) and
// editor compares (two screenshots of the same view, with and without a part of the setup).
//
// Recipe fields: see the header of doc-clip.mjs. A step that cannot find its target, or does not finish in
// time, stops the clip with a screenshot of the page and of the area the target belongs to, and the text that
// area showed.
import fs from 'node:fs';
import path from 'node:path';
import { humanMouse } from './docClipPointer.mjs';
import { runSetup, setupWithout } from './docClipSetup.mjs';
import { StepTargetError, locate as locateStep, waitLoaded } from './docShotSteps.mjs';
import { encodeRecording, exportStillPair, probeVideo } from './docClipVideo.mjs';
import './docShotCanvasTargets.mjs'; // registers the timeline, keyframe, mask, slot and node targets

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Finds step targets through docShotSteps (its targets and those of docShotCanvasTargets.mjs): { x, y, box, … }. */
export function targetLocator(page, ctx) {
  return async (target, value) => {
    if (target && typeof target === 'object' && Number.isFinite(target.x)) return target;
    const found = await locateStep(page, target, ctx, { value });
    return { ...found, box: { left: found.left, top: found.top, right: found.right, bottom: found.bottom } };
  };
}

/** Runs `action`, failing after `ms` with `what` instead of hanging. */
async function within(ms, what, action) {
  let timer;
  try {
    return await Promise.race([action(), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${what} did not finish in ${ms / 1000} s`)), ms); })]);
  } finally { clearTimeout(timer); }
}

/** The animated pointer in the form docShotSteps.runSteps drives (menu, fill, scroll by, …). */
function stepPointer(page, mouse) {
  // A second press on the same spot within 500 ms counts as a double click (clickCount 2), as a hand's would:
  // without it the editor never sees a dblclick (Piano Roll, Score, text editing).
  let last = { time: 0, x: NaN, y: NaN, count: 0 };
  return {
    move: (point, step = {}) => mouse.glide({ x: point.x, y: point.y }, { ms: step.ms, straight: Boolean(step.drag) }),
    // docShotSteps passes the press number (2 for the second press of a double click); older callers do not.
    down: (button = 'left', press) => {
      const { x, y } = mouse.position(), now = Date.now();
      const count = press ?? (now - last.time < 500 && Math.hypot(x - last.x, y - last.y) < 4 ? last.count + 1 : 1);
      last = { time: now, x, y, count };
      return page.mouse.down({ button, clickCount: count });
    },
    up: (button = 'left', press) => page.mouse.up({ button, clickCount: press ?? (last.count || 1) }),
    wheel: (dx, dy) => page.mouse.wheel(dx, dy),
    get position() { return mouse.position(); },
  };
}

/** A setup's limit: setupTimeoutMs, else 300 s or its entries' own timeoutMs plus a minute, whichever is longer. */
const setupLimit = (clip, entries = []) => clip.setupTimeoutMs
  ?? Math.max(300000, entries.reduce((sum, entry) => sum + (entry.timeoutMs ?? 0), 0) + 60000);

/**
 * One step with the animated pointer: clicks, drags and keys glide and show their key caps; every other step of
 * docShotSteps (menu, fill, scroll, wait, tool, panel, …) and of docClipSetup runs with the same pointer.
 */
export function stepRunner(page, { mouse, ctx }) {
  const pointer = stepPointer(page, mouse);
  return async step => {
    const options = { ms: step.ms, button: step.button, modifiers: step.modifiers, label: step.label, holdAtEnd: step.holdAtEnd ?? step.holdMs };
    if (step.pause !== undefined) return pause(step.pause);
    // Steps that open or switch windows (Score, Piano Roll) are docShotSteps' own: it follows the new window.
    if (step.popup || step.window) return runSetup(page, ctx, [step], { pointer });
    // While the steps work in another window than this runner's (setup after a popup), docShotSteps runs them there.
    if (ctx.page && ctx.page !== page && !ctx.page.isClosed()) return runSetup(page, ctx, [step], { pointer });
    if (step.move || step.hover) return mouse.move(step.move ?? step.hover, step);
    if (step.dblclick) return mouse.press(step.dblclick, { ...options, dblclick: true });
    if (step.rightclick) return mouse.press(step.rightclick, { ...options, button: 'right' });
    if (step.click) return step.button || step.modifiers || step.label || step.count === 2 ? mouse.press(step.click, { ...options, dblclick: step.count === 2 }) : mouse.click(step.click, step);
    // "by": [dx, dy] drags from the target by that many CSS px (relative controls such as the mask Feather slider,
    // which follow the pointer's movement, not its place).
    if ((step.dragFrom ?? step.drag) !== undefined && step.by) {
      const from = await mouse.locate(step.dragFrom ?? step.drag), [dx, dy = 0] = [step.by].flat();
      return mouse.dragFrom(step.dragFrom ?? step.drag, `@${Math.round(from.x + dx)},${Math.round(from.y + dy)}`, options);
    }
    if (step.dragFrom) return mouse.dragFrom(step.dragFrom, step.to, options);
    if (step.drag !== undefined && [step.to].flat().every(value => typeof value === 'number')) return mouse.drag(step.drag, step.to, step);
    if (step.drag !== undefined) return mouse.dragFrom(step.drag, step.to, options);
    if (step.key) {
      for (const combo of [step.key].flat()) await mouse.key(combo, { label: step.label === true || step.label === undefined ? combo : step.label, hold: step.hold });
      return undefined;
    }
    if (step.type !== undefined) return page.keyboard.type(String(step.type), { delay: step.delay ?? 120 });
    return runSetup(page, ctx, [step], { pointer });
  };
}

/** The crop of a recording or screenshot: the named dock groups, or the union of `frame` targets (CSS px). */
async function frameBox(page, clip, locate) {
  if (clip.frame) {
    const boxes = [];
    for (const target of [clip.frame].flat()) boxes.push((await locate(target)).box);
    return union(page, boxes, clip.pad ?? 0);
  }
  const panels = clip.panels ?? ['preview-group', 'right-group'];
  const boxes = await page.evaluate(ids => ids.map(id => document.querySelector(`.dock-tab-pane[data-group-id="${id}"]`)?.getBoundingClientRect().toJSON()), panels);
  const lost = panels.filter((_, index) => !boxes[index]);
  if (lost.length) {
    const shown = await page.evaluate(() => [...document.querySelectorAll('.dock-tab-pane[data-group-id]')].map(item => item.dataset.groupId).join(', '));
    throw new StepTargetError(`panels ${lost.join(', ')}: no dock group of that id`, { area: `dock groups shown: ${shown}` });
  }
  return union(page, boxes, clip.pad ?? 0);
}
async function union(page, boxes, pad) {
  const { width, height } = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  return { left: Math.max(0, Math.min(...boxes.map(b => b.left)) - pad), top: Math.max(0, Math.min(...boxes.map(b => b.top)) - pad),
    right: Math.min(width, Math.max(...boxes.map(b => b.right)) + pad), bottom: Math.min(height, Math.max(...boxes.map(b => b.bottom)) + pad) };
}
/** Page side: numbered callouts (docs yellow) that a recording shows for a while beside their targets. */
function calloutLayer(scale) {
  if (window.__docClipCallouts) return;
  const layer = document.createElement('div');
  Object.assign(layer.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: 2147483645 });
  document.documentElement.append(layer);
  const badges = new Map();
  window.__docClipCallouts = {
    show(n, point) {
      let badge = badges.get(n);
      if (!badge) {
        badge = document.createElement('div');
        badge.textContent = String(n);
        Object.assign(badge.style, { position: 'fixed', left: '0', top: '0', width: `${24 * scale}px`, height: `${24 * scale}px`, borderRadius: '50%',
          background: '#ffd54a', color: '#111', font: `700 ${14 * scale}px Inter, system-ui, sans-serif`, display: 'flex', alignItems: 'center',
          justifyContent: 'center', boxShadow: `0 0 0 ${2 * scale}px rgba(0,0,0,.55)`, transition: 'opacity 200ms ease, transform 120ms linear', opacity: '0' });
        layer.append(badge);
        badges.set(n, badge);
      }
      badge.style.transform = `translate(${point.x - 12 * scale}px, ${point.y - 12 * scale}px)`;
      requestAnimationFrame(() => { badge.style.opacity = '1'; });
    },
    hide(n) { const badge = badges.get(n); if (badge) badge.style.opacity = '0'; },
  };
}

/** Where a callout badge sits for a target box: outside it on side `from` (default above, left of centre). */
function calloutPoint(found, from = 'above', scale = 1) {
  const b = found.box ?? { left: found.x, top: found.y, right: found.x, bottom: found.y };
  const gap = 18 * scale;
  if (from === 'left') return { x: b.left - gap, y: found.y };
  if (from === 'right') return { x: b.right + gap, y: found.y };
  if (from === 'below') return { x: found.x, y: b.bottom + gap };
  return { x: found.x, y: b.top - gap };
}

/**
 * Callouts while recording: { n, target, from, to, side } (seconds of the recording; `to` defaults to the end).
 * Badges follow their targets (a playhead that moves). Returns stop().
 */
function runCallouts(page, callouts, { locate, scale, start }) {
  if (!callouts?.length) return () => {};
  let running = true, failure;
  const loop = (async () => {
    await page.evaluate(calloutLayer, scale);
    const shown = new Set();
    while (running) {
      const t = (Date.now() - start) / 1000;
      for (const callout of callouts) {
        const active = t >= (callout.from ?? 0) && (callout.to === undefined || t < callout.to);
        try {
          if (active) {
            const found = await locate(callout.target);
            await page.evaluate(([n, point]) => window.__docClipCallouts.show(n, point), [callout.n, calloutPoint(found, callout.side, scale)]);
            shown.add(callout.n);
          } else if (shown.has(callout.n)) {
            await page.evaluate(n => window.__docClipCallouts.hide(n), callout.n);
            shown.delete(callout.n);
          }
        } catch (error) { failure ??= `callout ${callout.n}: ${error.message}`; }
      }
      await pause(120);
    }
  })();
  return async () => { running = false; await loop; if (failure) console.warn(`WARNING ${failure}`); };
}

/** Saves what the page showed when a step failed and returns the error with the files named. */
async function failed(page, clip, work, error) {
  const shot = path.join(work, `${clip.name}.failed.png`);
  await page.screenshot({ path: shot, timeout: 10000 }).catch(() => {});
  // A target miss (StepTargetError) already names the page at that moment and what the area read.
  const wrapped = new Error(`${error.message.startsWith(`${clip.name}:`) ? '' : `${clip.name}: `}${error.message}${error.screenshot ? '' : `\n  the page after the failure: ${shot}`}`);
  wrapped.stack = `${wrapped.message}\n${error.stack.split('\n').slice(1, 4).join('\n')}`;
  return wrapped;
}

/**
 * Prepares the editor for a clip: legacy effects on the placed footage, dock ratios, the Properties tab, the
 * setup, and returns { mouse, locate, run, ctx }.
 */
export async function prepareEditor(page, clip, project, { viewport, setup = clip.setup }) {
  const { tool, clipId } = project;
  if (clipId) {
    for (const extra of clip.effects ?? []) await tool('addEffect', { clipId, effectType: extra.effect, params: extra.params ?? {} });
    await tool('selectClips', { clipIds: [clipId] });
    await tool('setPlayhead', { time: clip.playhead ?? 1 });
  }
  const { ctx } = project;
  const mouse = await humanMouse(page, { x: viewport.width / 2, y: viewport.height / 2 }, { scale: clip.pointerScale ?? 1, locate: targetLocator(page, ctx) });
  const locate = target => mouse.locate(target);
  const run = stepRunner(page, { mouse, ctx });
  if (clip.dock) await runSetup(page, ctx, [{ dock: clip.dock }]);
  // Setup entries run one by one through the step runner, so pointer steps in a setup work too.
  await within(setupLimit(clip, setup), 'the setup', async () => { for (const entry of setup ?? []) await run(entry); });
  // Properties: a tab name, true (Effects) or false; recipes without a setup show Effects (the effect clips' view).
  const properties = clip.properties ?? (setup?.length ? false : 'Effects');
  if (properties) await runSetup(page, ctx, [{ properties: properties === true ? 'Effects' : properties }]);
  if (clipId && clip.playhead !== undefined) await tool('setPlayhead', { time: clip.playhead });
  return { mouse, locate, run, ctx };
}

export async function operationClip(page, clip, { work, out, viewport, project }) {
  let editor;
  try {
    editor = await prepareEditor(page, clip, project, { viewport });
    // A setup that ends in another window (a step with "popup": the Score, the Piano Roll) records that window:
    // pointer, frame, callouts and screencast move there; editor steps still run in the editor.
    const main = page;
    if (editor.ctx.page && editor.ctx.page !== main) {
      page = editor.ctx.page;
      // Chrome only paints (and screencasts) the window in front.
      await page.bringToFront();
      const size = page.viewportSize() ?? await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
      viewport = { width: size.width, height: size.height };
      const mouse = await humanMouse(page, { x: viewport.width / 2, y: viewport.height / 2 }, { scale: clip.pointerScale ?? 1, locate: targetLocator(page, editor.ctx) });
      editor = { ...editor, mouse, locate: target => mouse.locate(target), run: stepRunner(page, { mouse, ctx: editor.ctx }) };
      console.log(`${clip.name}: recording the window the setup opened (${page.url().replace(/^https?:\/\/[^/]+/, '')}, ${viewport.width}x${viewport.height})`);
    }
    const { mouse, locate, run } = editor;
    await page.mouse.move(viewport.width / 2, viewport.height - 4);
    await pause(clip.settle ?? 2500);
    // A popup has no dock groups: without frame or panels it is recorded whole.
    const crop = await frameBox(page, page === main || clip.frame || clip.panels ? clip : { ...clip, frame: ['window'] }, locate);
    // The recording starts once no loading text ("Building thumbnails", "Waiting for preview", …) shows in its frame.
    await waitLoaded(page, clip, crop);
    await mouse.glide(clip.start ? await locate(clip.start) : { x: (crop.left + crop.right) / 2, y: (crop.top + crop.bottom) / 2 }, { ms: 1 });
    await pause(800);

    // Screencast: a frame whenever the page changes, with its time; encodeRecording evens them out. A popup window
    // sends Chrome's screencast only a few frames, so it is captured by screenshots in a loop instead (as fast as
    // the page gives them, about 10–20 a second); "capture": "screencast" | "screenshots" picks one.
    const capture = clip.capture ?? (page === main ? 'screencast' : 'screenshots');
    const frames = [];
    const frameDir = path.join(work, `${clip.name}.frames`);
    fs.rmSync(frameDir, { recursive: true, force: true });
    fs.mkdirSync(frameDir, { recursive: true });
    const frameFile = () => path.join(frameDir, `${String(frames.length).padStart(5, '0')}.jpg`);
    let cdp, capturing = true, shooting;
    if (capture === 'screenshots') {
      shooting = (async () => {
        while (capturing) {
          const time = Date.now() / 1000, file = frameFile();
          const data = await page.screenshot({ type: 'jpeg', quality: clip.jpegQuality ?? 88, timeout: 10000 }).catch(() => undefined);
          if (data && capturing) { fs.writeFileSync(file, data); frames.push({ file, time }); }
        }
      })();
    } else {
      cdp = await page.context().newCDPSession(page);
      cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
        const file = frameFile();
        fs.writeFileSync(file, Buffer.from(data, 'base64'));
        frames.push({ file, time: metadata.timestamp });
        cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
      });
      await cdp.send('Page.startScreencast', { format: 'jpeg', quality: clip.jpegQuality ?? 88, everyNthFrame: 1 });
    }
    const recordingStart = Date.now();
    const stopCallouts = runCallouts(page, clip.callouts, { locate, scale: clip.pointerScale ?? 1, start: recordingStart });
    await pause(400);
    try {
      for (const [index, step] of (clip.steps ?? []).entries()) {
        await within(step.timeoutMs ?? (step.tool ? 300000 : 60000), `step ${index + 1} ${JSON.stringify(step).slice(0, 80)}`, () => run(step));
      }
    } finally {
      await stopCallouts();
    }
    const end = Date.now() / 1000;
    capturing = false;
    if (cdp) await cdp.send('Page.stopScreencast');
    else await shooting;
    const moves = await mouse.moveStats();
    if (frames.length < 10) throw new Error(`only ${frames.length} ${capture} frames (a still page sends no screencast; a popup window needs "capture": "screenshots")`);
    const gaps = frames.slice(1).map((frame, index) => frame.time - frames[index].time).toSorted((a, b) => a - b);
    console.log(`${clip.name}: ${frames.length} ${capture} frames, median gap ${(gaps[gaps.length >> 1] * 1000).toFixed(0)} ms, `
      + `90th percentile ${(gaps[Math.floor(gaps.length * 0.9)] * 1000).toFixed(0)} ms (a still page sends none); pointer moves ${JSON.stringify(moves)}`);
    // A busy machine shows as long gaps: the clip then stutters where the page changes (pointer, playback).
    // A still page sends no frames, so long gaps alone are normal; a slow median means even moving parts were slow.
    const median = gaps[gaps.length >> 1] ?? 0;
    if (capture === 'screencast' && median > 0.06) console.warn(`${clip.name}: WARNING median frame gap ${(median * 1000).toFixed(0)} ms (over 60 ms): the clip may stutter; record it again when fewer browsers run.`);
    if (moves.foreign) console.warn(`${clip.name}: WARNING ${moves.foreign} pointer events did not come from the script; check the clip for hover effects.`);
    const first = probeVideo(frames[0].file), ratio = first.width / viewport.width;
    const offset = frames[0].time;
    const recording = { frames: frames.map(frame => ({ ...frame, time: frame.time - offset })), end: end - offset,
      crop: { x: Math.round(crop.left * ratio), y: Math.round(crop.top * ratio), width: Math.round((crop.right - crop.left) * ratio), height: Math.round((crop.bottom - crop.top) * ratio) } };
    // Kept with the frames, so --reencode can encode the recording again.
    fs.writeFileSync(path.join(work, `${clip.name}.recording.json`), JSON.stringify(recording));
    return encodeRecording(clip, { ...recording, workDir: work, output: path.join(out, `${clip.name}.mp4`), poster: path.join(out, `${clip.name}.webp`) });
  } catch (error) {
    throw await failed(page, clip, work, error);
  }
}

/**
 * Editor compare ("kind": "editor-compare"): the frame of the editor once with the setup without the part named
 * in `without` and once after that part ran too, as a compare pair WebP (`<name>.webp`).
 */
export async function editorCompare(page, clip, { work, out, viewport, project }) {
  try {
    if (!clip.without) throw new Error('an editor compare names the setup part its left side leaves out ("without")');
    const rest = setupWithout(clip.setup, clip.without), part = (clip.setup ?? []).filter(entry => [clip.without].flat().includes(entry.part));
    if (!part.length) throw new Error(`no setup entry has "part": "${clip.without}"`);
    const editor = await prepareEditor(page, clip, project, { viewport, setup: rest });
    await page.mouse.move(viewport.width / 2, viewport.height - 4);
    const shoot = async side => {
      await pause(clip.settle ?? 2500);
      // A still shows no pointer: the drawn one and its key caps are hidden for the screenshot.
      await page.addStyleTag({ content: '#doc-clip-pointer, #doc-clip-keys { display: none !important; }' });
      const crop = await frameBox(page, clip, editor.locate);
      await waitLoaded(page, clip, crop);
      const file = path.join(work, `${clip.name}.${side}.png`);
      await page.screenshot({ path: file, clip: { x: crop.left, y: crop.top, width: crop.right - crop.left, height: crop.bottom - crop.top } });
      return file;
    };
    const left = await shoot('without');
    await within(setupLimit(clip, part), `the part "${clip.without}"`, async () => { for (const entry of part) await editor.run(entry); });
    const right = await shoot('with');
    return exportStillPair(clip, { left, right, output: path.join(out, `${clip.name}.webp`) });
  } catch (error) {
    throw await failed(page, clip, work, error);
  }
}
