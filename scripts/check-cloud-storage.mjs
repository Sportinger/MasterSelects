// End-to-end check of cloud storage (part `cloud`) against a real deployment, e.g. the preview with real Cloudflare:
//   node scripts/check-cloud-storage.mjs --url https://<alias>.masterselects.pages.dev --accounts <file>
//     [--video <file>] [--shots <dir>]
// --accounts: JSON for two ordinary accounts of that deployment, outside the repository, as for check-two-networks.mjs:
// [{ "link": "<sign-in link>" }, …] or [{ "cookies": […] }, …]. A link works once; the script then keeps the session
// there. Both accounts must be new or have at least 40 credits each.
// --video: a real video file (default: the reference fixture, which needs Git LFS; a pointer file does not import).
// Runs: switching on with the costs shown, the charge in the credit ledger, both leave, one opens alone and gets the
// last edit, a file nobody can send shows its placeholder, handing the payment over, switching off, and the size limit
// (the dialog refuses a too large project before anything is uploaded). Prints `ok`/`BAD` lines and exits 1 on a
// problem. The deployment's analytics, logs and visits are blocked, so a run does not show up there.
// The daily run is not started from here: see docs/Features/Collaboration-Protocol.md, Cloud storage.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from '@playwright/test';

const argument = (name) => {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? undefined : process.argv[at + 1];
};
const url = argument('url')?.replace(/\/$/, '');
const accountsFile = argument('accounts');
const shots = argument('shots');
const video = argument('video') ?? path.resolve('fixtures/playwright-reference-project/media/tueftenbacchus.mp4');
if (!url || !accountsFile) {
  console.error('Usage: see the first lines of this file');
  process.exit(2);
}
const accounts = JSON.parse(readFileSync(accountsFile, 'utf8'));
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const started = performance.now();
let failed = 0;

const check = (ok, text, detail) => {
  if (!ok) failed += 1;
  const extra = detail === undefined ? '' : ` ${JSON.stringify(detail).slice(0, 400)}`;
  console.log(`  ${ok ? 'ok ' : 'BAD'} ${text}${extra}`);
  return ok;
};
const until = async (text, test, ms = 30_000) => {
  const start = performance.now();
  while (performance.now() - start < ms) {
    if (await test().catch(() => false)) return check(true, `${text} (${Math.round(performance.now() - start)} ms)`);
    await sleep(200);
  }
  return check(false, `${text}: not within ${ms / 1000} s`);
};
const must = async (...args) => {
  if (!await until(...args)) throw new Error('The following steps need this one');
};
const shot = async (who, name) => {
  if (shots) await who.page.screenshot({ path: path.join(shots, `${name}.png`) }).catch(() => {});
};

