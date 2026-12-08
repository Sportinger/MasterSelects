#!/usr/bin/env node
// Two to three tabs edit one project in random order while tabs export, switch compositions, hang, reload, close and
// take over. Again and again every tab, a newly opened tab (the shared state) and the reopened project (the stored
// state) must hold exactly the clips that were added and not removed, with the same content.
//
//   node scripts/check-tabs-random.mjs --dist <folder> | --dev http://localhost:5190
//        [--seeds 1,2,3] [--edits 1000] [--busy export,switch,hang,kernel] [--undo]
//
// The same seed gives the same sequence of actions; the timing between tabs still varies. With --undo the tabs also
// undo and redo. Then only equality is checked, because what an undo finds depends on that timing.
// --each compares the open tabs after every round, to find the action that broke them.
// Only a dev server can also hold the lock of a verified kernel operation.
import { argument, sleep, startEditorTabs, untilReady } from './tab-checks/editorTabs.mjs';

const dist = argument('dist'), dev = argument('dev'), undo = process.argv.includes('--undo');
if (!dist && !dev) { console.error('Usage: node scripts/check-tabs-random.mjs --dist <folder> | --dev <origin> [--seeds 1,2,3] [--edits 1000] [--undo]'); process.exit(2); }
const seeds = (argument('seeds') ?? '1,2,3').split(',').map(Number), target = Number(argument('edits') ?? 1000);
const CHECK_EVERY = 60, REOPEN_EVERY = 4, MOST_CLIPS = 40, SETTLE_MS = 15_000;
// An edit is safe from a reload or a closed tab after this time. Earlier it may exist only in that tab.
const SAVED_MS = 1000;
const tabs = await startEditorTabs({ dists: dist ? { n: dist } : {}, dev, channel: argument('channel') });

function randomFrom(seed) {
  let state = seed >>> 0;
  return () => { state = (state + 0x6D2B79F5) >>> 0; let t = state; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/**
 * The project is open and the loading screen, which keeps people from editing, is gone.
 * Undo can take the second composition away again; then a quiet editor counts, and the comparison tells whether it is the right project.
 */
const READY = () => {
  const media = window.__mediaStoreModule?.useMediaStore.getState(), open = media && !media.projectLoadProgress.blocking && ['ready', 'idle'].includes(media.projectLoadProgress.phase);
  if (!open) { window.quietSince = undefined; return false; }
  window.quietSince ??= performance.now();
  return media.compositions.some(comp => comp.name === 'Second') || performance.now() - window.quietSince > 10_000;
};
const WATCH_MESSAGES = () => {
  window.toldMessages = [];
  new MutationObserver(() => { const text = document.querySelector('.collab-message span')?.textContent; if (text && window.toldMessages.at(-1) !== text) window.toldMessages.push(text); }).observe(document.body, { subtree: true, childList: true, characterData: true });
};
/** Every composition as this tab shows it. */
const shown = (page) => page.evaluate(() => {
  const media = window.__mediaStoreModule.useMediaStore.getState(), timeline = window.__timelineStoreModule.useTimelineStore.getState();
  return media.compositions.flatMap(comp => (comp.id === media.activeCompositionId ? timeline.clips : comp.timelineData?.clips ?? [])
    .map(clip => `${clip.id} ${comp.name} ${clip.startTime.toFixed(3)} ${clip.duration.toFixed(3)} ${clip.name} ${(clip.transform?.opacity ?? 1).toFixed(2)}`)).toSorted();
});
/** Runs edits in the page and reports which clips were accepted. A refused edit counts as not made. */
const edit = (page, steps) => page.evaluate(async (list) => {
  const done = [], timeline = () => window.__timelineStoreModule.useTimelineStore.getState();
  for (const { kind, pick, start } of list) {
    try {
      const { clips, tracks } = timeline(), active = window.__mediaStoreModule.useMediaStore.getState().activeCompositionId, clip = clips[Math.floor(pick * clips.length)];
      if (kind === 'add') { const id = await timeline().addTextClip(tracks.find(track => track.type === 'video').id, start, 3); if (id) done.push({ kind, id }); }
      else if (kind === 'undo' || kind === 'redo') { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: kind === 'undo' ? 'z' : 'Z', code: 'KeyZ', ctrlKey: true, shiftKey: kind === 'redo', bubbles: true })); done.push({ kind }); }
      else if (clip) {
        if (kind === 'remove') timeline().removeClip(clip.id);
        // Within its own place: a clip moved over another one rightly removes it.
        else if (kind === 'move') timeline().moveClip(clip.id, Math.floor(clip.startTime / 20) * 20 + pick * 5);
        else timeline().updateClipTransform(clip.id, { opacity: Math.round(pick * 100) / 100 });
        // A composition switch can have replaced the visible clips meanwhile.
        const now = window.__mediaStoreModule.useMediaStore.getState();
        const left = (now.activeCompositionId === active ? timeline().clips : now.compositions.find(comp => comp.id === active)?.timelineData?.clips ?? []).some(item => item.id === clip.id);
        if (kind !== 'remove' || !left) done.push({ kind, id: clip.id });
      }
    } catch (error) { done.push({ kind: 'refused', error: String(error).slice(0, 120) }); }
    if (pick < 0.5) await new Promise(resolve => setTimeout(resolve, pick * 60));
  }
  return done;
}, steps);
const BUSY = {
  export: (page, ms) => page.evaluate(async (time) => { const { startExport, endExport } = window.__timelineStoreModule.useTimelineStore.getState(); startExport(0, 1); await new Promise(resolve => setTimeout(resolve, time)); endExport(); }, ms),
  hang: (page, ms) => page.evaluate((time) => { const end = performance.now() + time; while (performance.now() < end); }, ms),
  switch: (page, ms) => page.evaluate(async (time) => {
    const media = () => window.__mediaStoreModule.useMediaStore.getState(), end = performance.now() + time;
    do { const { compositions, activeCompositionId } = media(); const other = compositions.find(comp => comp.id !== activeCompositionId); if (!other) return; await media().openCompositionTab(other.id); } while (performance.now() < end);
  }, ms),
  ...(dev ? { kernel: (page, ms) => page.evaluate(async (time) => {
    const lease = await import('/src/stores/timeline/exclusiveMutationLease.ts'), held = lease.acquireExclusiveTimelineMutationLease('check');
    await new Promise(resolve => setTimeout(resolve, time)); lease.releaseExclusiveTimelineMutationLease(held);
  }, ms) } : {}),
};

