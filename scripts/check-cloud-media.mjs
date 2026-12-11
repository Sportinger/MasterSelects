// Smoke run of media in the cloud (part `cloud-media`) against a real deployment, e.g. the preview with real R2:
//   node scripts/check-cloud-media.mjs --url https://<alias>.masterselects.pages.dev --accounts <file>
//     [--megabytes 300] [--shots <dir>] [--work <dir>] [--gpu]
// --gpu: Ann's editor in a window on the current display with its real graphics card (nvidia-smi if present, the adapter
// are checked, a software adapter stops the run). Without it, WebGPU runs on SwiftShader and the bytes sent while
// playing are not measured: software rendering drops frames and loads the main thread, which says nothing about a user.
// --accounts: JSON for two ordinary accounts of that deployment, outside the repository, as for check-cloud-storage.mjs:
// [{ "link": "<sign-in link>" }, …] or [{ "cookies": […] }, …]. A link works once; the script then keeps the session.
// The first account pays: it needs about 20 credits plus the rest of this month.
// The script makes its own media in --work (default: a temporary folder): a WAV of --megabytes of noise (an original in
// several parts of the cloud) and a small PNG, both carrying a random marker text, so the bucket can be searched for it.
//
// Runs, printing `ok`/`BAD` lines (exit 1 on a problem):
//  1. Ann shares a project with both files, keeps it in the cloud and switches the originals on.
//  2. Previews go up; the original goes up in parts. Only stopping in the dialog holds the parts: editing does not, and
//     playing makes them slower, never stops them (since 3.8.2).
//  3. At 40 % of the parts Ann's browser is closed. Opened again, only the missing parts go up (resumed), then complete.
//  4. Body sizes: an object 1 byte over the limit is refused by the route; 101 MB shows what the platform lets through.
//  5. No plain text in the bucket: every object read back and searched for the markers, the names and bytes of the WAV.
//  6. Ann is gone. Ben joins on a new device: the original comes from the cloud (byte ranges), the media item is complete.
//  7. Ben on mobile data: no original from the cloud, "Waiting for Wi-Fi", previews from the cloud.
//  8. Size and charge: the cloud view counts the media, Ann's ledger has the charge; the room id for the D1 queries.
// The deployment's analytics, logs and visits are blocked, so a run does not show up there. Nothing is deleted.
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, openSync, writeSync, closeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { chromium } from '@playwright/test';
import { requireRealGpu } from './tab-checks/realGpu.mjs';

const argument = (name) => {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? undefined : process.argv[at + 1];
};
const url = argument('url')?.replace(/\/$/, '');
const accountsFile = argument('accounts');
const shots = argument('shots');
const megabytes = Number(argument('megabytes') ?? 300);
if (!url || !accountsFile || !(megabytes >= 140)) {
  console.error('Usage: see the first lines of this file (--megabytes at least 140, so the original has three parts)');
  process.exit(2);
}
const accounts = JSON.parse(readFileSync(accountsFile, 'utf8'));
const work = argument('work') ?? mkdtempSync(path.join(tmpdir(), 'ms-cloud-media-'));
mkdirSync(work, { recursive: true });
if (shots) mkdirSync(shots, { recursive: true });
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const started = performance.now();
let failed = 0;

// The sealed format (src/collab/media/cloudFormat.ts): 1 MiB blocks with 40 bytes of seal, 64 blocks a part.
const BLOCK = 1024 * 1024, SEAL = 40, PART_BLOCKS = 64, MAX_OBJECT = 64 * BLOCK;
const sealedSize = (size) => size + Math.ceil(size / BLOCK) * SEAL;
const partCount = (size) => Math.ceil(Math.ceil(size / BLOCK) / PART_BLOCKS);
// The browser does not report the body size of a worker's upload; then the part's sealed size of the WAV stands in.
const sealedPartSize = (number) => Math.max(0, Math.min(PART_BLOCKS * (BLOCK + SEAL), sealedSize(wavSize) - (number - 1) * PART_BLOCKS * (BLOCK + SEAL)));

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
    await sleep(250);
  }
  return check(false, `${text}: not within ${ms / 1000} s`);
};
const must = async (...args) => {
  if (!await until(...args)) throw new Error('The following steps need this one');
};
const shot = async (who, name) => {
  if (shots) await who.page.screenshot({ path: path.join(shots, `${name}.png`) }).catch(() => {});
};

