// Two real browsers in two networks share a project over a deployment: direct line, relay, lost room, offline edits, media, links, removal.
// This computer controls both browsers; the second one through its debugging port, for example behind an SSH tunnel.
// Only the control goes through the tunnel, the project data takes the way between the two networks.
//
//   node scripts/check-two-networks.mjs --url https://<alias>.masterselects.pages.dev --accounts <file> --other http://127.0.0.1:9333
//        [--video <file>] [--expect direct|relay] [--guest]
//
// --accounts: JSON for two ordinary accounts of that deployment, outside the repository: [{ "link": "<sign-in link from the e-mail>" }, …].
// A link works once; the script then keeps the session there instead ({ "cookies": […] }). Review accounts cannot share.
// --guest: the second person has no account and joins as a guest; one account is enough then.
// --expect relay: UDP is really blocked on one side, so even the first line must be a relay line.
// Without --other both browsers run here, and --test-logins uses the logins of collab-room-dev.mjs: that only checks this script.
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const argument = (name) => { const at = process.argv.indexOf(`--${name}`); return at < 0 ? undefined : process.argv[at + 1]; };
const url = argument('url')?.replace(/\/$/, ''), testLogins = process.argv.includes('--test-logins'), expected = argument('expect') ?? 'direct', video = argument('video');
if (!url || !testLogins && !argument('accounts')) { console.error('Usage: see the first lines of this file'); process.exit(2); }
const accounts = testLogins ? [{ account: 'ann' }, { account: 'ben' }] : JSON.parse(readFileSync(argument('accounts'), 'utf8'));
if (process.argv.includes('--guest')) accounts[1] = { guest: true };
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
let failed = 0;
const check = (ok, text) => { if (!ok) failed += 1; console.log(`  ${ok ? 'ok ' : 'BAD'} ${text}`); return ok; };
const until = async (text, test, ms = 30_000) => {
  const start = performance.now();
  while (performance.now() - start < ms) { if (await test().catch(() => false)) return check(true, `${text} (${Math.round(performance.now() - start)} ms)`); await sleep(50); }
  return check(false, `${text}: not within ${ms / 1000} s`);
};
const must = async (...args) => { if (!await until(...args)) throw new Error('The following steps need this one'); };

