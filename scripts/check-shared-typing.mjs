// Typing together in real browsers: two or more people type in the same text clip through the Text tab, as people do.
// Needs a dev server with the room behind it (the browsers switch the part `text` on or off themselves):
//   node scripts/collab-room-dev.mjs 8795 &  MASTERSELECTS_COLLAB_PROXY_TARGET=http://127.0.0.1:8795 npx vite --port 5190 --strictPort &
//   node scripts/check-shared-typing.mjs [--url http://localhost:5190] [--cases lazy,together,caret,undo,reload,offline,tabs,mixed,upgrade]
//        [--shots <folder>] [--old-url <origin of an older build>] [--dist <build folder>] [--gpu]
// lazy: Yjs is not loaded before a room with the text rules (with --dist: it is a chunk of its own in the build).
// together: both type at once, the text is the same everywhere and holds both, and each sees the other's caret with the name.
// caret: the own caret stays on its letters when the other types before it. undo: Ctrl+Z takes back only the own typing.
// reload: the text survives a reload. offline: one types offline, also past the size limit, and nothing is missing after.
// tabs: a second tab of one browser types along. mixed: a device without the part, and with --old-url an older build.
// upgrade: a room shared before typing together moves to it when its sharer opens it with the part on; the other person
// gets a Reload note and keeps a waiting edit.
// Pictures (carets, notes) go to --shots, default /var/tmp/ms-shared-typing-shots.
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { argument, sleep } from './tab-checks/editorTabs.mjs';
import { endGuide, live, sharedBrowsers, until } from './tab-checks/sharedBrowsers.mjs';
import { requireRealGpu } from './tab-checks/realGpu.mjs';

const flag = (name) => process.argv.includes(`--${name}`);
const url = argument('url') ?? 'http://localhost:5190', oldUrl = argument('old-url'), dist = argument('dist');
const cases = new Set((argument('cases') ?? 'lazy,together,caret,undo,reload,offline,tabs,mixed,upgrade').split(','));
const shots = argument('shots') ?? '/var/tmp/ms-shared-typing-shots'; mkdirSync(shots, { recursive: true });
const BASE = ['review', 'variants', 'assistants', 'picture', 'network', 'show'], WITH_TEXT = [...BASE, 'text'];
const { browserOf, openPage, share, join, close } = sharedBrowsers({ url, gpu: flag('gpu') });
let failed = 0, shot = 0;
const check = (ok, text) => { if (!ok) failed += 1; console.log(`  ${ok ? 'ok ' : 'BAD'} ${text}`); return ok; };
/** A picture that cannot be taken (a busy page on a loaded machine) is reported, but does not stop the checks. */
const picture = async (page, name) => {
  const file = path.join(shots, `${String(++shot).padStart(2, '0')}-${name}.png`);
  await page.screenshot({ path: file, timeout: 90_000 }).then(() => console.log(`  picture ${file}`), error => console.log(`  picture MISSING ${name}: ${String(error).split('\n')[0]}`));
};

