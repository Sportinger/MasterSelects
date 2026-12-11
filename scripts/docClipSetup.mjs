// Shared by doc-clip.mjs and effect-graph-shot.mjs (--editor): brings a docs project into the state a recording,
// export or graph picture starts from. Every step of scripts/docShotSteps.mjs works here (place, import, tool,
// store, panel, dock, layout, script, module, click, drag, key, wait, …), with the step context of its
// openProject. On top of those, for clips:
//
//   tool arguments also take "$clip:<name>#2" (the second clip of that name, by start), "$track:<name>" (a track
//        id), "$effect" (the effect the last addEffect made), and the drafts' bare "clip:<name>" / "media:<file>" /
//        "track:<name>" strings; "media": "<file>" / "clip": "<name>" beside "tool" fill mediaFileId / clipId; an
//        addClipSegment without in/out points takes the whole file, on the first free track, from 0; a live input
//        (no file) is placed like a drop from the Media panel
//   { "store": "snapping", "value": false }    timeline snapping off (true: on)
//   { "app": "/src/…/module.ts", "call": "<export>", "args": [ … ], "as": "<name>" }   an app function, awaited
//        (bakeDepthMedia); args resolve like tool arguments
//   { "properties": "<tab>" }                  opens that Properties tab ("Effects", "Masks", "Transform")
//   { "maximize": "<panel type or title>" }    maximizes that docked panel (false restores the layout)
//   { "zoom": [from, to] }                     fits that time range into the visible timeline
//   { "playhead": seconds }  |  { "select": "$clip:<name>" or a list }  |  { "wait": ms }
//   "part": "<name>" on any entry: a compare leaves those entries out of its original
//   "settle": ms after an entry (default 150)
import { ensurePageHelpers, runSteps } from './docShotSteps.mjs';

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Panel names of the recipe drafts that are not a panel title or type of src/types/dock.ts. */
const PANEL_ALIASES = { properties: 'clip-properties', nodes: 'node-workspace', 'node workspace': 'node-workspace', scopes: 'color-scopes',
  'live inputs': 'capture', 'slot grid': 'slot-grid', 'color nodes': 'color-nodes' };

/** Entries of `setup` without the parts named in `without` (one name or a list). */
export function setupWithout(setup = [], without) {
  const left = [without].flat().filter(Boolean);
  return setup.filter(entry => !left.includes(entry.part));
}

/** Page side: what tool references name. */
function projectState() {
  const { timeline, media } = window.__docShot.stores;
  return { clips: timeline.getState().clips.map(clip => ({ id: clip.id, name: clip.name, mediaFileId: clip.mediaFileId, startTime: clip.startTime })),
    tracks: timeline.getState().tracks.map(track => ({ id: track.id, name: track.name })),
    files: (media.getState().files ?? []).map(file => ({ id: file.id, name: file.name, duration: file.duration })) };
}

/** Resolves the references in tool and app arguments (see the head of this file). */
function resolver(page, ctx, where) {
  const string = async value => {
    const ref = value.startsWith('$') ? value.slice(1) : /^(clip|media|track):/.test(value) ? value : undefined;
    if (ref === undefined) return value;
    if (ref === 'last') { if (!ctx.last) throw new Error(`${where}: "$last" before any step made a clip`); return ctx.last; }
    const [kind, ...rest] = ref.split(':'), name = rest.join(':');
    if (['media', 'clip', 'track'].includes(kind) && rest.length) {
      const now = await page.evaluate(projectState);
      if (kind === 'media') {
        const file = now.files.find(item => item.name === name);
        if (!file) throw new Error(`${where}: no media "${name}" (media: ${now.files.map(item => item.name).join(', ') || 'none'})`);
        return file.id;
      }
      if (kind === 'track') {
        const track = now.tracks.find(item => item.name === name || item.id === name);
        if (!track) throw new Error(`${where}: no track "${name}" (tracks: ${now.tracks.map(item => item.name).join(', ')})`);
        return track.id;
      }
      const [clipName, nth = '1'] = name.split('#');
      const named = now.clips.filter(clip => clip.id === clipName || clip.name === clipName || now.files.find(file => file.id === clip.mediaFileId)?.name === clipName)
        .toSorted((a, b) => a.startTime - b.startTime);
      const clip = named[Number(nth) - 1];
      if (!clip) throw new Error(`${where}: no clip "${name}" (clips: ${[...new Set(now.clips.map(item => item.name))].join(', ') || 'none'})`);
      return clip.id;
    }
    const [head, ...keys] = ref.split('.');
    if (!(head in ctx.vars)) return value; // a literal that starts with $
    return keys.reduce((object, key) => object?.[key], ctx.vars[head]);
  };
  const resolve = async value => {
    if (typeof value === 'string') return string(value);
    if (Array.isArray(value)) return Promise.all(value.map(resolve));
    if (value && typeof value === 'object') return Object.fromEntries(await Promise.all(Object.entries(value).map(async ([key, item]) => [key, await resolve(item)])));
    return value;
  };
  return resolve;
}