/** One person in a persistent browser profile, so closing and opening again keeps the project like a real browser. */
const profiles = {};
const open = new Set();
async function person(name, login) {
  profiles[name] ??= mkdtempSync(path.join(tmpdir(), 'ms-cloud-'));
  const context = await chromium.launchPersistentContext(profiles[name], {
    channel: 'chrome',
    headless: true,
    viewport: { width: 1400, height: 850 },
    args: ['--mute-audio', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader'],
  });
  open.add(context);
  // A test run must not show up in the deployment's analytics, logs or diagnostics.
  await context.route(/\/api\/(analytics|logs|visits)(\/|\?|$)/, route => route.fulfill({ status: 204, body: '' }));
  const page = context.pages()[0] ?? await context.newPage();
  const who = { name, page, context, room: null };
  page.on('websocket', socket => {
    const id = /\/api\/collab\/rooms\/([^/?]+)/.exec(socket.url())?.[1];
    if (id) who.room = id;
  });
  page.on('pageerror', error => console.log(`      ${name} pageerror ${String(error).slice(0, 160)}`));
  await context.addInitScript(() => {
    delete window.showDirectoryPicker;
    localStorage.setItem('ms.announcement.sharing', '1');
  });
  if (!login.cookies) {
    if (new URL(login.link).origin !== new URL(url).origin) {
      throw new Error('The sign-in link belongs to another address than --url');
    }
    await page.goto(login.link);
    login.cookies = await context.cookies(url);
    delete login.link;
    writeFileSync(accountsFile, JSON.stringify(accounts), { mode: 0o600 });
  } else if (!(await context.cookies(url)).length) {
    await context.addCookies(login.cookies);
  }
  return who;
}
const leave = async (who) => {
  await who.context.close();
  open.delete(who.context);
};
const api = (who, route, init) => who.page.evaluate(async ([route, init]) => {
  const response = await fetch(route, init);
  return { status: response.status, body: await response.json().catch(() => null) };
}, [route, init]);
const billing = async (who) => (await api(who, '/api/billing/summary')).body;
const cloud = async (who) => (await api(who, `/api/collab/rooms/${who.room}/cloud`)).body;
const clips = (who) => who.page.evaluate(() => {
  const { clips } = window.__timelineStoreModule.useTimelineStore.getState();
  return clips.map(clip => clip.id).toSorted().join(',');
});
const addClip = (who, start) => who.page.evaluate((start) => {
  const timeline = window.__timelineStoreModule.useTimelineStore.getState();
  const track = timeline.tracks.find(candidate => candidate.type === 'video');
  return timeline.addTextClip(track.id, start, 3);
}, start);
const closeGuide = (who) => who.page.getByRole('button', { name: 'End walkthrough' }).click({ timeout: 4000 }).catch(() => {});
const editor = async (who) => {
  await who.page.goto(`${url}/editor`);
  await who.page.waitForSelector('.toolbar-save-status', { state: 'attached', timeout: 120_000 });
  await sleep(3500);
  await closeGuide(who);
};
const dialog = async ({ page }) => {
  if (!await page.locator('.collab-dialog').count()) {
    await page.getByRole('button', { name: /^(Share$|People in this project)/ }).first().click();
  }
  return page.locator('.collab-dialog');
};
const section = async (who) => {
  const box = await dialog(who);
  const region = box.getByRole('region', { name: 'Keep in the cloud' });
  await region.waitFor({ timeout: 30_000 });
  return region;
};
const text = async (locator) => (await locator.textContent()).replace(/\s+/g, ' ');
const newProject = async (who, title) => {
  await who.page.getByRole('button', { name: /New project/ }).first().click();
  await who.page.locator('form input').first().fill(title);
  await who.page.getByRole('button', { name: /^Continue/ }).click();
  await who.page.waitForSelector('.editor-project-backdrop', { state: 'detached', timeout: 30_000 });
  await sleep(2000);
  await closeGuide(who);
};
const share = async (who, access) => {
  const box = await dialog(who);
  if (await box.getByLabel(/Your name/).count()) await box.getByLabel(/Your name/).fill(who.name);
  await box.getByRole('button', { name: 'Share project' }).click();
  if (access) await box.getByLabel('Access for the invitation').selectOption(access, { timeout: 30_000 });
  await box.getByRole('button', { name: 'Create link' }).click({ timeout: 30_000 });
  return box.getByLabel('Invitation link').inputValue();
};
const PLACEHOLDER = /^(Not here yet|From Ann|Waiting for Ann)$/;

try {
  console.log('accounts and credits');
  let ann = await person('Ann', accounts[0]);
  let ben = await person('Ben', accounts[1]);
  await ann.page.goto(`${url}/editor`);
  await ben.page.goto(`${url}/editor`);
  const credits = { Ann: (await billing(ann))?.creditBalance, Ben: (await billing(ben))?.creditBalance };
  check(credits.Ann >= 40 && credits.Ben >= 40, 'both accounts have credits (welcome credits on a new account)', credits);
  const status = (await api(ann, '/api/collab/status')).body;
  if (!check(status?.features?.includes('cloud'), 'the deployment has the part cloud', status?.features)) {
    throw new Error('The part cloud is off on this deployment');
  }

  console.log('share, the other person joins with managing access');
  await editor(ann);
  await newProject(ann, 'Cloud check');
  await addClip(ann, 0);
  const link = await share(ann, 'manage');
  await ann.page.keyboard.press('Escape');
  await editor(ben);
  await ben.page.goto(link);
  await ben.page.getByLabel(/Your name/).fill('Ben', { timeout: 60_000 });
  await ben.page.getByRole('button', { name: 'Continue', exact: true }).click();
  await ben.page.getByRole('button', { name: 'Join', exact: true }).click({ timeout: 90_000 });
  await must('Ben has the project', async () => (await clips(ben)).length > 0 && await clips(ann) === await clips(ben), 90_000);
  await closeGuide(ben);
  check(Boolean(ann.room) && ann.room === ben.room, 'both are in one room', [ann.room, ben.room]);

  console.log('switching on: costs first, then the charge');
  let region = await section(ann);
  let shown = await text(region);
  const costs = /About 20 credits a month/.test(shown) && /40 credits per GB, at least 20/.test(shown);
  check(costs, 'the costs are shown (minimum 20, 40 per GB)', shown.slice(0, 300));
  const thisMonth = Number(/charges (\d+) credits for the rest of this month/.exec(shown)?.[1]);
  check(thisMonth > 0 && thisMonth <= 20, 'what switching on costs this month', thisMonth);
  check(new RegExp(`Your credits: ${credits.Ann}, enough for \\d+ months`).test(shown), 'own credits and months');
  const keep = region.getByRole('button', { name: 'Keep in the cloud' });
  check(await keep.isDisabled(), 'the button waits for "I accept these costs"');
  await shot(ann, 'cloud-1-costs');
  await region.getByLabel('I accept these costs').check();
  await keep.click();
  await must('the dialog says kept and paid by Ann', async () => {
    const now = await text(region);
    return /Kept in the cloud/.test(now) && /paid by you/.test(now);
  });
  const afterOn = await billing(ann);
  const entry = afterOn.recentCredits.find(item => item.source === 'cloud-storage');
  const charged = { before: credits.Ann, after: afterOn.creditBalance, thisMonth };
  check(afterOn.creditBalance === credits.Ann - thisMonth, 'exactly this month was charged', charged);
  const described = /^Cloud storage \d{4}-\d{2} \(from \d{4}-\d{2}-\d{2}\)$/.test(entry?.description ?? '');
  check(entry?.amount === -thisMonth && described, 'the ledger has the charge', entry);
  check((await cloud(ann))?.tier === 'edit', 'the server keeps it in the cloud');
  await shot(ann, 'cloud-2-kept');
  await ann.page.keyboard.press('Escape');

  console.log('both leave, one opens alone later');
  const benLast = await addClip(ben, 10);
  await until('Ann has Ben\'s edit', async () => (await clips(ann)).includes(benLast));
  await leave(ben);
  await sleep(1500);
  const annLast = await addClip(ann, 20);
  console.log('      a file only Ann has, added while Ben is away');
  await ann.page.evaluate(() => {
    const input = document.createElement('input');
    input.type = 'file';
    input.id = 'check-file';
    document.body.append(input);
  });
  await ann.page.locator('#check-file').setInputFiles(video);
  await ann.page.evaluate(async () => {
    const file = document.querySelector('#check-file').files[0];
    await window.__mediaStoreModule.useMediaStore.getState().importFile(file);
  });
  await sleep(5000);
  await leave(ann);
  await sleep(5000);
  ben = await person('Ben', accounts[1]);
  await editor(ben);
  await must('Ben alone gets Ann\'s last edit from the cloud', async () => (await clips(ben)).includes(annLast), 90_000);
  await until('Ben sees the file with its placeholder', async () => (await ben.page.getByText(PLACEHOLDER).count()) > 0);
  const placeholder = await ben.page.getByText(PLACEHOLDER).first().textContent().catch(() => 'none');
  console.log(`      placeholder: ${placeholder}`);
  await shot(ben, 'cloud-3-alone');
  const benAlone = await addClip(ben, 30);

  console.log('handing the payment over');
  ann = await person('Ann', accounts[0]);
  await editor(ann);
  await must('Ann gets the edit Ben made alone', async () => (await clips(ann)).includes(benAlone), 90_000);
  region = await section(ann);
  await region.getByLabel('Hand the payment to').selectOption({ label: 'Ben' });
  await must('Ann sees the offer, she keeps paying', async () => {
    return /Offered to Ben; you pay until they accept/.test(await text(region));
  });
  const benBefore = (await billing(ben)).creditBalance;
  const benRegion = await section(ben);
  await must('Ben is asked, with the costs', async () => {
    const now = await text(benRegion);
    return /You are asked to take over the payment/.test(now) && /credits a month/.test(now);
  });
  check(!/Switching on now/.test(await text(benRegion)), 'Ben is not charged for this month');
  await shot(ben, 'cloud-4-offer');
  await benRegion.getByLabel('I accept these costs').check();
  await benRegion.getByRole('button', { name: 'Take over the payment' }).click();
  await must('Ben pays now', async () => /paid by you/.test(await text(benRegion)));
  const benAfter = (await billing(ben)).creditBalance;
  const unchanged = { before: benBefore, after: benAfter };
  check(benAfter === benBefore, 'the month paid stays with Ann: Ben\'s credits unchanged', unchanged);
  await ann.page.keyboard.press('Escape');
  region = await section(ann);
  await until('Ann sees another managing person pays', async () => {
    return /paid by another managing person/.test(await text(region));
  });

  console.log('switching off');
  await benRegion.getByRole('button', { name: /Stop keeping it in the cloud/ }).click();
  await must('the dialog offers it again', async () => /Keep in the cloud\./.test(await text(benRegion)));
  check((await cloud(ben))?.tier === 'off', 'the server says off');
  await ben.page.keyboard.press('Escape');
  await ann.page.keyboard.press('Escape');
  const afterOff = await addClip(ann, 40);
  await until('edits go on between the devices', async () => (await clips(ben)).includes(afterOff), 60_000);
  const benCharged = (await billing(ben)).recentCredits.some(item => item.source === 'cloud-storage');
  check(!benCharged, 'nothing was charged to Ben');
  await shot(ben, 'cloud-5-off');

  console.log('size limit: refused in the dialog before anything is uploaded');
  await leave(ben);
  await leave(ann);
  // A fresh browser of Ann's: the editor offers "New project" there instead of reopening the shared one.
  ann = await person('Ann on another device', accounts[0]);
  await editor(ann);
  await newProject(ann, 'Too large for the cloud');
  // 140 clips far behind the playhead, each named with 256K characters: more than the 128 parts of 256K the cloud room
  // takes. Each clip is its own entity, so no single edit comes near the limit of one operation.
  await ann.page.evaluate(async () => {
    const store = window.__timelineStoreModule.useTimelineStore;
    const label = 'x'.repeat(256 * 1024);
    for (let index = 0; index < 140; index++) {
      const timeline = store.getState();
      const track = timeline.tracks.find(candidate => candidate.type === 'video');
      const id = await timeline.addTextClip(track.id, 3600 + index * 5, 3);
      store.getState().updateClip(id, { name: `${index} ${label}` });
    }
  });
  await sleep(5000);
  const posts = [];
  ann.page.on('request', request => {
    if (request.method() === 'POST' && /\/cloud$/.test(new URL(request.url()).pathname)) posts.push(request.url());
  });
  ann.room = null;
  await share(ann);
  region = await section(ann);
  shown = await text(region);
  check(/too large to keep in the cloud/.test(shown), 'the dialog says it is too large', shown.slice(0, 200));
  const noButton = await region.getByRole('button', { name: 'Keep in the cloud' }).count() === 0;
  const noTick = await region.getByLabel('I accept these costs').count() === 0;
  check(noButton && noTick, 'no switch is offered');
  check(posts.length === 0 && (await cloud(ann))?.tier === 'off', 'nothing was switched on or uploaded', posts);
  await shot(ann, 'cloud-6-too-large');
} catch (error) {
  failed += 1;
  console.log(`  BAD ${String(error.message ?? error).slice(0, 600)}`);
} finally {
  for (const context of open) await context.close().catch(() => {});
  for (const dir of Object.values(profiles)) rmSync(dir, { recursive: true, force: true });
}
console.log(`${failed ? `${failed} problems` : 'Everything worked'} in ${Math.round((performance.now() - started) / 1000)} s`);
process.exit(failed ? 1 : 0);