// --- The media of this run -------------------------------------------------------------------------------------------
const marker = `MSCLOUDPROBE-${randomBytes(6).toString('hex')}`;
const wavName = `cloud-probe-${marker.slice(-6)}.wav`, pngName = `cloud-probe-${marker.slice(-6)}.png`;
const wavPath = path.join(work, wavName), pngPath = path.join(work, pngName);
/** A 16-bit stereo WAV at 192 kHz of noise, with the marker in its INFO chunk; written in pieces, not held in memory. */
function writeWav(file, bytes) {
  const info = Buffer.concat([Buffer.from('INFOINAM'), Buffer.alloc(4), Buffer.from(`${marker}\0`.padEnd(32, '\0'))]);
  info.writeUInt32LE(32, 8);
  const list = Buffer.concat([Buffer.from('LIST'), Buffer.alloc(4), info]);
  list.writeUInt32LE(info.length, 4);
  const data = Math.floor((bytes - 44 - list.length) / 4) * 4;
  const header = Buffer.alloc(36);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + list.length + 8 + data, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(2, 22);
  header.writeUInt32LE(192_000, 24);
  header.writeUInt32LE(192_000 * 4, 28);
  header.writeUInt16LE(4, 32);
  header.writeUInt16LE(16, 34);
  const chunk = Buffer.alloc(8);
  chunk.write('data', 0);
  chunk.writeUInt32LE(data, 4);
  const fd = openSync(file, 'w');
  writeSync(fd, Buffer.concat([header, list, chunk]));
  for (let left = data; left > 0; left -= 8 * BLOCK) writeSync(fd, randomBytes(Math.min(left, 8 * BLOCK)));
  closeSync(fd);
}
/** A 64 × 64 PNG with the marker in a text chunk. */
function writePng(file) {
  const part = (type, body) => {
    const length = Buffer.alloc(4), crc = Buffer.alloc(4), typed = Buffer.concat([Buffer.from(type), body]);
    length.writeUInt32BE(body.length);
    crc.writeUInt32BE(crc32(typed));
    return Buffer.concat([length, typed, crc]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(64, 0);
  head.writeUInt32BE(64, 4);
  head.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.concat(Array.from({ length: 64 }, (_, y) => Buffer.concat([Buffer.from([0]), randomBytes(64 * 3).map(v => (v + y) % 256)])));
  const text = Buffer.from(`Comment\0${marker}`);
  writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('tEXt', text),
    part('IDAT', deflateSync(rows)), part('IEND', Buffer.alloc(0))]));
}
writeWav(wavPath, megabytes * 1024 * 1024);
writePng(pngPath);
const wavSize = readFileSync(wavPath).length;
const parts = partCount(wavSize);
console.log(`media: ${wavName} ${wavSize} bytes (${parts} parts), ${pngName}, marker ${marker}`);