/** Opens a project of its own with one text clip; returns the clip id. */
async function newProject(page, title, text) {
  await page.goto(`${url}/editor`); await page.waitForSelector('.toolbar-save-status', { state: 'attached', timeout: 90_000 }); await sleep(6000);
  await page.evaluate(async (name) => (await import('/src/services/project/projectLifecycle.ts')).createBlankProject(name, { storage: 'browser' }), title); await sleep(1500);
  const id = await page.evaluate(async (content) => {
    const store = (await import('/src/stores/timeline/index.ts')).useTimelineStore; store.getState().addTrack('video');
    await store.getState().addTextClip(store.getState().tracks.find(track => track.type === 'video').id, 0, 5);
    const clip = store.getState().clips.at(-1); store.getState().updateTextProperties(clip.id, { text: content }); return clip.id;
  }, text);
  await endGuide(page); return id;
}
/** Starts recording every collab message the page shows (they may vanish again before a check looks). */
const watchMessages = (page) => page.evaluate(async () => {
  const { useCollabStore } = await import('/src/stores/collabStore.ts');
  window.__collabMessages = [];
  useCollabStore.subscribe(state => state.messages, messages => { for (const item of messages) window.__collabMessages.push(item.text); });
});
const messagesSeen = (page) => page.evaluate(() => window.__collabMessages ?? []);
/** Selects the clip and shows its Text tab. */
async function openField(page, clipId) {
  await page.keyboard.press('Escape').catch(() => {});
  await page.evaluate(async (id) => {
    (await import('/src/stores/dockStore/index.ts')).useDockStore.getState().activatePanelType('clip-properties');
    (await import('/src/stores/timeline/index.ts')).useTimelineStore.getState().selectClip(id);
  }, clipId);
  await page.locator('.tt-textarea').waitFor({ timeout: 20_000 });
}
const field = (page) => page.locator('.tt-textarea');
const shown = (page) => field(page).inputValue();
const stored = (page, clipId) => page.evaluate(async (id) => (await import('/src/stores/timeline/index.ts')).useTimelineStore.getState().clips.find(clip => clip.id === id)?.textProperties?.text, clipId);
const rules = (page) => page.evaluate(async () => (await import('/src/services/collab/editorCollab.ts')).getActiveProject()?.project.client.rules ?? null);
const caretAt = (page) => field(page).evaluate(element => [element.selectionStart, element.selectionEnd]);
/** Puts the caret at `at` (negative: from the end) the way a click does. */
const placeCaret = (page, at) => field(page).evaluate((element, place) => {
  const index = place < 0 ? element.value.length + place + 1 : place; element.focus(); element.setSelectionRange(index, index); document.dispatchEvent(new Event('selectionchange'));
}, at);
const caretNames = (page) => page.locator('.shared-text-caret-name').allInnerTexts();
/** Everybody shows and stores the same text; returns it. */
async function same(pages, clipId, text = 'the text is the same everywhere') {
  let last = [];
  await until(text, async () => { last = await Promise.all(pages.flatMap(page => [shown(page), stored(page, clipId)])); return last.every(one => one === last[0]); }, 30_000)
    .catch(() => check(false, `${text}: ${JSON.stringify(last)}`));
  return last[0];
}
/** The raster the preview draws from holds the stored text: it equals a raster drawn fresh from the clip's text. */
const rasterShowsText = (page, clipId) => page.evaluate(async (id) => {
  const clip = (await import('/src/stores/timeline/index.ts')).useTimelineStore.getState().clips.find(item => item.id === id), shownRaster = clip?.source?.textCanvas;
  if (!shownRaster?.toDataURL || !clip.textProperties) return false;
  const { renderTimelineTextCanvasRuntime } = await import('/src/services/timeline/timelineGeneratedCanvasRuntime.ts');
  const fresh = renderTimelineTextCanvasRuntime({ textProperties: clip.textProperties, dimensions: { width: shownRaster.width, height: shownRaster.height } });
  return shownRaster.toDataURL() === fresh.toDataURL();
}, clipId);
const waiting = (page) => page.evaluate(async () => (await import('/src/stores/collabStore.ts')).useCollabStore.getState().waiting);
/**
 * After rest (nothing waits to be sent, then 2 s still) the clip's stored text equals the field everywhere, and the
 * preview's raster shows it: a store or raster behind the field would save, export or show old words.
 */
async function atRest(pages, clipId, name) {
  await until(`${name}: nothing waits to be sent`, async () => (await Promise.all(pages.map(waiting))).every(count => count === 0), 60_000)
    .catch(async () => check(false, `${name}: nothing waits to be sent (${await Promise.all(pages.map(waiting))})`));
  await sleep(2000);
  const text = await Promise.all(pages.flatMap(page => [shown(page), stored(page, clipId)]));
  check(text.every(one => one === text[0]), `${name}: at rest the stored text equals the field everywhere: ${JSON.stringify(text[0])}${text.every(one => one === text[0]) ? '' : ` ${JSON.stringify(text)}`}`);
  for (const [index, page] of pages.entries()) check(await rasterShowsText(page, clipId), `${name}: the preview raster of person ${index + 1} shows the stored text`);
  return text[0];
}