async function person(browser, name, login) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 850 } }), page = await context.newPage(), sockets = new Set();
  const way = { blocked: false, page, name,
    /** Cuts the line to the room server; lines between the devices stay. */
    async room(reachable) { way.blocked = !reachable; if (!reachable) for (const socket of sockets) await socket.close(); },
    cutLines: () => page.evaluate(() => { for (const line of window.lines) line.close(); }),
  };
  await page.routeWebSocket(/\/api\/collab\//, socket => {
    if (way.blocked) { void socket.close(); return; }
    sockets.add(socket); const server = socket.connectToServer();
    socket.onClose((code, reason) => { sockets.delete(socket); void server.close({ code: code === 1000 || code >= 3000 ? code : 1000, reason }); });
  });
  await page.addInitScript(() => {
    delete window.showDirectoryPicker; window.lines = [];
    const Native = RTCPeerConnection;
    window.RTCPeerConnection = class extends Native {
      constructor(config) { super(sessionStorage.getItem('only-relay') ? { ...config, iceTransportPolicy: 'relay' } : config); window.lines.push(this); }
    };
  });
  if (testLogins) await context.route('**/api/billing/summary', route => route.fulfill({ json: { creditBalance: 0, creditMeterReference: 0, entitlements: {}, hostedAIEnabled: false, plan: { id: 'free', label: 'Free', monthlyCredits: 0 }, recentCredits: [], subscription: null, user: null } }));
  if (login.guest) {
    if (testLogins) await context.route('**/api/me', route => route.fulfill({ json: { session: { authenticated: false, guest: true }, user: null, billing: null, credits: null, entitlements: {} } }));
  } else if (testLogins) {
    await context.addCookies([{ name: 'collab-test-user', value: login.account, url }]);
    await context.route('**/api/me', route => route.fulfill({ json: { session: { authenticated: true, provider: 'dev' }, user: { id: login.account, email: `${login.account}@test.invalid` }, billing: null, credits: null, entitlements: {} } }));
  } else {
    if (login.cookies) await context.addCookies(login.cookies);
    else {
      if (new URL(login.link).origin !== new URL(url).origin) throw new Error('The sign-in link belongs to another address than --url');
      await page.goto(login.link); login.cookies = await context.cookies(url); delete login.link;
      writeFileSync(argument('accounts'), JSON.stringify(accounts.filter(entry => !entry.guest)), { mode: 0o600 });
    }
    const me = await (await context.request.get(`${url}/api/me`)).json();
    if (!me.session?.authenticated) throw new Error(`${name} is not signed in; put a new sign-in link into the accounts file`);
  }
  return way;
}
const clips = ({ page }) => page.evaluate(() => window.__timelineStoreModule.useTimelineStore.getState().clips.map(clip => `${clip.id} ${clip.startTime.toFixed(3)}`).toSorted().join('\n'));
let next = 20;
const addClip = ({ page }) => page.evaluate((start) => { const timeline = window.__timelineStoreModule.useTimelineStore.getState(); return timeline.addTextClip(timeline.tracks.find(track => track.type === 'video').id, start, 3); }, next += 5);
const has = async (who, id) => (await clips(who)).includes(id);
const same = (a, b) => until('both show the same clips', async () => await clips(a) === await clips(b));
/** Open lines with the way they take and their traffic. */
const lines = ({ page }) => page.evaluate(async () => (await Promise.all(window.lines.filter(line => line.connectionState === 'connected').map(async line => {
  const stats = [...(await line.getStats()).values()], pair = stats.find(item => item.type === 'candidate-pair' && item.nominated && item.state === 'succeeded');
  if (!pair) return [];
  const kinds = [pair.localCandidateId, pair.remoteCandidateId].map(id => stats.find(item => item.id === id)?.candidateType);
  return [{ relay: kinds.includes('relay'), kinds: kinds.join(' to '), bytes: pair.bytesSent + pair.bytesReceived }];
}))).flat());
const dialog = async ({ page }) => { if (!await page.locator('.collab-dialog').count()) await page.getByRole('button', { name: /^(Share$|People in this project)/ }).first().click(); return page.locator('.collab-dialog'); };
const closeGuide = ({ page }) => page.getByRole('button', { name: 'End walkthrough' }).click({ timeout: 4000 }).catch(() => {});
async function delay(from, to, text) {
  const times = [];
  for (let round = 0; round < 10; round += 1) {
    const id = await addClip(from), start = performance.now();
    while (!await has(to, id)) { if (performance.now() - start > 10_000) { check(false, `${text}: an edit did not arrive`); return; } }
    times.push(performance.now() - start);
  }
  // From here it includes the control line to the other browser: an upper bound. From there the clock starts only when
  // the answer about the edit has come back here, so the value is too small.
  check(true, `${text}: 10 edits arrived, measured median ${Math.round(times.toSorted((a, b) => a - b)[5])} ms`);
}