// --- People and the editor (as in check-cloud-storage.mjs) -----------------------------------------------------------
const profiles = {};
const open = new Set();
const gpu = process.argv.includes('--gpu');
// The driver: nvidia-smi is only reported; the WebGPU adapter of the editor's page decides (AMD/RADV hosts have none).
if (gpu) {
  try {
    console.log(`nvidia-smi: ${execFileSync('nvidia-smi', ['--query-gpu=name,driver_version', '--format=csv,noheader']).toString().trim()}`);
  } catch (error) {
    console.log(`nvidia-smi: ${error.code === 'ENOENT' ? 'not installed' : 'fails'}, the WebGPU adapter decides`);
  }
}
const realGpuArgs = ['--ozone-platform=x11', '--use-gl=angle', '--use-angle=vulkan',
  '--enable-features=Vulkan,DefaultANGLEVulkan,VulkanFromANGLE', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'];
async function person(name, login, { mobile = false, touch = false, onGpu = false } = {}) {
  profiles[name] ??= mkdtempSync(path.join(tmpdir(), 'ms-cloud-media-'));
  const context = await chromium.launchPersistentContext(profiles[name], {
    channel: 'chrome',
    headless: !onGpu,
    viewport: { width: 1400, height: 850 },
    // A tablet: touch and a phone-sized screen, in the full editor.
    ...(touch ? { hasTouch: true, screen: { width: 390, height: 844 } } : {}),
    args: ['--mute-audio', '--enable-unsafe-webgpu', ...(onGpu ? realGpuArgs : ['--use-webgpu-adapter=swiftshader'])],
  });
  open.add(context);
  await context.route(/\/api\/(analytics|logs|visits)(\/|\?|$)/, route => route.fulfill({ status: 204, body: '' }));
  const page = context.pages()[0] ?? await context.newPage();
  const who = { name, page, context, room: null, requests: [] };
  page.on('websocket', socket => {
    const id = /\/api\/collab\/rooms\/([^/?]+)/.exec(socket.url())?.[1];
    if (id) who.room = id;
  });
  // Every request to the media route, with what came of it.
  page.on('request', request => {
    if (!/\/api\/collab\/rooms\/[^/]+\/media/.test(request.url())) return;
    const query = new URL(request.url()).searchParams;
    const entry = { method: request.method(), name: query.get('name'), part: query.get('part'), kind: query.get('kind'),
      range: request.headers().range ?? null, at: performance.now(), status: null, bytes: 0 };
    who.requests.push(entry);
    request.response().then(async response => {
      entry.status = response?.status() ?? 0;
      entry.bytes = Number(response?.headers()['content-length'] ?? 0);
      entry.doneAt = performance.now();
      if (entry.method !== 'PUT') return;
      const sizes = await request.sizes().catch(() => null);
      entry.sent = sizes?.requestBodySize || Number(request.headers()['content-length'] ?? 0);
    }).catch(() => { entry.status = 0; });
  });
  page.on('pageerror', error => console.log(`      ${name} pageerror ${String(error).slice(0, 160)}`));
  await context.addInitScript(([onMobile, onTouch]) => {
    delete window.showDirectoryPicker;
    localStorage.setItem('ms.announcement.sharing', '1');
    if (onTouch) localStorage.setItem('ms.phoneEditor.preferFullEditor', '1');
    if (onMobile) Object.defineProperty(navigator, 'connection', { value: { type: 'cellular', saveData: false }, configurable: true });
  }, [mobile, touch]);
  if (!login.cookies) {
    if (new URL(login.link).origin !== new URL(url).origin) throw new Error('The sign-in link belongs to another address than --url');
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
  return { status: response.status, type: response.headers.get('Content-Type'), body: await response.json().catch(() => null) };
}, [route, init]);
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
  const region = (await dialog(who)).getByRole('region', { name: 'Keep in the cloud' });
  await region.waitFor({ timeout: 30_000 });
  return region;
};
const text = async (locator) => (await locator.textContent()).replace(/\s+/g, ' ');
/** Since 3.8.0 a cloud option is a card that is chosen first; before, its confirmation was open at once. */
const choose = async (region, index) => {
  const button = region.locator('.ms-share-tiers > li').nth(index).getByRole('button', { name: 'Choose' });
  if (await button.count()) await button.click();
};
/** Pausing uploads: a switch "Upload from this device" since 3.8.0, before a button pair. */
const uploads = async (who, on) => {
  const box = await dialog(who), toggle = box.getByRole('switch', { name: /Upload from this device/ });
  if (await toggle.count()) {
    if ((await toggle.getAttribute('aria-checked')) !== String(on)) await toggle.click();
  } else {
    await box.getByRole('button', { name: on ? 'Continue uploading from this device' : 'Stop uploading from this device' }).click();
  }
};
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
  const radio = box.locator(`input[name="ms-share-access"][value="${access}"]`);
  // Since 3.8.0 the access is a choice of cards and the link is made by "Copy link".
  if (await radio.waitFor({ timeout: 30_000 }).then(() => true, () => false)) {
    await radio.check({ force: true });
    await box.getByRole('button', { name: 'Copy link' }).click({ timeout: 30_000 });
  } else {
    await box.getByLabel('Access for the invitation').selectOption(access, { timeout: 30_000 });
    await box.getByRole('button', { name: 'Create link' }).click({ timeout: 30_000 });
  }
  const field = box.getByLabel('Invitation link');
  await field.waitFor({ timeout: 30_000 });
  return field.inputValue();
};
const join = async (who, link) => {
  await editor(who);
  await who.page.goto(link);
  await who.page.getByLabel(/Your name/).fill(who.name.split(' ')[0], { timeout: 60_000 });
  // An account that joined before may skip the step with "Continue".
  const next = who.page.getByRole('button', { name: 'Continue', exact: true });
  if (await next.isVisible({ timeout: 5000 }).catch(() => false)) await next.click();
  await who.page.getByRole('button', { name: 'Join', exact: true }).click({ timeout: 90_000 });
};
const mediaFiles = (who) => who.page.evaluate(() => window.__mediaStoreModule.useMediaStore.getState().files
  .map(file => ({ id: file.id, name: file.name, size: file.fileSize ?? null, importing: !!file.isImporting })));
