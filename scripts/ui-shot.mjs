// Editor pictures for the docs from a shot list: a fresh throwaway project, steps up to the state the
// picture shows, then a crop and numbered callouts. One recipe per picture, one list per page.
//
//   node scripts/ui-shot.mjs scripts/ui-shots/<page>.json [--only <name>[,<name>...]] [--out <folder>]
//       [--url http://localhost:5196] [--list]
//
// The list is { "out": "docs/Features/assets/<folder>", "shots": [shot, ...] }; a shot:
//   name      file name (<out>/<name>.webp); file: a repository path instead
//   viewport  { width, height } CSS px of the editor (default 1600 × 1000); scale: device px per CSS px (default 2)
//   project   the project name in the title bar (default "My project")
//   projects  ["Stage Lights", "Interview"]: make these projects, then start at "Choose project" with them as
//             recent projects and none open (no media then: steps open or create a project themselves)
//   media     test media imported first (tests/browser/effect-lab footage or images, by file name)
//   mediaMadeBy  the repository script that makes this shot's media when the files are not kept in the repository
//             (large codec samples); the shot stops with that command while they are missing
//   loading   false: take the picture even while it shows a loading text (default: wait for "Building thumbnails",
//             "Waiting for preview", "Loading…" in the crop to go, up to loadingTimeout ms, 30000, else stop)
//   chromeArgs extra Chrome switches for this shot (or the whole list), e.g. a fake camera:
//             ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"]
//   init      JS (a string or a list) run in the page before the editor loads, e.g. a browser without WebGPU:
//             "Object.defineProperty(Navigator.prototype, 'gpu', { configurable: true, get: () => undefined })"
//             (the docs browser itself keeps its GPU check; only this shot's page loses navigator.gpu)
//   steps     what happens before the picture, in order: the steps of scripts/docShotSteps.mjs (place media on
//             the timeline, editor tools, stores, panels, dock, menus, click/rightclick/hover/drag/type/key,
//             wait for a text). Waits go on visible text, not fixed pauses.
//   crop      what the picture holds: a target ("panel:Export", "dialog", "menu", "css:.x", "Preview"), a list of
//             targets (their union) or "window" (default). pad: CSS px around it (default 0). The crop stays
//             inside the window and grows so every callout keeps its full arrow.
//   gutter    CSS px of plain margin added left of the crop in the colour of the crop's edge, where the
//             numbers sit without covering a control (as in the Export panel picture)
//   marks     numbered callouts, in order: a target or { target, from: left|right|above|below, reach, label, nth };
//             without `from`, a number goes left, or to the first side with room inside the window.
//             Targets are the step targets (visible text, aria:, css:, role:, tab:, row:, preview:x,y, @x,y, …)
//             plus "crop:<x>,<y>" (0–1 of the picture). label goes into the caption ("1 — label.").
//   layout    "full" (docs column, default), "float" (beside text) or "detail" (narrow, at most 27rem): sizes
//             the numbers and sets the figure class
//   park      false keeps the pointer where the last step left it (a hover state); default: moved off the page
//             area unless the last pointer step was hover/move
//   settle    ms to let the page settle after the steps (default 600)
//   maxBytes  WebP budget (default 200000); maxWidth px (default 1600)
//   alt, caption   printed into the figure (caption default: the mark labels)
// A step or mark that finds nothing stops that shot with a screenshot of the page and the text of the area
// searched (in the run folder); a picture is never written without its numbers. Other shots of the list go on;
// the exit code says whether all made it. Each written picture is recorded in scripts/docs-media-manifest.json
// (kind "ui"; node scripts/docs-media.mjs --kinds ui makes them again).
// Runs in its own window-less, muted real-GPU Chrome (scripts/docShotBrowser.mjs), one fresh browser context
// per shot; any number of runs can work side by side. Needs a Vite of this checkout (--url).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchDocShotBrowser } from './docShotBrowser.mjs';
import { calloutCentre, calloutOverlay, cropWithCallouts, docsFigure } from './docShotFigure.mjs';
import { encodeDocShotWebp } from './docShotWebp.mjs';
import { docLogicalPath, docOutput, docShotSettings } from './docShotSettings.mjs';
import { locate, openProject, prepareContext, runSteps, StepTargetError, waitLoaded } from './docShotSteps.mjs';
// Timeline and canvas targets (clip:, track:, ruler@, keyframe:, node:, …) register themselves on import.
import './docShotCanvasTargets.mjs';
import { recordShotList, uiShotOutput, uiShotProblems, unmadeMediaProblems } from './docsMediaRecipes.mjs';