for (const kind of Object.keys(BUSY)) if (argument('busy') && !argument('busy').split(',').includes(kind)) delete BUSY[kind];

async function run(seed) {
  const random = randomFrom(seed), choose = (list) => list[Math.floor(random() * list.length)];
  const context = await tabs.browser.newContext({ viewport: { width: 1300, height: 800 } });
  const expected = new Set(), removed = new Set(), errors = new Set(), counts = {}, trail = [], stories = new Map(), log = [];
  let open = [], edits = 0, start = 0, checks = 0, sinceCheck = 0;
  let pages = 0;
  const names = new Map(), story = (id) => `${id} (${(stories.get(id) ?? []).join(', ')})`;
  const count = (kind) => { counts[kind] = (counts[kind] ?? 0) + 1; };
  const add = async () => { const page = await tabs.openTab(context, undefined, open.length || stories.size ? READY : undefined); const name = `p${pages += 1}`; names.set(page, name); await page.evaluate(WATCH_MESSAGES); page.on('load', () => { void page.evaluate(WATCH_MESSAGES).catch(() => {}); });
    page.on('pageerror', error => errors.add(String(error).slice(0, 200)));
    page.on('console', message => { if (['warning', 'error'].includes(message.type()) && !/WebGPU|Failed to load|GPU|fetch/i.test(message.text())) log.push(`${name} ${message.text().replaceAll(/%c|color:[^;]*;?|font-weight:[^;]*;?/g, '').slice(0, 260)}`); }); open.push(page); return page; };
  const fail = (step, details) => { throw new Error(`seed ${seed}, after ${edits} edits, ${step}: ${details}\n    last actions up to @${trail.length}: ${trail.slice(-25).join(', ')}`); };
  const verify = async (step) => {
    let problem;
    for (const end = Date.now() + SETTLE_MS; ;) {
      const states = await Promise.all(open.map(shown)), ids = states.map(state => state.map(line => line.split(' ')[0]));
      const different = states.findIndex(state => state.join('\n') !== states[0].join('\n'));
      const lost = [...expected].filter(id => !ids[0].includes(id)), extra = ids[0].filter(id => !expected.has(id));
      problem = different > 0 ? `tab 1 shows ${states[0].length} clips, tab ${different + 1} ${states[different].length}; only in one: ${[...states[0].filter(line => !states[different].includes(line)).map(line => `1: ${line}`), ...states[different].filter(line => !states[0].includes(line)).map(line => `${different + 1}: ${line}`)].slice(0, 6).join(' | ')}`
        : ids.some(list => new Set(list).size !== list.length) ? 'a clip is there twice'
          : !undo && (lost.length || extra.length) ? `${lost.length} clips lost: ${lost.slice(0, 3).map(story)}; ${extra.length} too many: ${extra.slice(0, 3).map(story)}` : null;
      if (!problem) { checks += 1; return states[0].join('\n'); }
      if (Date.now() > end) fail(step, `${problem}\n    messages ${await told()}`);
      await sleep(200);
    }
  };
  /** What the tabs told their user, such as an edit refused because of a conflict. */
  const told = async () => (await Promise.all(open.map(async page => `${names.get(page)}: ${(await page.evaluate(() => window.toldMessages ?? []).catch(() => [])).join(' / ')}`))).join('; ');
  const closeTab = async (page) => { open = open.filter(tab => tab !== page); await page.close(); };
  try {
    await tabs.createProject(await add());
    await open[0].evaluate(() => { window.__mediaStoreModule.useMediaStore.getState().createComposition('Second'); });
    await sleep(500); await add();
    while (edits < target) {
      // Several tabs act at the same time.
      const acting = open.map(async (page) => {
        const name = names.get(page);
        if (random() < 0.3) { const kind = choose(Object.keys(BUSY)), ms = Math.floor(random() * 500); trail.push(`${name} ${kind} ${ms}`); count(kind); if (kind === 'hang') await BUSY[kind](page, ms); else void BUSY[kind](page, ms).catch(() => {}); if (random() < 0.5) return; }
        const steps = Array.from({ length: 1 + Math.floor(random() * 4) }, () => ({ kind: choose([...(expected.size < MOST_CLIPS ? ['add', 'add', 'add'] : ['remove']), 'remove', 'move', 'look', ...(undo ? ['undo', 'redo'] : [])]), pick: random(), start: start += 20 }));
        trail.push(`${name} ${steps.map(step => step.kind).join('+')}`);
        for (const { kind, id, error } of await edit(page, steps)) {
          count(kind);
          if (error) { count(error); continue; }
          edits += 1; sinceCheck += 1; if (id) stories.set(id, [...stories.get(id) ?? [], `${name} ${kind} @${trail.length}`]);
          if (kind === 'remove') { expected.delete(id); removed.add(id); } else if (kind === 'add' && !removed.has(id)) expected.add(id);
        }
      });
      await Promise.all(acting);
      if (process.argv.includes('--each')) await verify('after one round');
      const chance = random();
      if (chance < 0.1) await sleep(SAVED_MS);
      if (chance < 0.06 && open.length > 1) {
        const page = choose(open); trail.push(`${names.get(page)} closes`); count('close'); await closeTab(page);
      } else if (chance < 0.1) { const page = choose(open); trail.push(`${names.get(page)} reloads`); count('reload'); await page.reload(); await untilReady(page, READY); }
      else if (open.length < 2 || chance < 0.14 && open.length < 3) { count('open'); await add(); trail.push(`p${pages} opens`); }
      if (sinceCheck < CHECK_EVERY && edits < target) continue;
      sinceCheck = 0; await sleep(600);
      const before = await verify('the open tabs');
      if (open.length === 3) await closeTab(open[1]);
      await add();
      if (await verify('a newly opened tab') !== before) fail('a newly opened tab', 'the shared state differs from what the tabs showed');
      if (checks % (2 * REOPEN_EVERY) && edits < target) continue;
      for (const page of [...open]) await closeTab(page);
      await add();
      if (await verify('reopened from storage') !== before) fail('reopened from storage', 'the stored state differs from what the tabs showed');
      trail.push('reopened'); count('reopened');
      if (!await open[0].evaluate(() => window.__mediaStoreModule.useMediaStore.getState().compositions.some(comp => comp.name === 'Second'))) console.log(`    note: undo took the second composition away before edit ${edits}`);
    }
    console.log(`ok  seed ${seed}: ${edits} edits, ${checks} comparisons, ${expected.size} clips. ${JSON.stringify(counts)}`);
    if (errors.size) console.log(`    page errors: ${[...errors].join(' | ')}`);
    return true;
  } catch (error) { console.log(`BAD ${error.message}\n    ${JSON.stringify(counts)}\n    page errors: ${[...errors].join(' | ') || 'none'}\n    last warnings:\n      ${log.slice(-12).join('\n      ')}`); return false; }
  finally { await context.close().catch(() => {}); }
}

let good = true;
for (const seed of seeds) good = await run(seed) && good;
await tabs.close();
process.exit(good ? 0 : 1);
