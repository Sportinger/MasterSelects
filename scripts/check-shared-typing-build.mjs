// Typing together against a built deployment (e.g. cloud-preview with the part `text` on), as people do it: real
// accounts, the sharing dialog, the Text tab and the keyboard. It needs no dev server and imports no editor module.
//   node scripts/check-shared-typing-build.mjs --url https://<alias>.masterselects.pages.dev --accounts <file>
//     [--prod-accounts <file>] [--prod-url https://www.masterselects.com]
//     [--cases lazy,together,caret,undo,reload,upgrade,production] [--shots <folder>] [--gpu [--windowless]]
// --gpu: the real graphics card (the script stops if WebGPU runs in software). --windowless (with --gpu): each Chrome
// runs under `gamescope --backend headless`, so no window opens on the desktop, and takes a free Raster slot
// docs-gpu-1 … docs-gpu-4 for as long as it is open (at most four test browsers on the machine at once).
// --accounts: two ordinary accounts of that deployment, outside the repository, as for check-cloud-storage.mjs:
// [{ "link": "<sign-in link>" }, …] or [{ "cookies": […] }, …]. A link works once; the script then keeps the session
// in the file (mode 600). Shred the file after the run. Against a local build with scripts/collab-room-dev.mjs behind
// it: [{ "testUser": "ann" }, { "testUser": "ben" }] (the room's test cookie, the account answered in the browser).
// --prod-accounts: one account of the production site, for `production` (skipped without it).
// What the page shows is read from the page: the share chip (Connected, edits waiting, Reload needed), the Text tab,
// the hint "Typing together is not on in this project yet", the collab messages, the carets and the preview canvas.
// The room's rules show in the Text tab of a person whose editor has the part `text`: with the earlier rules the hint
// stands under the field, with the text rules it does not (the `hello` often never reaches the socket: a device can
// order the room itself, so the wire is no reliable witness). Clips are added, selected and read
// through the timeline store the build itself exposes (`window.__timelineStoreModule`), like check-cloud-storage.mjs.
// lazy: Yjs is loaded only for a room with the text rules. together: both type at once, both texts stay, each sees
// the other's caret with the name, nobody reads "changed a value you had just set", both previews show the same.
// caret: the own caret stays on its letters. undo: Ctrl+Z takes back only the own typing. reload: the text survives.
// upgrade: a room shared while the part was off (this person's /api/collab/status leaves `text` out) keeps
// "the later text wins" while a person who only joined it opens it here; its sharer moves it to the text rules when
// she opens it with the part on, and the other person gets the Reload note and keeps a waiting edit.
// production: a room shared on the production site, opened here through its invitation, does not move.
// Every browser starts muted; telemetry of the tested deployment is blocked. Pictures go to --shots.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { requireRealGpu } from './tab-checks/realGpu.mjs';

const argument = (name) => { const at = process.argv.indexOf(`--${name}`); return at < 0 ? undefined : process.argv[at + 1]; };
const flag = (name) => process.argv.includes(`--${name}`);
const url = argument('url')?.replace(/\/$/, ''), accountsFile = argument('accounts'), gpu = flag('gpu'), windowless = gpu && flag('windowless');
const prodUrl = (argument('prod-url') ?? 'https://www.masterselects.com').replace(/\/$/, ''), prodAccountsFile = argument('prod-accounts');
const cases = new Set((argument('cases') ?? 'lazy,together,caret,undo,reload,upgrade,production').split(','));
const shots = argument('shots') ?? '/var/tmp/ms-shared-typing-build-shots';
if (!url || !accountsFile) { console.error('Usage: see the first lines of this file'); process.exit(2); }
mkdirSync(shots, { recursive: true });
const accounts = JSON.parse(readFileSync(accountsFile, 'utf8'));
const prodAccounts = prodAccountsFile ? JSON.parse(readFileSync(prodAccountsFile, 'utf8')) : null;
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
let failed = 0, shot = 0;
const check = (ok, text) => { if (!ok) failed += 1; console.log(`  ${ok ? 'ok ' : 'BAD'} ${text}`); return ok; };
const until = async (text, test, ms = 60_000) => {
  const start = Date.now();
  while (!await test().catch(() => false)) { if (Date.now() - start > ms) throw new Error(`${text}: not within ${ms / 1000} s`); await sleep(200); }
};
const picture = async (who, name) => {
  const file = path.join(shots, `${String(++shot).padStart(2, '0')}-${name}.png`);
  await who.page.screenshot({ path: file, timeout: 90_000 }).then(() => console.log(`  picture ${file}`), error => console.log(`  picture MISSING ${name}: ${String(error).split('\n')[0]}`));
};
const TELEMETRY = /\/api\/(analytics|logs|visits|diag|diagnostics?|errors?|telemetry|client-?errors?|report|beacon)(\/|\?|$)/i;