const args = process.argv.slice(2);
const valued = ['--only', '--url', '--out'];
const option = (name, fallback) => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : fallback; };
const shotFile = args.find((arg, index) => !arg.startsWith('--') && !valued.includes(args[index - 1]));
if (!shotFile) throw new Error('Name a shot list, e.g. scripts/ui-shots/export.json');
const list = JSON.parse(fs.readFileSync(shotFile, 'utf8'));
const only = option('--only')?.split(',').map((name) => name.trim()).filter(Boolean);
const listed = (list.shots ?? []).filter((shot) => !only || only.includes(shot.name));
// A blocked shot ("blocked": "<reason>") waits for a product fix: named here, taken only with --include-blocked.
const includeBlocked = process.argv.includes('--include-blocked');
const blockedOf = (shot) => shot.blocked ?? list.blocked;
for (const shot of listed.filter((entry) => blockedOf(entry) !== undefined)) {
  console.log(`blocked  ${shot.name}: ${blockedOf(shot)}${includeBlocked ? ' (taken anyway: --include-blocked)' : ' (skipped; --include-blocked takes it anyway)'}`);
}
const shots = listed.filter((shot) => includeBlocked || blockedOf(shot) === undefined);
const unknown = (only ?? []).filter((name) => !listed.some((shot) => shot.name === name));
if (unknown.length || !shots.length) throw new Error(`No shot named ${unknown.join(', ') || only} in ${shotFile}`);
// A typo in a recipe (a mark side, a field name) stops the run here, not after minutes of steps.
// Media a shot makes on demand ("mediaMadeBy") must be there before the browser starts.
const problems = shots.flatMap((shot) => [...uiShotProblems(shot), ...unmadeMediaProblems(shot)]);
if (problems.length) {
  for (const problem of problems) console.error(`recipe  ${problem}`);
  console.error(`${shotFile}: ${problems.length} recipe problem${problems.length === 1 ? '' : 's'}; nothing was taken`);
  process.exit(2);
}
if (args.includes('--list')) {
  for (const shot of shots) console.log(`${shot.name} → ${uiShotOutput(list, shot)}`);
  process.exit(0);
}
const url = option('--url', process.env.DOCS_MEDIA_URL ?? 'http://localhost:5196').replace(/\/$/, '');
const outDir = option('--out') ? path.resolve(option('--out')) : undefined;
const settings = docShotSettings();
const DEFAULT_VIEWPORT = { width: 1600, height: 1000 };
const viewportOf = (shot) => ({ ...DEFAULT_VIEWPORT, ...(shot.viewport ?? {}) });

/** The union of boxes, padded and kept inside the window. */
function unionBox(boxes, pad, viewport) {
  return { left: Math.max(0, Math.min(...boxes.map((box) => box.left)) - pad), top: Math.max(0, Math.min(...boxes.map((box) => box.top)) - pad),
    right: Math.min(viewport.width, Math.max(...boxes.map((box) => box.right)) + pad), bottom: Math.min(viewport.height, Math.max(...boxes.map((box) => box.bottom)) + pad) };
}

/** The picture as the docs page shows it (numbers on top, at the column width), as a PNG to look at. */
const CHECK_DIR = path.join(process.env.DOCS_SHOT_TMP || `/tmp/docs-shot-${process.env.USER ?? 'user'}`, 'ui-shot-check');
async function checkPicture(context, { name, webp, svg, layout }) {
  const width = { full: 720, float: 418, detail: 432 }[layout] ?? 720;
  const page = await context.newPage();
  try {
    await page.setViewportSize({ width: width + 40, height: 400 });
    await page.setContent(`<!doctype html><style>body{margin:20px;background:#1b1b1d}.stage{position:relative;width:${width}px}img{display:block;width:100%}
      svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}.docs-shot-arrow{fill:none;stroke:#ffd54a;stroke-width:4;filter:drop-shadow(0 1px 2px #000)}
      .docs-shot-number{fill:#ffd54a;stroke:#161616;stroke-width:2}.docs-shot-number-text{fill:#111;font:700 22px system-ui,sans-serif;text-anchor:middle;dominant-baseline:central}</style>
      <div class="stage"><img src="data:image/webp;base64,${webp.toString('base64')}">${svg}</div>`);
    await page.locator('img').evaluate((image) => image.decode());
    fs.mkdirSync(CHECK_DIR, { recursive: true });
    const file = path.join(CHECK_DIR, `${name}.png`);
    await page.locator('.stage').screenshot({ path: file });
    return file;
  } finally {
    await page.close();
  }
}

