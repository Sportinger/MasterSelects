// One person types in the Text tab; after a rest the displayed preview must show what was typed.
// Compares the preview after typing with the preview after a reload (new GPU device, nothing cached), fast and slow,
// and collects GPU validation errors from the console (a destroyed or invalid texture drops whole frames). It also
// checks that a new text clip shows its text at once.
//   node scripts/check-text-preview.mjs --url http://localhost:5174 [--gpu] [--shots <folder>]
//   node scripts/check-text-preview.mjs --url https://www.masterselects.com --gpu   (production: telemetry is blocked)
// Without --gpu the picture is computed on the CPU (headless). Every browser starts muted.
import { chromium } from 'playwright';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { requireRealGpu } from './tab-checks/realGpu.mjs';

const argument = (name, fallback) => { const index = process.argv.indexOf(name); return index > 0 ? process.argv[index + 1] : fallback; };
const url = argument('--url', 'http://localhost:5174').replace(/\/$/, ''), gpu = process.argv.includes('--gpu');
const shots = argument('--shots', null), sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
if (shots) mkdirSync(shots, { recursive: true });
let failed = 0;
const check = (ok, text) => { if (!ok) failed++; console.log(`  ${ok ? 'ok ' : 'BAD'} ${text}`); };

const folder = mkdtempSync(path.join(tmpdir(), 'ms-text-preview-'));
const context = await chromium.launchPersistentContext(folder, {
  channel: 'chrome', headless: !gpu, viewport: { width: 1000, height: 640 },
  args: ['--mute-audio', '--enable-unsafe-webgpu', '--enable-features=Vulkan',
    ...(gpu ? ['--use-angle=vulkan', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'] : ['--use-webgpu-adapter=swiftshader'])],
});
// Nothing of a test run goes into the product's telemetry.
await context.route(/\/api\/(analytics|logs|diag|diagnostics?|errors?|telemetry|client-?errors?|report|beacon)/i, route => route.abort());
const page = context.pages()[0] ?? await context.newPage();
const gpuErrors = [];
page.on('console', message => {
  if (/destroyed|invalid commandbuffer|invalid texture|validation|device lost/i.test(message.text())) gpuErrors.push(message.text().slice(0, 200));
});
const store = () => page.evaluate(() => window.__timelineStoreModule.useTimelineStore.getState());

async function open(settle = true) {
  await page.goto(`${url}/editor`);
  await page.waitForFunction(() => window.__timelineStoreModule?.useTimelineStore, null, { timeout: 120_000 });
  // The editor may still restore its last browser project and replace the timeline: wait until clips stay put.
  await page.waitForSelector('.toolbar-save-status', { state: 'attached', timeout: 90_000 }).catch(() => {});
  await sleep(6000);
  for (let i = 0; i < 3; i++) await page.keyboard.press('Escape').catch(() => {});
  // Only on the first start: a probe clip added and removed after a reload would itself meet a stale preview.
  for (let probe = 0; settle && probe < 10; probe++) {
    const id = await addText('settle');
    await sleep(3000);
    const kept = (await store()).clips.some(clip => clip.id === id);
    await removeClip(id);
    if (kept) break;
    console.log('  (the editor replaced the timeline while starting; waiting)');
  }
  // A fresh profile shows "Choose project"; it only blocks pointers, the untitled browser project behind it is used.
  await page.addStyleTag({ content: '.editor-project-backdrop, .editor-project-backdrop * { display: none !important; }' });
}
const select = async (id) => {
  await page.evaluate(clipId => window.__timelineStoreModule.useTimelineStore.getState().selectClip(clipId), id);
  await page.locator('.tt-textarea').waitFor({ timeout: 20_000 });
};
const addText = (text) => page.evaluate(async (content) => {
  const timeline = window.__timelineStoreModule.useTimelineStore;
  let track = timeline.getState().tracks.find(candidate => candidate.type === 'video');
  if (!track) { timeline.getState().addTrack('video'); track = timeline.getState().tracks.find(candidate => candidate.type === 'video'); }
  await timeline.getState().addTextClip(track.id, 0, 5);
  const clip = timeline.getState().clips.at(-1);
  if (content !== null) timeline.getState().updateTextProperties(clip.id, { text: content });
  timeline.getState().setPlayheadPosition?.(1);
  return clip.id;
}, text);
const removeClip = (id) => page.evaluate(clipId => {
  const state = window.__timelineStoreModule.useTimelineStore.getState();
  if (state.removeClip) state.removeClip(clipId); else state.removeClips([clipId]);
}, id);

/** The displayed preview as pixels (a real screenshot of the preview canvas, as the person sees it). */
async function preview(name) {
  if (shots) await page.screenshot({ path: path.join(shots, `${name}.png`) });
  return (await page.locator('canvas.preview-canvas').first().screenshot()).toString('base64');
}
/** Share of pixels that differ clearly between two screenshots of the same size. */
const difference = (a, b) => page.evaluate(async ([first, second]) => {
  const pixels = async (b64) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const canvas = new OffscreenCanvas(image.width, image.height), context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, image.width, image.height).data;
  };
  const [x, y] = [await pixels(first), await pixels(second)];
  if (x.length !== y.length) return 1;
  let differing = 0, lit = 0;
  for (let i = 0; i < x.length; i += 4) {
    const bright = x[i] + x[i + 1] + x[i + 2] > 300 || y[i] + y[i + 1] + y[i + 2] > 300;
    if (bright) lit++;
    if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 90) differing++;
  }
  return lit ? differing / lit : 0;
}, [a, b]);

