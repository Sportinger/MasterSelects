// People edit wildly in real browsers: same project everywhere, rules kept, and memory per process while they do it.
// Needs a dev server with the room behind it:
//   node scripts/collab-room-dev.mjs 8795 &  MASTERSELECTS_COLLAB_PROXY_TARGET=http://127.0.0.1:8795 npx vite --port 5190 --strictPort &
//   node scripts/check-shared-editing.mjs [--url http://localhost:5190] [--mode solo|tabs|shared] [--minutes 10] [--rate 700]
//        [--agents] [--offline] [--lan <helper binary>] [--acts add,split] [--canvases] [--snapshot <file>] [--limit 14000] [--gpu]
// --offline: the third person loses the network for the middle third. --acts: only these edits. --canvases: where large canvases
// that no clip uses any more came from. Each person has an own browser with its profile on disk.
// --gpu: windows on the current display with its real graphics card; without it the picture is computed on the CPU.
import { execSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { argument, sleep } from './tab-checks/editorTabs.mjs';

const flag = (name) => process.argv.includes(`--${name}`);
const url = argument('url') ?? 'http://localhost:5190', mode = argument('mode') ?? 'shared', minutes = Number(argument('minutes') ?? 10), rate = Number(argument('rate') ?? 700);
const helperPath = argument('lan'), limit = Number(argument('limit') ?? 14_000);
const contexts = [], folders = [];
let helper, failed = 0;
const check = (ok, text) => { if (!ok) failed += 1; console.log(`  ${ok ? 'ok ' : 'BAD'} ${text}`); };
const until = async (text, test, ms = 60_000) => {
  const start = Date.now();
  while (!await test().catch(() => false)) { if (Date.now() - start > ms) throw new Error(`${text}: not within ${ms / 1000} s`); await sleep(100); }
};

async function browserOf(name) {
  const folder = mkdtempSync('/var/tmp/ms-shared-editing-'); folders.push(folder);
  const context = await chromium.launchPersistentContext(folder, { channel: 'chrome', headless: !flag('gpu'), viewport: { width: 1000, height: 640 },
    args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', ...(flag('gpu') ? ['--use-angle=vulkan', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'] : ['--use-webgpu-adapter=swiftshader']), '--disable-features=WebRtcHideLocalIpsWithMdns', '--js-flags=--expose-gc'] });
  contexts.push(context);
  await context.addCookies([{ name: 'collab-test-user', value: name, url }]);
  const plan = { id: 'free', label: 'Free', monthlyCredits: 0 };
  await context.route('**/api/me', route => route.fulfill({ json: { session: { authenticated: true, provider: 'dev' }, user: { id: name, email: `${name}@test.invalid` }, billing: plan, plan: 'free', creditBalance: 0, entitlements: {} } }));
  await context.route('**/api/billing/summary', route => route.fulfill({ json: { creditBalance: 0, creditMeterReference: 0, entitlements: {}, hostedAIEnabled: false, plan, recentCredits: [], subscription: null, user: null } }));
  if (helperPath) await context.route('**/api/collab/**', route => route.abort());
  await context.addInitScript(() => {
    delete window.showDirectoryPicker;
    localStorage.setItem('ms.collab.features', 'review,variants,assistants,picture,network,show'); localStorage.setItem('ms.announcement.sharing', '1');
    // A switch for the network of this person: sockets and direct lines end, new ones fail.
    const open = new Set(); let on = true; const Socket = WebSocket, Peer = RTCPeerConnection;
    window.WebSocket = class extends Socket { constructor(...args) { super(...args); if (/vite|token=/.test(args.join(' '))) return; open.add(this); if (!on) this.close(); } };
    window.RTCPeerConnection = class extends Peer { constructor(...args) { super(...args); open.add(this); if (!on) setTimeout(() => this.close()); } };
    window.setNetwork = (value) => { on = value; if (!on) { for (const line of open) line.close(); open.clear(); } };
    // Where large canvases come from.
    window.canvases = []; const make = document.createElement.bind(document);
    document.createElement = (tag, options) => {
      const element = make(tag, options);
      if (String(tag).toLowerCase() === 'canvas') window.canvases.push([new WeakRef(element), new Error().stack.split('\n').slice(2, 7).map(line => line.trim().replace(/https?:\/\/[^/]+\/src\//, '').replace(/\?[tv]=[^:]*/, '').slice(3)).join(' < ')]);
      return element;
    };
  });
  return context;
}
async function openPage(context) {
  const page = await context.newPage(); page.problems = [];
  page.on('pageerror', error => page.problems.push(String(error.stack ?? error).slice(0, 400)));
  return page;
}
const endGuide = (page) => page.getByRole('button', { name: 'End walkthrough' }).click({ timeout: 4000 }).catch(() => {});

/** Runs in the page. Older versions have no shared editing; then only the timeline actions run. */
async function prepare(acts) {
  const optional = (path) => import(path).catch(() => ({}));
  const { useTimelineStore } = await import('/src/stores/timeline/index.ts'), { useMediaStore } = await import('/src/stores/mediaStore/index.ts');
  const { getActiveProject = () => null } = await optional('/src/services/collab/editorCollab.ts'), { useCollabStore } = await optional('/src/stores/collabStore.ts'), { useEditReviewStore } = await optional('/src/stores/editReviewStore.ts');
  const { overlappingPairs, readClips, readTracks } = await optional('/src/collab/operations/timelineState.ts'), { canonicalBytes } = await import('/src/services/project/repository/segments/canonical.ts');
  const { executeAITool } = await import('/src/services/aiTools/index.ts'), { runAgentRequestScope } = await optional('/src/services/aiTools/agentTransaction.ts');
  const shared = () => useCollabStore?.getState().roomId ? getActiveProject()?.project.client : null;
  const state = window.check = { done: {}, errors: {}, lag: [], overlaps: [], refused: 0, stop: false }; let act = '';
  const client = shared();
  if (client) { const submit = client.submit.bind(client); client.submit = (id, body, ...rest) => { if (body.overlaps?.length) state.overlaps.push({ act, label: body.label, pairs: body.overlaps }); return submit(id, body, ...rest); }; }
  if (client) { const drop = client.replica.drop.bind(client.replica); client.replica.drop = (id) => { state.refused += 1; return drop(id); }; }
  const random = (n) => Math.floor(Math.random() * n), timeline = () => useTimelineStore.getState(), pick = () => timeline().clips[random(timeline().clips.length)];
  const free = (track, at, length) => timeline().clips.every(clip => clip.trackId !== track || clip.startTime >= at + length || clip.startTime + clip.duration <= at);
  const actions = {
    add: async () => { const tracks = timeline().tracks.filter(track => track.type === 'video'), track = tracks[random(tracks.length)].id, at = random(240) / 2, length = 1 + random(4); if (timeline().clips.length < 45 && free(track, at, length)) await timeline().addTextClip(track, at, length); },
    move: () => { const clip = pick(); if (clip) timeline().moveClip(clip.id, random(240) / 2); },
    split: () => { const clip = pick(); if (clip?.duration > 0.5) timeline().splitClip(clip.id, Math.round((clip.startTime + clip.duration / 2) * 30) / 30); },
    remove: () => { const clip = pick(); if (timeline().clips.length > 8) timeline().removeClip(clip.id); },
    ripple: () => { const clip = pick(); if (timeline().clips.length > 12) timeline().rippleDeleteSelection([clip.id]); },
    trim: () => { const clip = pick(); if (clip?.duration > 1.2) timeline().trimClip(clip.id, clip.inPoint, clip.outPoint - 0.4); },
    look: () => { const clip = pick(); if (clip) timeline().updateClipTransform(clip.id, { opacity: random(100) / 100 }); },
    head: () => timeline().setPlayheadPosition(random(100) / 2),
    undo: () => getActiveProject()?.session.coordinator.undo(), redo: () => getActiveProject()?.session.coordinator.redoRevision(),
  };
  const bag = acts ? acts.split(',') : ['add', 'add', 'add', 'move', 'move', 'move', 'split', 'remove', 'ripple', 'trim', 'look', 'look', 'undo', 'redo'];
  state.edit = async (ms) => {
    for (; !state.stop; await new Promise(resolve => setTimeout(resolve, ms / 2 + random(ms)))) {
      act = bag[random(bag.length)]; const start = performance.now();
      try { const result = actions[act](); state.lag.push(performance.now() - start); await result; state.done[act] = (state.done[act] ?? 0) + 1; }
      catch (error) { const text = `${act}: ${String(error).slice(0, 200)}`; state.errors[text] = (state.errors[text] ?? 0) + 1; }
    }
  };
  state.assist = async () => {
    for (let run = 0; !state.stop; run += 1) await runAgentRequestScope(`run-${run}`, async () => {
      for (let step = 0; step < 4 && !state.stop; step += 1) {
        const clip = pick(), track = timeline().tracks.find(item => item.type === 'video').id, options = { agentRequestId: `run-${run}`, guidedReplay: false }; let at = random(240) / 2; while (!free(track, at, 2)) at += 1;
        const result = (step % 2 || timeline().clips.length > 45) && clip ? await executeAITool('setTransform', { clipId: clip.id, opacity: random(100) / 100 }, 'chat', options) : await executeAITool('createTextClip', { trackId: track, startTime: at, duration: 2, text: `A${run}${step}` }, 'chat', options);
        const key = result.success ? 'assistant' : 'assistant refused'; state.done[key] = (state.done[key] ?? 0) + 1; await new Promise(resolve => setTimeout(resolve, 1500));
      }
    });
  };
  state.read = async () => {
    const lag = state.lag.toSorted((a, b) => a - b), base = { clips: timeline().clips.length, done: state.done, errors: state.errors, lag: [lag[lag.length >> 1], lag[Math.floor(lag.length * 0.95)]].map(ms => Number(ms?.toFixed(1))) };
    const active = getActiveProject(); if (!active || !readClips) return base;
    const entities = active.session.coordinator.getEntities(), composition = useMediaStore.getState().activeCompositionId, clips = readClips(entities, composition);
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', canonicalBytes([...entities].toSorted(([a], [b]) => a < b ? -1 : 1).map(([key, value]) => [key, { ...value, references: [] }]))));
    const line = (id, clip) => [id, clip.trackId, clip.startTime.toFixed(3), clip.duration.toFixed(3)].join(), shown = timeline().clips.map(clip => line(clip.id, clip)).toSorted().join('|'), kept = clips.map(clip => line(decodeURIComponent(clip.key.split('/')[2]), clip)).toSorted().join('|');
    return { ...base, hash: [...hash.slice(0, 6)].map(byte => byte.toString(16).padStart(2, '0')).join(''), overlaps: overlappingPairs(clips, readTracks(entities, composition), new Set(clips.map(clip => clip.key))), shownIsKept: shown === kept, pending: shared()?.replica.pendingCount ?? 0, connection: useCollabStore.getState().connection, declared: state.overlaps, refused: state.refused, review: useEditReviewStore.getState().items.length };
  };
}

/** Proportional memory of all browser processes, in MB. */
function memory() {
  const rows = execSync('ps -eo ppid,pid,args', { maxBuffer: 1e8 }).toString().split('\n').map(line => line.trim().split(/\s+/)), family = new Set([String(process.pid)]), types = {}; let sum = 0;
  for (let depth = 0; depth < 8; depth += 1) for (const [parent, pid] of rows) if (family.has(parent)) family.add(pid);
  for (const [, pid, ...args] of rows) {
    if (!family.has(pid) || pid === String(process.pid) || !args[0]?.includes('chrome')) continue;
    const type = /--type=([\w-]+)/.exec(args.join(' '))?.[1] ?? 'browser';
    try { const mb = Number(/Pss:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8'))[1]) / 1024; sum += mb; if (mb > 60) (types[type] ??= []).push(Math.round(mb)); } catch { /* ended meanwhile */ }
  }
  return { sum: Math.round(sum), types };
}

const pages = [];
const report = async (text) => {
  const { sum, types } = memory(); console.log(`${text.padEnd(12)} ${sum} MB ${JSON.stringify(types)}`);
  if (sum > limit) throw new Error(`More than ${limit} MB`);
};
const live = (page) => page.evaluate(async () => (await import('/src/stores/collabStore.ts')).useCollabStore.getState().connection === 'live');
try {
  const first = await browserOf('ann'), ann = await openPage(first); pages.push(ann);
  await ann.goto(`${url}/editor`); await ann.waitForSelector('.toolbar-save-status', { state: 'attached', timeout: 90_000 }); await sleep(6000);
  await ann.evaluate(async () => (await import('/src/services/project/projectLifecycle.ts')).createBlankProject('Shared editing', { storage: 'browser' })); await sleep(1500);
  await ann.evaluate(async () => { const store = (await import('/src/stores/timeline/index.ts')).useTimelineStore.getState(); store.addTrack('video'); for (let i = 0; i < 12; i += 1) await store.addTextClip(store.tracks.find(track => track.type === 'video').id, i * 5, 4); });
  await endGuide(ann);
  if (mode === 'tabs') { await sleep(2000); const second = await openPage(first); pages.push(second); await second.goto(`${url}/editor`); await until('the second tab has the project', () => second.evaluate(async () => (await import('/src/stores/timeline/index.ts')).useTimelineStore.getState().clips.length === 12)); await endGuide(second); }
  if (mode === 'shared') {
    if (helperPath) { helper = spawn(helperPath, ['--allowed-origins', url], { stdio: 'ignore' }); await sleep(1500); await ann.reload(); await sleep(8000); await endGuide(ann); }
    await ann.evaluate(async () => (await import('/src/stores/collabStore.ts')).useCollabStore.getState().setDialog('share'));
    await ann.getByLabel(/Your name/).fill('Ann'); await ann.getByRole('button', { name: 'Share project' }).click(); await until('Ann is live', () => live(ann));
    for (const name of ['ben', 'cy']) {
      const page = await openPage(await browserOf(name)); pages.push(page);
      await ann.getByRole('button', { name: 'Create link' }).click(); await sleep(500); await page.goto(await ann.getByLabel('Invitation link').inputValue());
      await page.getByLabel(/Your name/).fill(name, { timeout: 60_000 }); await page.getByRole('button', { name: 'Continue', exact: true }).click(); await page.getByRole('button', { name: 'Join', exact: true }).click({ timeout: 90_000 }); await until(`${name} is live`, () => live(page)); await endGuide(page);
    }
    await ann.keyboard.press('Escape');
  }
  for (const page of pages) await page.evaluate(prepare, argument('acts')); await report('start');
  for (const page of pages) await page.evaluate(ms => { void window.check.edit(ms); }, rate);
  if (flag('agents')) for (const page of pages.slice(0, 2)) await page.evaluate(() => { void window.check.assist(); });
  for (let minute = 1; minute <= minutes; minute += 1) {
    await sleep(60_000); await report(`${minute} min`);
    if (!flag('offline')) continue;
    if (minute === Math.floor(minutes / 3)) { await pages[2].evaluate(() => window.setNetwork(false)); console.log('cy is offline'); }
    if (minute === Math.floor(minutes * 2 / 3)) { const { connection, pending } = await pages[2].evaluate(() => window.check.read()); console.log(`cy was ${connection} with ${pending} waiting edits and returns`); await pages[2].evaluate(() => window.setNetwork(true)); }
  }
  for (const page of pages) await page.evaluate(() => { window.check.stop = true; });
  await sleep(15_000); await report('idle');
  for (const page of pages) { for (const worker of page.workers()) await Promise.race([worker.evaluate(() => { globalThis.gc?.(); }).catch(() => {}), sleep(3000)]); await page.evaluate(async () => { for (let i = 0; i < 3; i += 1) { window.gc(); await new Promise(resolve => setTimeout(resolve, 300)); } }); }
  await sleep(5000); await report('collected');
  const read = () => Promise.all(pages.map(page => page.evaluate(() => window.check.read())));
  if (mode === 'shared') await until('everyone is done', async () => (await read()).every((one, _index, all) => one.connection === 'live' && !one.pending && one.hash === all[0].hash)).catch(error => check(false, String(error)));
  const states = await read();
  for (const [index, { done, errors, lag, clips, refused, review, declared, pending, connection }] of states.entries()) console.log(JSON.stringify({ page: index, clips, lag, refused, review, pending, connection, done, errors, declared, problems: [...new Set(pages[index].problems)].slice(0, 3) }));
  if (mode !== 'solo') { check(states.every(one => one.hash === states[0].hash), `the same project everywhere (${states.map(one => one.hash).join(' ')})`); check(states.every(one => one.shownIsKept), 'everyone sees what is stored'); check(!states[0].overlaps?.length, `no clips on top of each other ${JSON.stringify(states[0].overlaps)}`); }
  if (flag('canvases')) console.log(await ann.evaluate(async () => {
    const used = new Set((await import('/src/stores/timeline/index.ts')).useTimelineStore.getState().clips.map(clip => clip.source?.textCanvas)), count = {};
    for (const [reference, place] of window.canvases) { const canvas = reference.deref(); if (canvas && canvas.width * canvas.height > 500_000) { const key = `${used.has(canvas) ? 'in use' : 'LEFT'} ${canvas.width}x${canvas.height} ${place}`; count[key] = (count[key] ?? 0) + 1; } }
    return Object.entries(count).toSorted((a, b) => b[1] - a[1]).map(([key, n]) => `${n} ${key}`).join('\n');
  }));
  if (argument('snapshot')) { const { createWriteStream } = await import('node:fs'), session = await first.newCDPSession(ann), file = createWriteStream(argument('snapshot')); session.on('HeapProfiler.addHeapSnapshotChunk', ({ chunk }) => file.write(chunk)); await session.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false }); await new Promise(resolve => file.end(resolve)); }
} catch (error) { failed += 1; console.log(`FAILED ${String(error).slice(0, 600)}`); }
for (const context of contexts) await context.close().catch(() => {});
for (const folder of folders) rmSync(folder, { recursive: true, force: true });
helper?.kill(); process.exit(failed ? 1 : 0);