// Extra Chrome switches of a list or shot (fake camera, tab capture); never ones that undo the docs browser's rules.
const chromeArgs = (shot) => {
  const args = [...(list.chromeArgs ?? []), ...(shot.chromeArgs ?? [])];
  const refused = args.filter((arg) => /^--(no-)?(mute-audio|headless|user-data-dir|remote-debugging|disable-gpu|use-gl|use-angle|ozone)/.test(arg));
  if (refused.length) throw new Error(`${shot.name}: chromeArgs may not change ${refused.join(' ')} (the docs browser sets those)`);
  return args;
};
const markOf = (mark) => (typeof mark === 'string' ? { target: mark } : mark);

async function shoot(browser, shot, failDir) {
  const windowSize = viewportOf(shot);
  const context = await browser.newContext({ viewport: windowSize, deviceScaleFactor: shot.scale ?? 2, acceptDownloads: true, locale: 'en-US', timezoneId: 'Europe/Berlin' });
  try {
    await prepareContext(context, 'Projects');
    // Page code that runs before the editor loads (e.g. a browser without WebGPU for its notice).
    for (const content of [shot.init ?? []].flat()) await context.addInitScript({ content });
    const editor = await context.newPage();
    const errors = [];
    editor.on('pageerror', (error) => errors.push(error.message));
    // Lines the recipe's page code or the docs hooks log with "[docShot]" belong to the run's output.
    const relay = (message) => { if (message.text().startsWith('[docShot]')) console.log(`  ${shot.name}: ${message.text()}`); };
    editor.on('console', relay);
    context.on('page', (popup) => popup.on('console', relay));
    const ctx = await openProject(editor, { url, name: shot.name, project: shot.project, projects: shot.projects, media: shot.media ?? [], theme: settings.theme, failDir });
    ctx.onPage = (page) => page.on('console', relay); // a peer's window (its own context)
    // Without WebGPU the editor shows a notice and no preview: never a picture of that by accident.
    if (!shot.init) {
      const lost = await editor.evaluate(() => /WebGPU (failed|unavailable|is not working)/.test(document.body.innerText));
      if (lost) throw Object.assign(new Error('the editor reports "WebGPU failed" in this browser'), { gpuLost: true });
    }
    // The steps may end in a window the editor opened (Piano Roll, Score): the picture is taken there.
    const page = await runSteps(editor, shot.steps ?? [], ctx);
    const viewport = page === editor ? windowSize : page.viewportSize() ?? windowSize;
    const pointerSteps = (shot.steps ?? []).filter((step) => ['click', 'dblclick', 'rightclick', 'hover', 'move', 'drag', 'menu', 'fill'].some((key) => key in step));
    const lastPointer = pointerSteps.at(-1);
    if (shot.park !== false && !(lastPointer && ('hover' in lastPointer || 'move' in lastPointer))) await page.mouse.move(viewport.width - 2, viewport.height - 2);
    await page.waitForTimeout(shot.settle ?? 600);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

    // The crop: the union of its targets (or the window).
    const cropTargets = [shot.crop ?? 'window'].flat();
    const cropBoxes = [];
    for (const target of cropTargets) cropBoxes.push(await locate(page, target, ctx));
    let crop = unionBox(cropBoxes, shot.pad ?? 0, viewport);
    if (shot.gutter) crop.left = Math.max(0, crop.left - shot.gutter);
    await waitLoaded(page, shot, crop);

    // The callouts: every target must be found, or the shot stops.
    const marks = (shot.marks ?? []).map(markOf);
    const boxes = [];
    for (const mark of marks) {
      const relative = /^crop:([\d.]+),([\d.]+)$/.exec(mark.target);
      if (relative) {
        const x = crop.left + Number(relative[1]) * (crop.right - crop.left), y = crop.top + Number(relative[2]) * (crop.bottom - crop.top);
        boxes.push({ left: x, right: x, top: y, bottom: y });
      } else {
        // Among several matches, the one inside the picture wins (a "Video" header of the panel, not the timeline's).
        boxes.push(await locate(page, mark.target, ctx, { nth: mark.nth, within: crop }));
      }
    }
    // A number with no side given goes left; where the window ends there, it takes the first side with room.
    const bounds = { left: 0, top: 0, right: viewport.width, bottom: viewport.height };
    marks.forEach((mark, index) => {
      if (mark.from) return;
      const fits = (from) => {
        const centre = calloutCentre(shot.layout ?? 'full', crop.right - crop.left, boxes[index], { ...mark, from });
        return centre.x - centre.margin >= bounds.left && centre.x + centre.margin <= bounds.right && centre.y - centre.margin >= bounds.top && centre.y + centre.margin <= bounds.bottom;
      };
      marks[index] = { ...mark, from: ['left', 'right', 'below', 'above'].find(fits) ?? 'left' };
    });
    if (marks.length) {
      crop = cropWithCallouts({ layout: shot.layout ?? 'full', crop, boxes, marks, bounds });
    }
    if (shot.gutter) {
      // A plain margin in the colour of the crop's edge: the numbers sit here, never on a control.
      const edge = cropBoxes.reduce((first, box) => (box.left < first.left ? box : first));
      await page.evaluate(({ crop, edge }) => {
        let element = document.elementFromPoint(edge.left + 2, (edge.top + edge.bottom) / 2), background = 'transparent';
        for (; element && /rgba\(0, 0, 0, 0\)|transparent/.test(background); element = element.parentElement) background = getComputedStyle(element).backgroundColor;
        const cover = document.createElement('div');
        Object.assign(cover.style, { position: 'fixed', left: `${crop.left}px`, top: `${crop.top}px`, width: `${Math.max(0, edge.left - crop.left)}px`,
          height: `${crop.bottom - crop.top}px`, background, zIndex: '2147483647', pointerEvents: 'none' });
        document.body.append(cover);
      }, { crop, edge });
    }
    const clip = { x: crop.left, y: crop.top, width: crop.right - crop.left, height: crop.bottom - crop.top };
    if (clip.width < 8 || clip.height < 8) throw new StepTargetError(`${shot.name}: the crop is empty (${JSON.stringify(clip)})`);
    const png = await page.screenshot({ type: 'png', clip });
    const encoded = await encodeDocShotWebp(page, png, { maxBytes: shot.maxBytes ?? 200000, maxPixelWidth: shot.maxWidth ?? 1600 });
    const file = outDir ? path.join(outDir, `${shot.name}.webp`) : docOutput(uiShotOutput(list, shot));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, encoded.buffer);
    recordShotList('ui', shotFile, [shot.name], { written: file });
    const labels = marks.map((mark, index) => `${index + 1} — ${mark.label ?? mark.target}.`);
    const layout = shot.layout ?? 'full';
    const classes = [layout === 'float' ? 'docs-shot--float-right' : layout === 'detail' ? 'docs-shot--detail' : '', shot.classes ?? ''].filter(Boolean).join(' ');
    const figure = docsFigure({ file: docLogicalPath(file), alt: shot.alt ?? shot.name, caption: shot.caption ?? labels.join(' '), classes,
      svg: marks.length ? calloutOverlay({ name: shot.name, layout, crop, boxes, marks }) : '' });
    const check = await checkPicture(context, { name: shot.name, webp: encoded.buffer, svg: marks.length ? calloutOverlay({ name: shot.name, layout, crop, boxes, marks }) : '', layout });
    const pageErrors = [...new Set(errors)];
    console.log(`\n${path.relative(process.cwd(), file)}: ${encoded.width}x${encoded.height}, ${encoded.size} bytes`
      + `${pageErrors.length ? `, page errors: ${pageErrors.slice(0, 3).join(' | ')}` : ''}\ncheck (with the numbers, as the docs show it): ${check}\n`);
    console.log(figure);
    return file;
  } finally {
    await context.close().catch(() => {});
  }
}