const closers = [], folders = [], everyone = [];
/** Closes a person's browser (its page errors stay counted at the end). */
const leave = (who) => who.close();
const CHROME_FLAGS = ['--mute-audio', '--enable-unsafe-webgpu', '--disable-features=WebRtcHideLocalIpsWithMdns', '--no-first-run', '--no-default-browser-check'];
/** A free Raster slot docs-gpu-N (exit code 2: taken); waits while all four are taken. */
async function takeSlot(name) {
  for (let round = 0; round < 600; round += 1) {
    for (let slot = 1; slot <= 4; slot += 1) {
      try { execFileSync('raster', ['claim', `docs-gpu-${slot}`, '--note', `check-shared-typing-build: ${name}`], { stdio: 'ignore' }); return `docs-gpu-${slot}`; } catch (error) { if (error.status !== 2) throw error; }
    }
    if (round === 0) console.log(`  (${name}: all four docs-gpu slots are taken; waiting)`);
    await sleep(5000);
  }
  throw new Error('No docs-gpu slot became free within 50 minutes');
}
/** Chrome on the real graphics card without a window: under gamescope's headless backend, driven over CDP. */
async function windowlessBrowser(folder, name) {
  const slot = await takeSlot(name);
  const child = spawn('nice', ['-n', '19', 'gamescope', '--backend', 'headless', '-W', '1000', '-H', '700', '--', 'google-chrome-stable',
    `--user-data-dir=${folder}`, '--remote-debugging-port=0', '--ozone-platform=x11', '--use-gl=angle', '--use-angle=vulkan',
    '--enable-features=Vulkan,DefaultANGLEVulkan,VulkanFromANGLE', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding',
    '--window-size=1000,700', ...CHROME_FLAGS, 'about:blank'], { detached: true, stdio: 'ignore' });
  const stop = () => { try { process.kill(-child.pid, 'SIGTERM'); } catch { /* already gone */ } try { execFileSync('raster', ['release', slot], { stdio: 'ignore' }); } catch { /* released */ } };
  try {
    const portFile = path.join(folder, 'DevToolsActivePort');
    await until(`${name}'s Chrome under gamescope starts`, async () => existsSync(portFile) && readFileSync(portFile, 'utf8').split('\n')[0].trim() !== '', 60_000);
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${readFileSync(portFile, 'utf8').split('\n')[0].trim()}`);
    return { context: browser.contexts()[0], close: async () => { await browser.close().catch(() => {}); stop(); } };
  } catch (error) { stop(); throw error; }
}
/** One person in a browser profile of its own, signed in with `login` on `origin`. `withoutText`: the server's parts reach it without `text`. */
async function person(name, login, { origin = url, file = accountsFile, list = accounts, withoutText = false } = {}) {
  const folder = mkdtempSync(path.join(tmpdir(), 'ms-typing-build-')); folders.push(folder);
  const browser = windowless ? await windowlessBrowser(folder, name) : await (async () => {
    const context = await chromium.launchPersistentContext(folder, { channel: 'chrome', headless: !gpu, viewport: { width: 1000, height: 640 },
      args: [...CHROME_FLAGS, '--enable-features=Vulkan', ...(gpu ? ['--use-angle=vulkan', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'] : ['--use-webgpu-adapter=swiftshader'])] });
    return { context, close: () => context.close().catch(() => {}) };
  })();
  const { context } = browser; closers.push(browser.close);
  await context.route(TELEMETRY, route => route.fulfill({ status: 204, body: '' }));
  context.withoutText = withoutText;
  await context.route('**/api/collab/status', async route => {
    if (!context.withoutText) return route.fallback();
    const response = await route.fetch(), body = await response.json();
    return route.fulfill({ response, json: { ...body, features: (body.features ?? []).filter(part => part !== 'text') } });
  });
  await context.addInitScript(() => {
    delete window.showDirectoryPicker;
    // Past the default 250 entries a later chunk (Yjs) would not be listed for `lazy`.
    performance.setResourceTimingBufferSize(100_000);
    localStorage.setItem('ms.announcement.sharing', '1');
    // Every collab message the page shows, also those that vanish again before a check looks.
    window.__messagesSeen = [];
    new MutationObserver(() => {
      for (const element of document.querySelectorAll('.collab-message')) {
        const text = element.textContent.trim(); if (text && !window.__messagesSeen.includes(text)) window.__messagesSeen.push(text);
      }
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });
  const page = context.pages()[0] ?? await context.newPage();
  if (windowless) await page.setViewportSize({ width: 1000, height: 640 });
  const who = { name, page, context, origin, close: browser.close, problems: [] }; everyone.push(who);
  page.on('pageerror', error => who.problems.push(String(error).slice(0, 300)));
  if (login.testUser) {
    await context.addCookies([{ name: 'collab-test-user', value: login.testUser, url: origin }]);
    const plan = { id: 'free', label: 'Free', monthlyCredits: 0 };
    await context.route('**/api/me', route => route.fulfill({ json: { session: { authenticated: true, provider: 'dev' }, user: { id: login.testUser, email: `${login.testUser}@test.invalid` }, billing: plan, plan: 'free', creditBalance: 0, entitlements: {} } }));
    await context.route('**/api/billing/summary', route => route.fulfill({ json: { creditBalance: 0, creditMeterReference: 0, entitlements: {}, hostedAIEnabled: false, plan, recentCredits: [], subscription: null, user: null } }));
  } else if (!login.cookies) {
    if (new URL(login.link).origin !== origin) throw new Error(`The sign-in link of ${name} belongs to another address than ${origin}`);
    await page.goto(login.link); await sleep(2000);
    login.cookies = await context.cookies(origin); delete login.link;
    writeFileSync(file, JSON.stringify(list), { mode: 0o600 });
  } else await context.addCookies(login.cookies);
  return who;
}
const chipTitle = async (who) => (await who.page.locator('.toolbar-share').first().getAttribute('title', { timeout: 2000 }).catch(() => null)) ?? '';
const live = async (who) => (await chipTitle(who)).startsWith('Connected.');
const waiting = async (who) => /edits are saved here/.test(await chipTitle(who));
const endGuide = (who) => who.page.getByRole('button', { name: 'End walkthrough' }).click({ timeout: 4000 }).catch(() => {});
const messagesSeen = (who) => who.page.evaluate(() => window.__messagesSeen ?? []);
const laterTextWins = (who) => who.page.locator('.properties-hint', { hasText: 'Typing together is not on in this project yet' }).isVisible();
// The timeline store the build exposes; functions run in the page (no eval: production forbids it).
const hasClip = (who, clipId) => who.page.evaluate(id => window.__timelineStoreModule.useTimelineStore.getState().clips.some(clip => clip.id === id), clipId);
const atSecond = (who) => who.page.evaluate(() => window.__timelineStoreModule.useTimelineStore.getState().setPlayheadPosition?.(1));

async function editor(who) {
  await who.page.goto(`${who.origin}/editor`);
  await who.page.waitForSelector('.toolbar-save-status', { state: 'attached', timeout: 120_000 });
  await who.page.waitForFunction(() => window.__timelineStoreModule?.useTimelineStore, null, { timeout: 60_000 });
  await sleep(3500); await endGuide(who);
}
/** A new project of its own (the dialog of a fresh profile) with one text clip; returns the clip id. */
async function newProject(who, title, text) {
  await editor(who);
  await who.page.getByRole('button', { name: /New project/ }).first().click();
  await who.page.locator('form input').first().fill(title);
  await who.page.getByRole('button', { name: /^Continue/ }).click();
  await who.page.waitForSelector('.editor-project-backdrop', { state: 'detached', timeout: 30_000 });
  await sleep(2000); await endGuide(who);
  return who.page.evaluate(async (content) => {
    const store = window.__timelineStoreModule.useTimelineStore;
    if (!store.getState().tracks.some(track => track.type === 'video')) store.getState().addTrack('video');
    await store.getState().addTextClip(store.getState().tracks.find(track => track.type === 'video').id, 0, 5);
    const clip = store.getState().clips.at(-1); store.getState().updateTextProperties(clip.id, { text: content });
    store.getState().setPlayheadPosition?.(1); return clip.id;
  }, text);
}
const dialog = async (who) => {
  if (!await who.page.locator('.collab-dialog').count()) await who.page.getByRole('button', { name: /^(Share$|People in this project)/ }).first().click();
  return who.page.locator('.collab-dialog');
};
/** Shares the open project (first call) and returns a new invitation link. */
async function invite(who) {
  const box = await dialog(who);
  if (await box.getByRole('button', { name: 'Share project' }).count()) {
    if (await box.getByLabel(/Your name/).count()) await box.getByLabel(/Your name/).fill(who.name);
    await box.getByRole('button', { name: 'Share project' }).click();
  }
  await box.getByRole('button', { name: /^(Copy link|New link|Create link)$/ }).click({ timeout: 60_000 }); await sleep(500);
  const link = await box.getByLabel('Invitation link').inputValue();
  await who.page.keyboard.press('Escape'); return link;
}
async function join(who, link) {
  const target = new URL(link);
  await editor(who);
  await who.page.goto(`${who.origin}${target.pathname}${target.search}${target.hash}`);
  await who.page.getByLabel(/Your name/).fill(who.name, { timeout: 60_000 });
  await who.page.getByRole('button', { name: 'Continue', exact: true }).click({ timeout: 60_000 });
  await who.page.getByRole('button', { name: 'Join', exact: true }).click({ timeout: 90_000 });
  await until(`${who.name} is connected`, () => live(who), 90_000); await endGuide(who);
}
/** Selects the clip; the Text tab shows its field. */
async function openField(who, clipId) {
  await who.page.keyboard.press('Escape').catch(() => {});
  await until(`${who.name} has the clip`, () => hasClip(who, clipId), 60_000);
  await who.page.evaluate(id => window.__timelineStoreModule.useTimelineStore.getState().selectClip(id), clipId);
  await field(who).waitFor({ timeout: 20_000 });
}
const field = (who) => who.page.locator('.tt-textarea');
const shown = (who) => field(who).inputValue();
const stored = (who, clipId) => who.page.evaluate(id => window.__timelineStoreModule.useTimelineStore.getState().clips.find(clip => clip.id === id)?.textProperties?.text, clipId);
const caretAt = (who) => field(who).evaluate(element => [element.selectionStart, element.selectionEnd]);
const placeCaret = (who, at) => field(who).evaluate((element, place) => {
  const index = place < 0 ? element.value.length + place + 1 : place; element.focus(); element.setSelectionRange(index, index); document.dispatchEvent(new Event('selectionchange'));
}, at);
const type = (who, text, delay = 45) => field(who).pressSequentially(text, { delay });
const caretNames = (who) => who.page.locator('.shared-text-caret-name').allInnerTexts();
/** Everybody shows and stores the same text; returns it. */
async function same(people, clipId, text = 'the text is the same everywhere') {
  let last = [];
  await until(text, async () => { last = await Promise.all(people.flatMap(who => [shown(who), stored(who, clipId)])); return last.every(one => one === last[0]); }, 30_000)
    .catch(() => check(false, `${text}: ${JSON.stringify(last)}`));
  return last[0];
}
/**
 * The displayed preview as pixels, at the same time on the timeline for everybody. Only the canvas: presence frames,
 * names and handles over it differ per person by design and are hidden for the picture.
 */
const CANVAS_ONLY = 'body * { visibility: hidden !important; } canvas.preview-canvas { visibility: visible !important; }';
async function preview(who) {
  await atSecond(who); await sleep(1500);
  return (await who.page.locator('canvas.preview-canvas').first().screenshot({ style: CANVAS_ONLY, animations: 'disabled' })).toString('base64');
}
/** Share of lit pixels that differ clearly between two screenshots of the same size. */
const difference = (who, a, b) => who.page.evaluate(async ([first, second]) => {
  const pixels = async (b64) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const canvas = new OffscreenCanvas(image.width, image.height), context = canvas.getContext('2d'); context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, image.width, image.height).data;
  };
  const [x, y] = [await pixels(first), await pixels(second)];
  if (x.length !== y.length) return 1;
  let differing = 0, lit = 0;
  for (let i = 0; i < x.length; i += 4) {
    if (x[i] + x[i + 1] + x[i + 2] > 300 || y[i] + y[i + 1] + y[i + 2] > 300) lit += 1;
    if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 90) differing += 1;
  }
  return lit ? differing / lit : 0;
}, [a, b]);
/** After rest (nothing waits to be sent, then 2 s still) field and store agree everywhere and the previews match. */
async function atRest(people, clipId, name) {
  await until(`${name}: nothing waits to be sent`, async () => (await Promise.all(people.map(waiting))).every(value => !value), 60_000).catch(() => check(false, `${name}: nothing waits to be sent`));
  await sleep(2000);
  const text = await Promise.all(people.flatMap(who => [shown(who), stored(who, clipId)]));
  check(text.every(one => one === text[0]), `${name}: at rest the stored text equals the field everywhere: ${JSON.stringify(text[0])}${text.every(one => one === text[0]) ? '' : ` ${JSON.stringify(text)}`}`);
  // The clip name follows the merged text (the editor names a text clip after its first 20 characters), the same everywhere.
  const names = await Promise.all(people.map(who => who.page.evaluate(id => window.__timelineStoreModule.useTimelineStore.getState().clips.find(clip => clip.id === id)?.name, clipId)));
  const expected = text[0]?.substring(0, 20) || 'Text';
  check(names.every(name => name === expected), `${name}: the clip name follows the merged text everywhere: ${JSON.stringify(names)} (expected ${JSON.stringify(expected)})`);
  const [first, ...others] = await Promise.all(people.map(preview));
  for (const [index, other] of others.entries()) {
    const share = await difference(people[0], first, other);
    check(share < 0.02, `${name}: ${people[index + 1].name}'s preview shows what ${people[0].name}'s shows (${(share * 100).toFixed(1)} % of lit pixels differ)`);
  }
}

try {
  const ann = await person('Ann', accounts[0]);
  const clip = await newProject(ann, 'Typing together (check)', 'Hello world');
  if (gpu) console.log(`  GPU: ${await requireRealGpu(ann.page)}`);
  const yjsLoaded = () => ann.page.evaluate(() => performance.getEntriesByType('resource').some(entry => /yjs/i.test(entry.name)));
  if (cases.has('lazy')) { console.log('lazy'); check(!await yjsLoaded(), 'Yjs is not loaded before a room with the text rules'); }
  const link = await invite(ann);
  await until('Ann is connected', () => live(ann), 90_000).catch(() => check(false, 'Ann is connected'));
  if (cases.has('lazy')) check(await yjsLoaded(), 'Yjs is loaded for the room with the text rules');
  const ben = await person('Ben', accounts[1]); await join(ben, link);
  for (const who of [ann, ben]) await openField(who, clip);
  check(!await laterTextWins(ann) && !await laterTextWins(ben), 'a room shared here runs the text rules: no "Typing together is not on" hint');

  if (cases.has('together')) {
    console.log('together');
    const before = await preview(ann);
    await placeCaret(ann, -1); await placeCaret(ben, 0);
    const typing = Promise.all([type(ann, ', and Ann types at the end'), type(ben, 'Ben types first. ')]);
    await sleep(500); await Promise.all([picture(ann, 'together-ann'), picture(ben, 'together-ben')]); await typing;
    const text = await same([ann, ben], clip);
    check(text?.includes('Ben types first. ') && text.includes(', and Ann types at the end') && text.includes('Hello world'), `both texts are kept: "${text}"`);
    await until('the carets show', async () => (await caretNames(ann)).includes('Ben') && (await caretNames(ben)).includes('Ann'), 10_000).catch(() => {});
    check((await caretNames(ann)).includes('Ben'), `Ann sees Ben's caret with his name (${await caretNames(ann)})`);
    check((await caretNames(ben)).includes('Ann'), `Ben sees Ann's caret with her name (${await caretNames(ben)})`);
    await atRest([ann, ben], clip, 'together');
    // Equal previews could still both be old: Ann's must have changed with the typing.
    const changed = await difference(ann, before, await preview(ann));
    check(changed > 0.05, `Ann's preview changed with the typing (${(changed * 100).toFixed(1)} % of lit pixels)`);
    const overwritten = [...await messagesSeen(ann), ...await messagesSeen(ben)].filter(message => /changed a value you had just set/.test(message));
    check(overwritten.length === 0, `no "changed a value you had just set" while typing together (${overwritten.join(' | ') || 'none'})`);
    await Promise.all([picture(ann, 'carets-ann'), picture(ben, 'carets-ben')]);
  }
  if (cases.has('caret')) {
    console.log('caret');
    const at = (await shown(ann)).indexOf('world'); await placeCaret(ann, at);
    await placeCaret(ben, 0); await type(ben, 'XYZ ', 30); await same([ann, ben], clip);
    const [start, end] = await caretAt(ann);
    check(start === at + 4 && end === at + 4, `Ann's caret stays before "world" (${start}, expected ${at + 4})`);
  }
  if (cases.has('undo')) {
    console.log('undo');
    await placeCaret(ann, -1); await type(ann, ' undo-me', 30);
    await placeCaret(ben, 0); await type(ben, 'keep ', 30); await same([ann, ben], clip);
    await field(ann).focus();
    for (let press = 0; press < 6 && (await shown(ann)).includes('undo-me'); press += 1) { await ann.page.keyboard.press('Control+z'); await sleep(300); }
    let text = await same([ann, ben], clip);
    check(!text?.includes('undo-me') && text?.startsWith('keep '), `Ctrl+Z takes back Ann's typing and keeps Ben's: "${text}"`);
    await atRest([ann, ben], clip, 'undo'); await Promise.all([picture(ann, 'undo-ann'), picture(ben, 'undo-ben')]);
    await ann.page.keyboard.press('Control+Shift+z'); text = await same([ann, ben], clip);
    check(text?.includes(' undo-me') && text.startsWith('keep '), `Ctrl+Shift+Z brings it back: "${text}"`);
  }
  if (cases.has('reload')) {
    console.log('reload');
    const text = await shown(ben); await ben.page.reload();
    await until('Ben is connected again', () => live(ben), 90_000); await endGuide(ben); await openField(ben, clip);
    check(await same([ann, ben], clip) === text, 'the text survives a reload');
  }
  if (cases.has('upgrade')) {
    console.log('upgrade');
    // Eve and Fred use Ann's and Ben's accounts in browsers of their own; the first room is done.
    await Promise.all([leave(ann), leave(ben)]);
    const eve = await person('Eve', accounts[0], { withoutText: true }), fred = await person('Fred', accounts[1]);
    const old = await newProject(eve, 'Shared before typing together (check)', 'Draft one');
    await join(fred, await invite(eve)); for (const who of [eve, fred]) await openField(who, old);
    check(await laterTextWins(fred), 'a room shared with the part off keeps the earlier rules: Fred, who has the part, reads that typing together is not on');
    await sleep(10_000);
    const reloadAsked = async () => [...await messagesSeen(eve), ...await messagesSeen(fred)].some(text => text.includes('Typing together is on'));
    check(await laterTextWins(fred) && !await reloadAsked(), 'Fred only joined: his editor away from production does not move the room (hint stays, nobody is asked to reload)');
    await placeCaret(fred, -1); await type(fred, ' by Fred', 30); await same([eve, fred], old);
    // Eve's server now offers typing together; she shared the room on this site, so her editor moves it.
    eve.context.withoutText = false; await eve.page.reload();
    await until('Fred is asked to reload', async () => (await messagesSeen(fred)).some(text => text.includes('Typing together is on')), 60_000)
      .catch(() => check(false, 'Fred is asked to reload'));
    check((await chipTitle(fred)).startsWith('Reload needed'), `Fred's share chip says "Reload needed" (${await chipTitle(fred)})`);
    await picture(fred, 'upgrade-reload-note');
    await placeCaret(fred, -1); await type(fred, ' and Fred waits', 30);
    await fred.page.locator('.collab-message-action', { hasText: 'Reload' }).click();
    for (const who of [eve, fred]) {
      await until(`${who.name} is connected again`, () => live(who), 90_000).catch(() => check(false, `${who.name} is connected again`));
      await endGuide(who); await openField(who, old);
    }
    check(!await laterTextWins(eve) && !await laterTextWins(fred), 'both continue with the text rules: the "not on" hint is gone for both');
    check((await same([eve, fred], old))?.endsWith(' by Fred and Fred waits'), 'the edit Fred made while waiting is kept');
    await placeCaret(eve, 0); await placeCaret(fred, -1);
    await Promise.all([type(eve, 'Eve: '), type(fred, ' (Fred)')]);
    const text = await same([eve, fred], old); check(text?.startsWith('Eve: ') && text.endsWith(' (Fred)'), `typing now merges: "${text}"`);
    await atRest([eve, fred], old, 'upgrade'); await Promise.all([picture(eve, 'upgrade-eve-end'), picture(fred, 'upgrade-fred-end')]);
  }
  if (cases.has('production') && !prodAccounts) console.log('production: skipped (needs --prod-accounts; `upgrade` checks the same rule with a room shared here)');
  else if (cases.has('production')) {
    console.log('production');
    const pat = await person('Pat', prodAccounts[0], { origin: prodUrl, file: prodAccountsFile, list: prodAccounts }), gus = await person('Gus', accounts[1]);
    const prodClip = await newProject(pat, 'Production invitation (check)', 'Production words');
    await join(gus, await invite(pat)); for (const who of [pat, gus]) await openField(who, prodClip);
    await sleep(15_000);
    check(await laterTextWins(gus), 'the invitation opened here keeps the earlier rules: Gus reads that typing together is not on');
    check((await chipTitle(pat)).startsWith('Connected.'), `the production room stays as it was ("${await chipTitle(pat)}")`);
    check(![...await messagesSeen(pat), ...await messagesSeen(gus)].some(text => text.includes('Typing together is on')), 'nobody is asked to reload');
    await placeCaret(gus, -1); await type(gus, ' and Gus', 30);
    check((await same([pat, gus], prodClip))?.endsWith(' and Gus'), 'the room still works as before');
    await Promise.all([picture(pat, 'production-pat'), picture(gus, 'production-gus')]);
  }
  for (const who of everyone) if (who.problems.length) check(false, `${who.name}: page errors: ${[...new Set(who.problems)].slice(0, 3).join(' | ')}`);
} catch (error) { failed += 1; console.log(`FAILED ${String(error).slice(0, 600)}`); }
for (const close of closers) await close();
for (const folder of folders) rmSync(folder, { recursive: true, force: true });
console.log(failed ? `${failed} checks failed` : 'all checks passed'); process.exit(failed ? 1 : 0);