const list = async (who) => (await api(who, `/api/collab/rooms/${who.room}/media`)).body;
const partsOf = (who, from = 0) => who.requests.filter(entry => entry.method === 'PUT' && entry.part !== null && entry.at >= from);
const partsDone = (who, from = 0) => partsOf(who, from).filter(entry => entry.status >= 200 && entry.status < 300);
const lastPartStart = (who) => Math.max(0, ...partsOf(who).map(entry => entry.at));
const cookieHeader = (login) => login.cookies.filter(cookie => url.includes(cookie.domain.replace(/^\./, ''))).map(c => `${c.name}=${c.value}`).join('; ');

let ann, ben, phone, link, room;
try {
  console.log('1. Ann shares a project with both files and keeps it in the cloud, originals too');
  ann = await person('Ann', accounts[0], { onGpu: gpu });
  await ann.page.goto(`${url}/editor`);
  // Only on the editor's page: a blank page has no WebGPU.
  console.log(`  GPU of Ann: ${gpu ? await requireRealGpu(ann.page) : 'SwiftShader (software), no --gpu'}`);
  const status = (await api(ann, '/api/collab/status')).body;
  const features = status?.features ?? [];
  if (!check(features.includes('cloud') && features.includes('cloud-media'), 'the deployment has cloud and cloud-media', features)) {
    throw new Error('cloud-media is off on this deployment');
  }
  const creditsBefore = (await api(ann, '/api/billing/summary')).body?.creditBalance;
  await editor(ann);
  await newProject(ann, `Cloud media ${marker.slice(-6)}`);
  await ann.page.evaluate(() => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.id = 'check-files';
    document.body.append(input);
  });
  await ann.page.locator('#check-files').setInputFiles([wavPath, pngPath]);
  await ann.page.evaluate(async () => {
    const files = [...document.querySelector('#check-files').files];
    await Promise.race([window.__mediaStoreModule.useMediaStore.getState().importFiles(files), new Promise(r => setTimeout(r, 120_000))]);
  });
  await must('both files are imported', async () => (await mediaFiles(ann)).filter(file => !file.importing).length >= 2, 120_000);
  // The WAV on the timeline, so a player asks for its sound.
  await ann.page.evaluate(async (name) => {
    const media = window.__mediaStoreModule.useMediaStore.getState().files.find(file => file.name === name);
    const timeline = window.__timelineStoreModule.useTimelineStore.getState();
    const track = timeline.tracks.find(candidate => candidate.type === 'audio') ?? timeline.tracks[0];
    await timeline.addClip(track.id, media.file, 0, undefined, media.id);
  }, wavName).catch(error => console.log(`      the WAV is not on the timeline: ${String(error).slice(0, 160)}`));
  // Editing access: a viewing link opens the review page, which loads no originals.
  link = await share(ann, 'edit');
  let region = await section(ann);
  await choose(region, 1);
  await region.getByLabel('I accept these costs').check();
  await region.getByRole('button', { name: 'Keep in the cloud' }).click();
  await must('kept in the cloud, paid by Ann', async () => /Kept in the cloud/.test(await text(region)) && /paid by you/.test(await text(region)));
  room = ann.room;
  console.log(`      room ${room}`);
  await choose(region, 2);
  await must('the dialog offers the originals with their costs', async () => /Keep the originals too\./.test(await text(region)));
  const offer = await text(region);
  check(/I hold the rights to this material/.test(offer) && /this month/.test(offer), 'rights and this month\'s cost are asked', offer.slice(0, 300));
  await shot(ann, 'media-1-offer');
  const keepOriginals = region.getByRole('button', { name: 'Keep the originals in the cloud' });
  check(await keepOriginals.isDisabled(), 'the button waits for the rights');
  await region.getByLabel(/I hold the rights to this material/).check();
  await keepOriginals.click();
  await must('originals are kept', async () => /Originals are kept in the cloud too/.test(await text(region)));

  console.log('2. previews and the original go up; only stopping holds the parts, not editing or playing');
  await must('the first part of the original is stored', async () => partsDone(ann).length >= 1, 600_000);
  await until('the dialog shows the progress in MB', async () => /of \d+ MB/.test(await text(await dialog(ann))), 20_000);
  await shot(ann, 'media-2-progress');
  await uploads(ann, false);
  // The stop is checked before each part; a part whose sealing had begun still goes out (its PUT follows the sealing).
  // So at most that one part may start within the first seconds, and none after it.
  const stoppedAt = performance.now();
  await sleep(15_000);
  const afterStop = partsOf(ann).filter(entry => entry.at > stoppedAt).map(entry => Math.round((entry.at - stoppedAt) / 100) / 10);
  check(afterStop.length === 0 || (afterStop.length === 1 && afterStop[0] < 10), 'no new part starts while stopped',
    `${afterStop.length ? `started ${afterStop.join(', ')} s after the stop` : 'none started'}, ${partsOf(ann).length} parts so far`);
  const continuedAt = performance.now();
  await uploads(ann, true);
  await must('parts go on after continuing', async () => lastPartStart(ann) > continuedAt, 60_000);
  // Typing: the parts go on while someone edits (Roman, 2026-12-10: only the pause stops them).
  const typingFrom = performance.now() + 1500;
  for (let index = 0; index < 40; index++) {
    await ann.page.keyboard.press('Shift');
    await sleep(500);
  }
  check(partsOf(ann).filter(entry => entry.at > typingFrom).length > 0, 'parts go on while Ann types', partsOf(ann).length);
  // Playing: slower, never stopped, and the window says why. A part takes a while on a busy host, so
  // the window lasts until a part has been sent completely during playback, at most 120 s.
  const playingFrom = performance.now();
  await ann.page.evaluate(async () => {
    const timeline = window.__timelineStoreModule.useTimelineStore.getState();
    const track = timeline.tracks.find(candidate => candidate.type === 'video');
    timeline.addTextClip(track.id, 0, 180);
    await window.__timelineStoreModule.useTimelineStore.getState().play();
  });
  const sentWhilePlaying = () => partsDone(ann).filter(entry => entry.doneAt > playingFrom);
  let saidSlower = false;
  while (performance.now() - playingFrom < 120_000 && !(saidSlower && sentWhilePlaying().length > 0)) {
    saidSlower ||= /Slower while playing/.test(await ann.page.getByTestId('cloud-transfers').innerText().catch(() => ''));
    await sleep(500);
  }
  const playedFor = Math.round((performance.now() - playingFrom) / 1000);
  // Bytes of each finished part, counted for the share of its sending time that fell into the playback.
  const bytesWhilePlaying = sentWhilePlaying().reduce((sum, entry) => {
    const share = (entry.doneAt - Math.max(entry.at, playingFrom)) / Math.max(1, entry.doneAt - entry.at);
    return sum + Math.round((entry.sent || sealedPartSize(Number(entry.part))) * share);
  }, 0);
  const inFlight = partsOf(ann).filter(entry => entry.status === null).length;
  await ann.page.evaluate(() => window.__timelineStoreModule.useTimelineStore.getState().pause());
  const sentText = `${(bytesWhilePlaying / 1048576).toFixed(1)} MB in ${playedFor} s, ${sentWhilePlaying().length} parts done, ${inFlight} on the way`;
  if (gpu) check(bytesWhilePlaying > 0, 'bytes go up while Ann plays', sentText);
  else console.log(`  --  bytes while Ann plays not judged on software WebGPU (run with --gpu): ${sentText}`);
  check(saidSlower, 'the transfers window says it is slower while playing');

  console.log('3. closed at 40 %, opened again: only the missing parts go up');
  await must('40 % of the parts are stored', async () => partsDone(ann).length >= Math.ceil(parts * 0.4), 600_000);
  const doneBefore = partsDone(ann).length;
  await leave(ann);
  console.log(`      closed after ${doneBefore} of ${parts} parts`);
  ann = await person('Ann', accounts[0], { onGpu: gpu });
  await editor(ann);
  const reopened = performance.now();
  await must('Ann is back in the room', async () => ann.room === room, 60_000);
  await must('the original is complete in the cloud', async () => {
    const objects = (await list(ann))?.objects ?? [];
    return objects.some(object => object.kind === 'original' && !object.parts && object.bytes === sealedSize(wavSize));
  }, 900_000);
  const resent = partsDone(ann, reopened).length;
  const missing = parts - doneBefore;
  check(resent >= missing - 1 && resent <= missing, 'only the missing parts were sent again', { parts, doneBefore, resent });
  check(ann.requests.some(entry => entry.method === 'POST'), 'the upload was completed (POST complete)');

  console.log('4. body sizes');
  // From Node, not the page: Playwright would carry a body of 100 MB through its pipe as one string.
  const probe = async (size) => {
    const letters = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_';
    const name = Array.from(randomBytes(43), v => letters[v % 64]).join('');
    const response = await fetch(`${url}/api/collab/rooms/${room}/media?name=${name}&kind=preview`, {
      method: 'PUT', body: new Uint8Array(size), headers: { Cookie: cookieHeader(accounts[0]), Origin: url },
    }).catch(() => null);
    return { status: response?.status ?? 0, type: response?.headers.get('Content-Type') ?? null, body: await response?.text().catch(() => '') };
  };
  const over = await probe(MAX_OBJECT + 1);
  check(over.status === 413 && /too_large/.test(over.body), 'one byte over 64 MiB is refused by the route itself', over);
  const huge = await probe(101 * 1000 * 1000);
  console.log(`      101 MB: status ${huge.status}, ${huge.type}, ${String(huge.body).slice(0, 120)}`);
  console.log(`      a part of ${PART_BLOCKS * (BLOCK + SEAL)} bytes went through: ${partsDone(ann).length > 0 ? 'yes' : 'no'}`);

  console.log('5. no plain text in the bucket');
  const objects = (await list(ann))?.objects ?? [];
  check(objects.every(object => /^[\w-]{43}$/.test(object.name)), 'every name is 43 characters of a hash', objects.length);
  const kinds = objects.reduce((all, object) => ({ ...all, [object.kind]: (all[object.kind] ?? 0) + 1 }), {});
  check(kinds.original === 2 && kinds.info >= 2 && kinds.preview >= 1, 'info, previews and both originals (WAV and PNG) are there', kinds);
  const wav = readFileSync(wavPath);
  const probes = [marker, wavName, pngName, wav.subarray(4096, 4160), wav.subarray(wavSize >> 1, (wavSize >> 1) + 64),
    wav.subarray(wavSize - 64)].map(value => (typeof value === 'string' ? Buffer.from(value) : Buffer.from(value)));
  const cookie = cookieHeader(accounts[0]);
  let searched = 0, found = [];
  for (const object of objects) {
    const response = await fetch(`${url}/api/collab/rooms/${room}/media?name=${object.name}`, { headers: { Cookie: cookie } });
    const bytes = Buffer.from(await response.arrayBuffer());
    searched += bytes.length;
    for (const [index, needle] of probes.entries()) if (bytes.indexOf(needle) >= 0) found.push(`${object.kind} probe ${index}`);
  }
  check(searched >= sealedSize(wavSize) && found.length === 0, 'no marker, name or WAV bytes in any object', { searched, found });

  console.log('6. Ann is gone; Ben on a new device gets the original from the cloud');
  await leave(ann);
  await sleep(5000);
  ben = await person('Ben', accounts[1]);
  await join(ben, link);
  await must('Ben has both files', async () => (await mediaFiles(ben)).length >= 2, 120_000);
  await closeGuide(ben);
  const sealed = sealedSize(wavSize);
  const rangeBytes = () => ben.requests.filter(entry => entry.method === 'GET' && entry.range).reduce((sum, entry) => sum + entry.bytes, 0);
  const fromCloud = await until('the whole original came from the cloud in byte ranges', async () => rangeBytes() >= wavSize, 900_000);
  if (!fromCloud) {
    // What Ben asked the media route for, and what his media items say.
    const asked = ben.requests.map(entry => `${entry.method} ${entry.kind ?? (entry.name ? 'object' : 'list')} ${entry.status}`);
    console.log(`      Ben's media requests: ${JSON.stringify(asked.reduce((all, line) => ({ ...all, [line]: (all[line] ?? 0) + 1 }), {}))}`);
    const notes = await ben.page.evaluate(() => document.body.innerText.split('\n')
      .filter(line => /Preview|Waiting|Not here|From |cloud|direct line/.test(line)).slice(0, 12));
    console.log(`      Ben's media notes: ${JSON.stringify(notes).slice(0, 400)}`);
    throw new Error('The following steps need this one');
  }
  await until('the media items say nothing is missing', async () => (await ben.page.getByText(/^(Not here yet|From Ann|Waiting for)/).count()) === 0);
  const named = new Map(objects.map(object => [object.name, object.kind]));
  const read = ben.requests.filter(entry => entry.method === 'GET' && entry.name).map(entry => named.get(entry.name) ?? '?');
  check(read.includes('info'), 'the file infos came from the cloud', [...new Set(read)]);
  console.log(`      reads: ${JSON.stringify(read.reduce((all, kind) => ({ ...all, [kind]: (all[kind] ?? 0) + 1 }), {}))}, range bytes ${rangeBytes()} of ${sealed}`);
  await shot(ben, 'media-3-ben');
  await leave(ben);

  console.log('7. Ben on mobile data: previews only, the original waits for Wi-Fi');
  phone = await person('Ben phone', accounts[1], { mobile: true });
  await join(phone, link);
  await must('the phone has both files', async () => (await mediaFiles(phone)).length >= 2, 120_000);
  await closeGuide(phone);
  await until('the WAV says "Waiting for Wi-Fi"', async () => (await phone.page.getByText('Waiting for Wi-Fi').count()) > 0, 90_000);
  await phone.page.keyboard.press('Space');
  await sleep(8000);
  await phone.page.keyboard.press('Space');
  const phoneReads = phone.requests.filter(entry => entry.method === 'GET' && entry.name);
  check(phoneReads.every(entry => !entry.range), 'no byte of the original over mobile data', phoneReads.filter(entry => entry.range).length);
  const phoneKinds = phoneReads.map(entry => named.get(entry.name) ?? '?');
  check(phoneKinds.includes('preview'), 'previews came from the cloud', [...new Set(phoneKinds)]);
  await shot(phone, 'media-4-phone');
  await leave(phone);

  console.log('7b. Ben on a tablet without a known connection, alone: "Tap to load" brings the original from the cloud');
  const tablet = await person('Ben tablet', accounts[1], { touch: true });
  await join(tablet, link);
  await must('the tablet has both files', async () => (await mediaFiles(tablet)).length >= 2, 120_000);
  await closeGuide(tablet);
  const coarse = await tablet.page.evaluate(() => matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600);
  if (check(coarse, 'the tablet counts as a phone-sized touch device', coarse)) {
    const tap = tablet.page.getByRole('button', { name: /Tap to load/ }).or(tablet.page.getByText('Tap to load')).first();
    await must('the WAV says "Tap to load"', async () => tap.isVisible(), 120_000);
    const tabletRanges = () => tablet.requests.filter(entry => entry.method === 'GET' && entry.range).reduce((sum, entry) => sum + entry.bytes, 0);
    check(tabletRanges() === 0, 'nothing of the original came before the tap', tabletRanges());
    await shot(tablet, 'media-5-tablet-tap');
    await tap.click();
    await until('after the tap the whole original came from the cloud', async () => tabletRanges() >= wavSize, 900_000);
  }
  await leave(tablet);

  console.log('8. size and charge');
  ann = await person('Ann', accounts[0], { onGpu: gpu });
  await ann.page.goto(`${url}/editor`);
  const view = (await api(ann, `/api/collab/rooms/${room}/cloud`)).body;
  check(view?.tier === 'originals' && view?.media?.bytes >= sealed, 'the cloud view counts the media', { tier: view?.tier, media: view?.media });
  const billing = (await api(ann, '/api/billing/summary')).body;
  const entry = billing?.recentCredits?.find(item => item.source === 'cloud-storage');
  check(Boolean(entry) && billing.creditBalance < creditsBefore, 'Ann paid the cloud', { before: creditsBefore, after: billing?.creditBalance, entry });
  console.log(`      for D1: room ${room}, media bytes ${view?.media?.bytes}, total ${view?.bytes}, sealed original ${sealed}`);
} catch (error) {
  for (const [index, context] of [...open].entries()) {
    const page = context.pages()[0];
    if (shots && page) await page.screenshot({ path: path.join(shots, `media-failed-${index}.png`) }).catch(() => {});
  }
  failed += 1;
  console.log(`  BAD ${String(error.message ?? error).slice(0, 600)}`);
} finally {
  for (const context of open) await context.close().catch(() => {});
  for (const dir of Object.values(profiles)) rmSync(dir, { recursive: true, force: true });
  if (!argument('work')) rmSync(work, { recursive: true, force: true });
}
console.log(`room ${room ?? 'none'}; ${failed ? `${failed} problems` : 'Everything worked'} in ${Math.round((performance.now() - started) / 1000)} s`);
process.exit(failed ? 1 : 0);