try {
  const annBrowser = await browserOf('ann', { features: WITH_TEXT }), ann = await openPage(annBrowser);
  const clip = await newProject(ann, 'Shared typing', 'Hello world');
  // Only on the editor's page: a blank page has no WebGPU.
  if (flag('gpu')) console.log(`  GPU: ${await requireRealGpu(ann)}`);
  if (cases.has('lazy')) {
    console.log('lazy');
    check(!await ann.evaluate(() => performance.getEntriesByType('resource').some(entry => /yjs/i.test(entry.name))), 'Yjs is not loaded before a room with the text rules');
    if (dist) {
      // Class names do not survive minifying; Yjs' own error text does.
      const assets = path.join(dist, 'assets'), files = readdirSync(assets).filter(name => name.endsWith('.js')), holding = files.filter(name => readFileSync(path.join(assets, name), 'utf8').includes('Unexpected content type'));
      check(holding.length > 0 && holding.every(name => !name.startsWith('index-')), `Yjs is in chunks of its own in the build (${holding.join(', ') || 'none'})`);
    }
  }
  await share(ann, 'Ann'); const annRules = await rules(ann); check(annRules === 2, `a room shared with the part on runs the text rules (${annRules})`);
  if (cases.has('lazy')) check(await ann.evaluate(() => performance.getEntriesByType('resource').some(entry => /yjs/i.test(entry.name))), 'Yjs is loaded for the room with the text rules');
  const benBrowser = await browserOf('ben', { features: WITH_TEXT }), ben = await openPage(benBrowser); await join(ann, ben, 'Ben');
  for (const page of [ann, ben]) await openField(page, clip);

  if (cases.has('together')) {
    console.log('together');
    await Promise.all([watchMessages(ann), watchMessages(ben)]);
    await placeCaret(ann, -1); await placeCaret(ben, 0);
    const typing = Promise.all([field(ann).pressSequentially(', and Ann types at the end', { delay: 45 }), field(ben).pressSequentially('Ben types first. ', { delay: 45 })]);
    await sleep(500); await Promise.all([picture(ann, 'together-ann'), picture(ben, 'together-ben')]); await typing;
    const text = await same([ann, ben], clip);
    check(text?.includes('Ben types first. ') && text.includes(', and Ann types at the end') && text.includes('Hello world'), `both texts are kept: "${text}"`);
    await until('the carets show', async () => (await caretNames(ann)).includes('Ben') && (await caretNames(ben)).includes('Ann'), 10_000).catch(() => {});
    check((await caretNames(ann)).includes('Ben'), `Ann sees Ben's caret with his name (${await caretNames(ann)})`);
    check((await caretNames(ben)).includes('Ann'), `Ben sees Ann's caret with her name (${await caretNames(ben)})`);
    await atRest([ann, ben], clip, 'together');
    // Typing together merges: nobody is told that the other one overwrote a value.
    const overwritten = [...await messagesSeen(ann), ...await messagesSeen(ben)].filter(text => /changed a value you had just set/.test(text));
    check(overwritten.length === 0, `no "changed a value you had just set" while typing together (${overwritten.join(' | ') || 'none'})`);
    await Promise.all([picture(ann, 'carets-ann'), picture(ben, 'carets-ben')]);
  }
  if (cases.has('caret')) {
    console.log('caret');
    const before = await shown(ann), at = before.indexOf('world'); await placeCaret(ann, at);
    await placeCaret(ben, 0); await field(ben).pressSequentially('XYZ ', { delay: 30 }); await same([ann, ben], clip);
    const [start, end] = await caretAt(ann);
    check(start === at + 4 && end === at + 4, `Ann's caret stays before "world" (${start}, expected ${at + 4})`);
  }
  if (cases.has('undo')) {
    console.log('undo');
    await placeCaret(ann, -1); await field(ann).pressSequentially(' undo-me', { delay: 30 });
    await placeCaret(ben, 0); await field(ben).pressSequentially('keep ', { delay: 30 }); await same([ann, ben], clip);
    await field(ann).focus();
    for (let press = 0; press < 6 && (await shown(ann)).includes('undo-me'); press += 1) { await ann.keyboard.press('Control+z'); await sleep(300); }
    let text = await same([ann, ben], clip);
    check(!text?.includes('undo-me') && text?.startsWith('keep '), `Ctrl+Z takes back Ann's typing and keeps Ben's: "${text}"`);
    await atRest([ann, ben], clip, 'undo');
    await Promise.all([picture(ann, 'undo-ann'), picture(ben, 'undo-ben')]);
    await ann.keyboard.press('Control+Shift+z'); text = await same([ann, ben], clip);
    check(text?.includes(' undo-me') && text.startsWith('keep '), `Ctrl+Shift+Z brings it back: "${text}"`);
  }
  if (cases.has('reload')) {
    console.log('reload');
    const text = await shown(ben); await ben.reload(); await until('Ben is live again', () => live(ben), 90_000); await endGuide(ben); await openField(ben, clip);
    check(await same([ann, ben], clip) === text, 'the text survives a reload');
  }
  if (cases.has('offline')) {
    console.log('offline');
    await ben.evaluate(() => window.setNetwork(false)); await until('Ben is offline', async () => !await live(ben), 30_000);
    await placeCaret(ben, -1); await field(ben).pressSequentially(' offline words', { delay: 30 });
    // Past the size limit: a lot of typing and deleting while offline.
    await ben.evaluate(async (id) => {
      const store = (await import('/src/stores/timeline/index.ts')).useTimelineStore, text = () => store.getState().clips.find(clip => clip.id === id).textProperties.text;
      for (let round = 0; round < 400; round += 1) { const now = text(); store.getState().updateTextProperties(id, { text: round % 2 ? now.slice(0, -40) : `${now}${'abcdefghij'.repeat(4)}` }); await new Promise(resolve => setTimeout(resolve, 5)); }
    }, clip);
    await placeCaret(ann, 0); await field(ann).pressSequentially('Online: ', { delay: 30 });
    await ben.evaluate(() => window.setNetwork(true)); await until('Ben is back', () => live(ben), 90_000);
    const text = await same([ann, ben], clip);
    check(text?.includes(' offline words') && text.startsWith('Online: ') && !text.includes('abcdefghij'), `the offline typing arrives and nothing is missing: "${text}"`);
    console.log(`  merge state ${await ann.evaluate(async (id) => (await import('/src/stores/timeline/index.ts')).useTimelineStore.getState().clips.find(clip => clip.id === id).textProperties.textCrdt?.state.length, clip)} bytes`);
  }
  if (cases.has('tabs')) {
    console.log('tabs');
    const second = await openPage(annBrowser); await second.goto(`${url}/editor`); await endGuide(second);
    await until('the second tab has the project', () => second.evaluate(async (id) => (await import('/src/stores/timeline/index.ts')).useTimelineStore.getState().clips.some(clip => clip.id === id), clip), 90_000);
    await openField(second, clip); await placeCaret(second, -1); await field(second).pressSequentially(' from tab two', { delay: 30 });
    check((await same([ann, ben, second], clip))?.includes(' from tab two'), 'the second tab of a browser types along');
    await second.close();
  }
  if (cases.has('mixed')) {
    console.log('mixed');
    const cy = await openPage(await browserOf('cy', { features: BASE })); await join(ann, cy, 'Cy'); await openField(cy, clip);
    await placeCaret(cy, -1); await field(cy).pressSequentially(' cy', { delay: 30 });
    check((await same([ann, ben, cy], clip))?.endsWith(' cy'), 'a device without the part joins the room with the text rules and loses nothing');
    if (oldUrl) {
      const before = await shown(ann), old = await openPage(await browserOf('dora', { features: BASE })); await join(ann, old, 'Dora', { origin: oldUrl, expectLive: false });
      await until('the older build says it needs a newer version', async () => /version/i.test(await old.locator('.collab-message, [role="alert"]').allInnerTexts().then(all => all.join(' '))), 60_000)
        .then(() => check(true, 'an older build is told it needs a newer version'), () => check(false, 'an older build is told it needs a newer version'));
      await picture(old, 'older-build'); check(await shown(ann) === before, 'the older build changes nothing');
    }
  }
  if (cases.has('upgrade')) {
    console.log('upgrade');
    const eveBrowser = await browserOf('eve', { features: BASE }), eve = await openPage(eveBrowser), fred = await openPage(await browserOf('fred', { features: BASE }));
    const old = await newProject(eve, 'Shared before typing together', 'Draft one');
    await share(eve, 'Eve'); check(await rules(eve) === 1, 'a room shared with the part off keeps "the later value wins"');
    await join(eve, fred, 'Fred'); for (const page of [eve, fred]) await openField(page, old);
    await placeCaret(fred, -1); await field(fred).pressSequentially(' by Fred', { delay: 30 }); await same([eve, fred], old);
    // Eve's server now offers typing together; she shared the project on this site, so her editor moves the room
    // (an editor away from production moves only rooms shared on its own site).
    let fredLoads = 0; fred.on('load', () => { fredLoads += 1; });
    eveBrowser.features = WITH_TEXT; await eve.reload();
    await until('Fred is asked to reload', async () => (await fred.locator('.collab-message').allInnerTexts()).some(text => text.includes('Typing together is on')), 60_000)
      .catch(async () => {
        check(false, 'Fred is asked to reload');
        const state = (page) => page.evaluate(async () => ({ connection: (await import('/src/stores/collabStore.ts')).useCollabStore.getState().connection,
          messages: (await import('/src/stores/collabStore.ts')).useCollabStore.getState().messages.map(message => message.text),
          rules: (await import('/src/services/collab/editorCollab.ts')).getActiveProject()?.project.client.rules ?? null, hidden: document.hidden,
          features: localStorage.getItem('ms.collab.features') }));
        console.log(`  state eve ${JSON.stringify(await state(eve))} fred ${JSON.stringify(await state(fred))} fred loads ${fredLoads}`);
      });
    check(await fred.evaluate(async () => (await import('/src/stores/collabStore.ts')).useCollabStore.getState().connection) === 'reload', 'Fred\'s editor says a reload is needed, not "No access"');
    await picture(fred, 'upgrade-reload-note');
    await placeCaret(fred, -1); await field(fred).pressSequentially(' and Fred waits', { delay: 30 });
    await fred.locator('.collab-message-action', { hasText: 'Reload' }).click();
    for (const page of [eve, fred]) { await until('live with the text rules', async () => await live(page) && await rules(page) === 2, 90_000).catch(() => check(false, 'live with the text rules')); await endGuide(page); await openField(page, old); }
    check(await rules(eve) === 2 && await rules(fred) === 2, 'both continue with the text rules');
    check((await same([eve, fred], old))?.endsWith(' by Fred and Fred waits'), 'the edit Fred made while waiting is kept');
    await placeCaret(eve, 0); await placeCaret(fred, -1);
    await Promise.all([field(eve).pressSequentially('Eve: ', { delay: 45 }), field(fred).pressSequentially(' (Fred)', { delay: 45 })]);
    const text = await same([eve, fred], old); check(text?.startsWith('Eve: ') && text.endsWith(' (Fred)'), `typing now merges: "${text}"`);
    await atRest([eve, fred], old, 'upgrade'); await Promise.all([picture(eve, 'upgrade-eve-end'), picture(fred, 'upgrade-fred-end')]);
  }
  for (const page of [ann, ben]) if (page.problems.length) check(false, `page errors: ${[...new Set(page.problems)].slice(0, 3).join(' | ')}`);
} catch (error) { failed += 1; console.log(`FAILED ${String(error).slice(0, 600)}`); }
await close();
console.log(failed ? `${failed} checks failed` : 'all checks passed'); process.exit(failed ? 1 : 0);