/** Keeps what a tool or app call made: the clip ("$last"), the effect ("$effect") and the result under "as". */
function remember(ctx, entry, result) {
  const clipId = result?.clips?.[0]?.id ?? result?.clipId ?? result?.clip?.id ?? result?.createdClipIds?.[0];
  if (clipId && (!entry.tool || /^add|^create|^split|^duplicate|^insert/i.test(entry.tool))) ctx.last = clipId;
  if (result?.effectId) ctx.vars.effect = result.effectId;
  if (entry.as) ctx.vars[entry.as] = result;
}

/** One entry that only clips know; false when docShotSteps runs it. */
async function clipEntry(page, ctx, entry, where) {
  const resolve = resolver(page, ctx, where);
  if (entry.tool) {
    const args = await resolve({ ...(entry.args ?? {}) });
    if (entry.media && args.mediaFileId === undefined) args.mediaFileId = await resolve(`$media:${entry.media}`);
    if (entry.clip && args.clipId === undefined) args.clipId = await resolve(`$clip:${entry.clip}`);
    if (entry.tool === 'addClipSegment') {
      // A media segment without in/out points takes the whole file.
      const file = (await page.evaluate(projectState)).files.find(item => item.id === args.mediaFileId);
      args.trackId ??= null; args.startTime ??= 0; args.inPoint ??= 0; args.outPoint ??= file?.duration ?? 5;
      // A live input (camera, screen, composition feedback) has no file, and the tool refuses it: it is placed the
      // way a drop from the Media panel places it (placeLiveInputOnTimeline), on the given or the first video track.
      const live = await page.evaluate(async ({ mediaFileId, trackId, startTime, duration }) => {
        const { media, timeline } = window.__docShot.stores;
        const item = media.getState().files.find(candidate => candidate.id === mediaFileId);
        if (!item?.liveInput) return undefined;
        // Like the tool: without a track, the first video track that is free there, else a new one.
        const state = timeline.getState(), end = startTime + duration;
        const free = candidate => candidate.type === 'video' && !candidate.locked
          && !state.clips.some(clip => clip.trackId === candidate.id && clip.startTime < end && clip.startTime + clip.duration > startTime);
        const track = trackId ?? state.tracks.find(free)?.id ?? state.addTrack('video');
        const { placeLiveInputOnTimeline } = await window.__docShot.importApp('/src/services/mediaRuntime/liveInputTimelineAdapter.ts');
        const clipId = track && placeLiveInputOnTimeline({ item, trackId: track, startTime, duration });
        return clipId ? { clipId } : { error: `live input "${item.name}" could not be placed on ${track ? `track ${track}` : 'a video track'} `
          + '(it needs an unlocked video track; composition feedback only in its own composition)' };
      }, { mediaFileId: args.mediaFileId, trackId: args.trackId, startTime: args.startTime, duration: args.outPoint - args.inPoint });
      if (live?.error) throw new Error(`${where}: ${live.error}`);
      if (live) { remember(ctx, entry, live); return true; }
    }
    remember(ctx, entry, await ctx.tool(entry.tool, args));
    return true;
  }
  if (entry.store === 'snapping') {
    await page.evaluate(value => {
      const timeline = window.__docShot.stores.timeline.getState();
      if (timeline.snappingEnabled !== value) timeline.toggleSnapping();
    }, entry.value !== false);
    return true;
  }
  if (entry.app) {
    const args = await resolve(entry.args ?? []);
    const result = await page.evaluate(async ({ module, call, args }) => {
      const loaded = await window.__docShot.importApp(module);
      if (typeof loaded[call] !== 'function') return { error: `${module} exports no function "${call}"; exports: ${Object.keys(loaded).join(', ')}` };
      const value = await loaded[call](...args);
      try { return { value: JSON.parse(JSON.stringify(value ?? null)) }; } catch { return { value: null }; }
    }, { module: entry.app, call: entry.call, args: [args].flat() });
    if (result.error) throw new Error(result.error);
    remember(ctx, entry, result.value);
    return true;
  }
  if (entry.properties) {
    const name = String(entry.properties).toLowerCase();
    const tab = page.locator(`[data-guided-target="properties-tab:${name}"]`).first();
    if (!await tab.count()) await page.evaluate(() => window.__docShot.stores.dock.getState().activatePanelType('clip-properties'));
    if (await tab.count()) await tab.click();
    else await page.locator('[data-group-id="right-group"] button, .properties-panel button').filter({ hasText: new RegExp(`^${entry.properties}`, 'i') }).first().click({ timeout: 8000 });
    return true;
  }
  if (entry.zoom) {
    const [from, to] = Array.isArray(entry.zoom) ? entry.zoom : [entry.zoom.from, entry.zoom.to];
    await page.evaluate(({ from, to }) => {
      const timeline = window.__docShot.stores.timeline;
      const lanes = document.querySelector('[data-guided-target="timeline-tracks"]') ?? document.querySelector('.timeline-tracks');
      const area = lanes.getBoundingClientRect(), laneLeft = document.querySelector('.track-lane')?.getBoundingClientRect().left ?? area.left;
      timeline.getState().setZoom((area.right - Math.max(laneLeft, area.left) - 16) / (to - from));
      timeline.getState().setScrollX(Math.max(0, from * timeline.getState().zoom));
    }, { from, to });
    return true;
  }
  if (entry.maximize !== undefined) {
    // The editor's own panel maximize (its pane fills the window); false restores the layout.
    const type = entry.maximize === false ? null : PANEL_ALIASES[String(entry.maximize).toLowerCase()] ?? String(entry.maximize);
    const result = await page.evaluate(type => {
      const dock = window.__docShot.stores.dock.getState();
      if (!type) { dock.setMaximizedPanel(null); return { ok: true }; }
      const panels = [];
      const walk = node => { if (!node) return; if (node.panels) panels.push(...node.panels); for (const child of node.children ?? []) walk(child); };
      walk(dock.layout?.root ?? dock.layout);
      const wanted = type.toLowerCase();
      const panel = panels.find(item => item.type === type || item.type === wanted || item.title?.toLowerCase() === wanted);
      if (!panel) return { error: `no docked panel "${type}" to maximize (docked: ${panels.map(item => item.type).join(', ')}); show it first with { "panel": … }` };
      dock.setMaximizedPanel(panel.id);
      return { ok: true };
    }, type);
    if (result.error) throw new Error(result.error);
    await pause(400);
    return true;
  }
  if (entry.playhead !== undefined) { await ctx.tool('setPlayhead', { time: entry.playhead }); return true; }
  if (entry.select) { await ctx.tool('selectClips', { clipIds: await resolve([entry.select].flat()) }); return true; }
  if (typeof entry.wait === 'number') { await pause(entry.wait); return true; }
  return false;
}