async function typing(label, delay) {
  console.log(`${label} (${delay} ms per key)`);
  const clipId = await addText(null);
  await select(clipId);
  const field = page.locator('.tt-textarea');
  await field.focus(); await page.keyboard.press('Control+A'); await page.keyboard.press('Backspace'); await sleep(800);
  const errorsBefore = gpuErrors.length;
  await field.pressSequentially('Hello world again', { delay });
  await sleep(3000);
  const stored = (await store()).clips.find(clip => clip.id === clipId)?.textProperties?.text;
  check(stored === 'Hello world again' && await field.inputValue() === stored, `field and store hold the typed text ("${stored}")`);
  const shown = await preview(`${label}-typed`);
  check(gpuErrors.length === errorsBefore, `no GPU validation errors while typing (${gpuErrors.slice(errorsBefore, errorsBefore + 3).join(' | ') || 'none'})`);
  await matchesReload(clipId, label, shown);
  await removeClip(clipId);
}

/** The reference: the same project after a reload draws everything anew. */
async function matchesReload(clipId, label, shown) {
  await sleep(2000);
  await open(false);
  const kept = (await store()).clips.some(clip => clip.id === clipId);
  check(kept, 'the text clip is still there after the reload (reference)');
  if (!kept) return;
  await page.evaluate(() => window.__timelineStoreModule.useTimelineStore.getState().setPlayheadPosition?.(1));
  await sleep(3000);
  const share = await difference(shown, await preview(`${label}-reloaded`));
  check(share < 0.02, `${label}: the displayed preview equals the one after a reload (${(share * 100).toFixed(1)} % of lit pixels differ)`);
}

/** A new text clip whose text is set at once shows that text (production showed an older picture here). */
async function newClip() {
  console.log('new clip');
  const clipId = await addText('Fresh words');
  await sleep(3000);
  await matchesReload(clipId, 'new-clip', await preview('new-clip'));
  await removeClip(clipId);
}

try {
  await open();
  if (gpu) console.log(`  GPU: ${await requireRealGpu(page)}`);
  await typing('fast', 45);
  await typing('slow', 150);
  await newClip();
} catch (error) {
  failed++;
  console.log(`  BAD ${error.message.split('\n')[0]}`);
  if (shots) await page.screenshot({ path: path.join(shots, 'error.png') }).catch(() => {});
} finally {
  await context.close();
  rmSync(folder, { recursive: true, force: true });
}
console.log(failed ? `${failed} checks failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