const here = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-webgpu-adapter=swiftshader'] });
const other = argument('other') ? await chromium.connectOverCDP(argument('other')) : here;
const contexts = [];
try {
  const ann = await person(here, 'Ann', accounts[0]), ben = await person(other, 'Ben', accounts[1]); contexts.push(ann.page.context(), ben.page.context());

  console.log('share and join');
  await ann.page.goto(`${url}/editor`); await ann.page.waitForSelector('.toolbar-save-status', { state: 'attached', timeout: 90_000 }); await sleep(3500); await closeGuide(ann);
  await ann.page.getByRole('button', { name: /New project/ }).first().click();
  await ann.page.locator('form input').first().fill('Two networks'); await ann.page.getByRole('button', { name: /^Continue/ }).click();
  await ann.page.waitForSelector('.editor-project-backdrop', { state: 'detached', timeout: 30_000 }); await sleep(2000); await closeGuide(ann);
  await addClip(ann);
  let box = await dialog(ann);
  await box.getByLabel(/Your name/).fill('Ann'); await box.getByRole('button', { name: 'Share project' }).click();
  await box.getByRole('button', { name: 'Create link' }).click({ timeout: 30_000 });
  const link = await box.getByLabel('Invitation link').inputValue();
  check(/#join=.+\..+\..+/.test(link), 'the link has its secret part behind #');

  await ben.page.goto(link.split('#')[0]);
  await until('a link without the part behind # says so', () => ben.page.getByText('This link is not complete').isVisible());
  await ben.page.goto('about:blank'); await ben.page.goto(link.replace(/\.[^.]+$/, ''));
  await until('a link without the key says so', () => ben.page.getByText('This link is not complete').isVisible());
  await ben.page.goto('about:blank'); await ben.page.goto(link);
  await ben.page.getByLabel(/Your name/).fill('Ben', { timeout: 60_000 }); await ben.page.getByRole('button', { name: 'Continue', exact: true }).click(); await ben.page.getByRole('button', { name: 'Join', exact: true }).click({ timeout: 90_000 });
  await must('the other person has the project', async () => (await clips(ben)).length > 0 && await clips(ann) === await clips(ben), 90_000);
  await closeGuide(ben);

  const oneWay = async (relay) => {
    await must(`there is a ${relay ? 'relay' : 'direct'} line`, async () => { const open = await lines(ann); return open.length > 0 && open.every(line => line.relay === relay); }, 60_000);
    console.log(`      ${(await lines(ann)).map(line => line.kinds).join(', ')}`);
    await delay(ann, ben, 'from here'); await delay(ben, ann, 'from there'); await same(ann, ben);
  };
  console.log(`first line, expected ${expected}`);
  await oneWay(expected === 'relay');

  console.log('the room server goes away and returns');
  await ann.room(false); await ben.room(false);
  const during = [await addClip(ann), await addClip(ben)];
  await until('edits still pass between the devices', async () => await has(ben, during[0]) && await has(ann, during[1]));
  await ann.room(true); await ben.room(true); await sleep(5000); await same(ann, ben);

  console.log('one person is offline and edits');
  await ben.room(false); await ben.cutLines();
  const apart = [await addClip(ann), await addClip(ann), await addClip(ben), await addClip(ben)];
  await sleep(3000); check(!await has(ben, apart[0]) && !await has(ann, apart[2]), 'they are really apart');
  await ben.room(true);
  await until('all edits of both are there afterwards', async () => (await Promise.all(apart.flatMap(id => [has(ann, id), has(ben, id)]))).every(Boolean), 90_000); await same(ann, ben);

  if (expected === 'direct') {
    console.log('relay only');
    for (const { page } of [ann, ben]) { await page.evaluate(() => sessionStorage.setItem('only-relay', '1')); await page.reload(); }
    await sleep(5000); await oneWay(true);
  }
  await until('the dialog names the relay', async () => (await (await dialog(ann)).innerText()).includes('Connected through the MasterSelects relay'), 10_000);
  await ann.page.keyboard.press('Escape');

  if (video) {
    console.log('original media stays off the relay');
    const size = readFileSync(video).byteLength, before = (await lines(ann)).reduce((sum, line) => sum + line.bytes, 0);
    await ann.page.evaluate(() => { const input = document.createElement('input'); input.type = 'file'; input.id = 'check-file'; document.body.append(input); });
    await ann.page.locator('#check-file').setInputFiles(video);
    await ann.page.evaluate(async () => { await window.__mediaStoreModule.useMediaStore.getState().importFile(document.querySelector('#check-file').files[0]); });
    await until('the other person sees the file in the list', () => ben.page.evaluate(() => window.__mediaStoreModule.useMediaStore.getState().files.length > 0));
    await sleep(30_000);
    const used = (await lines(ann)).reduce((sum, line) => sum + line.bytes, 0) - before;
    check(used < size / 2, `${(used / 1e6).toFixed(2)} MB over the relay for a file of ${(size / 1e6).toFixed(2)} MB`);
  }
  console.log(`      relay traffic of the open lines here: ${((await lines(ann)).filter(line => line.relay).reduce((sum, line) => sum + line.bytes, 0) / 1e6).toFixed(2)} MB; compare with GET /api/admin/collab-relay`);

  console.log('a removed person');
  box = await dialog(ann); await box.getByLabel('Access of Ben').selectOption('remove');
  await until('is told about it', async () => (await (await dialog(ben)).innerText()).includes('no longer have access'));
  const after = await addClip(ann); await sleep(5000);
  check(!await has(ben, after), 'gets no further edits'); check((await clips(ben)).length > 0, 'keeps the own copy');
} catch (error) { failed += 1; console.log(`  BAD ${error.message.slice(0, 600)}`); } finally {
  for (const context of contexts) await context.close().catch(() => {});
  await here.close();
}
console.log(failed ? `${failed} problems` : argument('other') ? 'Everything worked between the two browsers' : 'Everything worked, but both browsers ran on this computer');
process.exit(failed ? 1 : 0);