/**
 * Runs `setup` (entries above and every docShotSteps step) with the step context of docShotSteps.openProject
 * (plus ctx.tool, the editor's tool caller). `pointer`: doc-clip's animated pointer for pointer steps.
 */
export async function runSetup(page, ctx, setup = [], { pointer } = {}) {
  await ensurePageHelpers(page);
  for (const [index, entry] of setup.entries()) {
    const where = `setup ${index + 1} (${JSON.stringify(entry).slice(0, 90)})`;
    try {
      if (!await clipEntry(page, ctx, entry, where)) {
        const step = entry.panel ? { ...entry, panel: PANEL_ALIASES[String(entry.panel).toLowerCase()] ?? entry.panel }
          // doc-clip's spelling of a drag, outside a recording: docShotSteps' drag.
          : entry.dragFrom ? { ...entry, drag: entry.dragFrom, holdMs: entry.holdMs ?? entry.holdAtEnd } : entry;
        await runSteps(page, [step], ctx, pointer ? { pointer } : {});
      }
    } catch (error) {
      if (entry.optional) { console.warn(`${where} skipped: ${error.message.split('\n')[0]}`); continue; }
      error.message = `${where}: ${error.message}`;
      throw error;
    }
    await pause(entry.settle ?? 150);
  }
  return ctx.vars;
}