// A fresh browser per shot: in a long-lived browser, WebGPU of a later context sometimes fails to start ("WebGPU
// unavailable … failed", no preview). Each launch checks the GPU again; one browser at a time per run.
const failDir = path.join(process.env.DOCS_SHOT_TMP ?? path.join('/tmp', `docs-shot-${os.userInfo().username}`), `ui-shot-failed-${process.pid}`);
const failures = [];
for (const shot of shots) {
  let docBrowser;
  try {
    for (let attempt = 1; ; attempt += 1) {
      docBrowser = await launchDocShotBrowser({ name: 'ui-shot', window: viewportOf(shot), args: chromeArgs(shot) });
      try {
        await shoot(docBrowser.browser, shot, failDir);
        break;
      } catch (error) {
        if (!error.gpuLost || attempt >= 3) throw error;
        console.warn(`${shot.name}: ${error.message}; trying again in a fresh browser (${attempt + 1} of 3)`);
        await docBrowser.close();
        docBrowser = undefined;
      }
    }
  } catch (error) {
    failures.push(shot.name);
    console.error(`\nFAILED ${shot.name}: ${error.message}\n`);
  } finally {
    await docBrowser?.close();
  }
}
if (failures.length) {
  console.error(`${failures.length} of ${shots.length} shots failed: ${failures.join(', ')}${fs.existsSync(failDir) ? ` (screenshots in ${failDir})` : ''}`);
  process.exitCode = 1;
}
