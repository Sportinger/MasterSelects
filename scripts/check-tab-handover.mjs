#!/usr/bin/env node
// Opens one browser project in one to three tabs, mixed from two builds of the editor, the way it happens right after
// an update. Every read-only tab presses "Take over editing" in turn, then the writing tab closes.
// After each step every tab must edit or be read-only with a button, and storage must hold every accepted edit.
// `busy` is a case of its own: two tabs of the new build, one exports or hangs while the other edits or
// closes. Afterwards every tab must show and store the same clips.
//
//   node scripts/check-tab-handover.mjs --old <dist of the live version> --new <dist of this version> [--only nno,on,busy] [--cause exports,hangs] [--channel chrome]
//
// In a sequence `n` is a tab with the new build and `o` one with the old build, in opening order. Run it when
// TAB_PROTOCOL or the writer handover changes. A dist folder comes from `npx vite build --outDir <folder>`.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { chromium } from '@playwright/test';

const value = (name) => { const at = process.argv.indexOf(`--${name}`); return at < 0 ? undefined : process.argv[at + 1]; };
const dists = { o: value('old'), n: value('new') };
if (!dists.o || !dists.n) { console.error('Usage: node scripts/check-tab-handover.mjs --old <dist> --new <dist> [--only nno,on,busy]'); process.exit(2); }
for (const version of ['o', 'n']) {
  dists[version] = path.resolve(dists[version]);
  if (!existsSync(path.join(dists[version], 'index.html'))) { console.error(`No build in ${dists[version]}`); process.exit(2); }
}
const sequences = value('only')?.split(',') ?? ['n', 'nn', 'no', 'on', 'nno', 'non', 'onn', 'noo', 'ono', 'oon', 'busy'];
const BUTTON = /^(Take over editing|Enable editing)$/;
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// Like production after a deploy: one current version, the assets of both.
let current = 'n';
const server = createServer((request, response) => {
  const url = decodeURIComponent(request.url.split('?')[0]);
  if (url.startsWith('/api/')) {
    const session = url === '/api/me';
    response.writeHead(session ? 200 : 404, { 'content-type': 'application/json' });
    response.end(session ? JSON.stringify({ session: { authenticated: false }, user: null, billing: null, credits: null, entitlements: {} }) : '{}');
    return;
  }
  const candidates = [current, 'n', 'o'].map(version => path.join(dists[version], path.normalize(url)));
  const file = candidates.find(candidate => existsSync(candidate) && statSync(candidate).isFile()) ?? path.join(dists[current], 'index.html');
  response.writeHead(200, {
    'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache',
    'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'credentialless',
  });
  createReadStream(file).pipe(response);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://localhost:${server.address().port}`;
const browser = await chromium.launch({ channel: value('channel') ?? 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-webgpu-adapter=swiftshader'] });

let failures = 0;
const check = (ok, text) => { if (!ok) failures += 1; console.log(`  ${ok ? 'ok ' : 'BAD'} ${text}`); };
const endWalkthrough = (page) => page.getByRole('button', { name: 'End walkthrough' }).click({ timeout: 1000 }).catch(() => {});
const button = (page) => page.getByRole('button', { name: BUTTON }).first();

async function openTab(context, version) {
  current = version;
  const page = await context.newPage();
  // Without folder access a new project goes into browser storage.
  await page.addInitScript(() => { delete window.showDirectoryPicker; });
  await page.goto(`${origin}/editor`);
  await page.waitForSelector('.toolbar-save-status', { state: 'attached', timeout: 30_000 });
  await sleep(3500);
  await endWalkthrough(page);
  return page;
}
async function createProject(page) {
  await page.getByRole('button', { name: /New project/ }).first().click();
  await page.locator('form input').first().fill('Handover');
  await page.getByRole('button', { name: /^Continue/ }).click();
  await page.waitForSelector('.editor-project-backdrop', { state: 'detached', timeout: 20_000 });
  await sleep(2000);
  await endWalkthrough(page);
}
const clipStarts = (page) => page.evaluate(() => window.__timelineStoreModule.useTimelineStore.getState().clips.map(clip => clip.startTime).toSorted((a, b) => a - b));
/** 'edits', 'hangs' or the refusal. */
function addClip(page, start) {
  const added = page.evaluate(async (at) => {
    const timeline = window.__timelineStoreModule.useTimelineStore.getState();
    try { return await timeline.addTextClip(timeline.tracks.find(track => track.type === 'video').id, at, 3) ? 'edits' : 'refused'; }
    catch (error) { return String(error).slice(0, 80); }
  }, start);
  return Promise.race([added, sleep(6000).then(() => 'hangs')]);
}

async function runSequence(sequence, presser) {
  console.log(`${sequence}${sequence.length > 1 ? `, tab ${presser + 1} presses first` : ''}`);
  const context = await browser.newContext({ viewport: { width: 1500, height: 850 } });
  const tabs = [], accepted = [];
  let next = 5;
  const states = async (step) => {
    const seen = [];
    for (const { name, page } of tabs) {
      const start = next; next += 5;
      const result = await addClip(page, start);
      if (result === 'edits') accepted.push(start);
      seen.push({ name, state: result === 'edits' ? 'edits' : await button(page).count() ? 'read-only' : `STUCK (${result})` });
    }
    check(seen.some(tab => tab.state === 'edits') && !seen.some(tab => tab.state.startsWith('STUCK')), `${step}: ${seen.map(tab => `${tab.name} ${tab.state}`).join(', ')}`);
    await sleep(1500);
    return seen;
  };
  const press = async (page) => {
    await button(page).click({ timeout: 5000 });
    await sleep(800);
    await page.waitForFunction(() => !/Asking other tab|Reopening…|Handing over/.test(document.body.innerText), null, { timeout: 15_000 }).catch(() => {});
    await sleep(1200);
  };
  try {
    for (const [index, version] of [...sequence].entries()) {
      const page = await openTab(context, version);
      if (!index) await createProject(page);
      tabs.push({ name: `${version}${index + 1}`, page });
    }
    await states('opened');
    for (const tab of [tabs[presser], ...tabs.filter((_, index) => index !== presser)]) {
      if (!await button(tab.page).count()) continue;
      await press(tab.page);
      const seen = await states(`${tab.name} pressed`);
      check(seen.find(entry => entry.name === tab.name).state === 'edits', `${tab.name} edits after one press`);
    }
    if (tabs.length > 1) {
      let writer = 0;
      for (const [index, tab] of tabs.entries()) if (!await button(tab.page).count()) { writer = index; break; }
      const [closed] = tabs.splice(writer, 1);
      await closed.page.close();
      await sleep(2500);
      if (await button(tabs[0].page).count()) await press(tabs[0].page);
      await states(`${closed.name} closed`);
    }
    for (const { page } of tabs) { await page.close(); await sleep(800); }
    const stored = await clipStarts(await openTab(context, 'n'));
    check(stored.join() === accepted.toSorted((a, b) => a - b).join(), `stored ${stored.length} of ${accepted.length} edits`);
  } catch (error) { check(false, String(error).slice(0, 300)); }
  await context.close();
}

const BUSY = {
  /** The tab exports. */
  exports: (page, ms) => page.evaluate(async (time) => {
    const timeline = window.__timelineStoreModule.useTimelineStore.getState();
    timeline.startExport(0, 1);
    await new Promise(resolve => setTimeout(resolve, time));
    timeline.endExport();
  }, ms),
  /** The page stands still with its timers and messages: a large import, a rebuilt GPU pipeline, a sleeping computer. */
  hangs: (page, ms) => page.evaluate((time) => { const end = performance.now() + time; while (performance.now() < end); }, ms),
};
/** One tab cannot take edits for a while. The other one edits before, during and right after it, or closes meanwhile. */
async function runBusy(index, cause, closes) {
  console.log(`busy, tab ${index + 1} ${cause}${closes ? ', the other tab edits and closes meanwhile' : ' while the other tab edits'}`);
  const context = await browser.newContext({ viewport: { width: 1500, height: 850 } });
  try {
    const first = await openTab(context, 'n');
    await createProject(first);
    let tabs = [first, await openTab(context, 'n')];
    const busy = tabs[index], editing = tabs[1 - index], expected = [], errors = [];
    for (const page of tabs) page.on('pageerror', error => errors.push(String(error).slice(0, 160)));
    const add = async (page, start) => { const result = await addClip(page, start); if (result === 'edits') expected.push(start); else check(false, `edit at ${start}: ${result}`); };
    const same = async (step) => {
      await sleep(1500);
      const want = expected.toSorted((a, b) => a - b).join(), seen = await Promise.all(tabs.map(clipStarts));
      check(seen.every(starts => starts.join() === want), `${step}: ${expected.length} clips expected, tabs show ${seen.map(starts => starts.length).join(' and ')}`);
    };
    await add(busy, 0); await add(editing, 5); await same('both edit');
    let done = false, start = 10;
    const ended = BUSY[cause](busy, closes ? 8000 : cause === 'hangs' ? 10_000 : 2500).then(() => { done = true; });
    await sleep(200);
    // The first edit after the busy time must arrive before that tab looks again by itself.
    for (let more = 5; more > 0; start += 5) {
      if (done || closes) more -= 1;
      await add(editing, start);
      if (cause === 'hangs' && !done) await sleep(200);
    }
    if (closes) { await sleep(500); await editing.close(); tabs = [busy]; }
    await ended;
    if (closes) await sleep(4000);
    await same('afterwards');
    for (const page of tabs) { await add(page, start); start += 5; }
    await same('edited again');
    check(!errors.length, `no page errors${errors.length ? `: ${[...new Set(errors)].join(' | ')}` : ''}`);
    for (const page of tabs) { await page.close(); await sleep(800); }
    const stored = await clipStarts(await openTab(context, 'n'));
    check(stored.join() === expected.toSorted((a, b) => a - b).join(), `stored ${stored.length} of ${expected.length} edits`);
  } catch (error) { check(false, String(error).slice(0, 300)); }
  await context.close();
}
async function runBusyCases() {
  for (const cause of value('cause')?.split(',') ?? Object.keys(BUSY)) for (const index of [0, 1]) { await runBusy(index, cause, false); await runBusy(index, cause, true); }
}

for (const sequence of sequences) if (sequence === 'busy') await runBusyCases(); else for (let presser = sequence.length > 1 ? 1 : 0; presser < sequence.length; presser += 1) await runSequence(sequence, presser);
await browser.close();
server.close();
console.log(failures ? `${failures} checks failed` : 'Every tab stayed usable and nothing was lost');
process.exit(failures ? 1 : 0);
