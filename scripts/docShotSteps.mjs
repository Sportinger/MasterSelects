// Steps and targets shared by the docs picture and clip tools (ui-shot.mjs, doc-clip.mjs): a fresh editor
// project, test media on the timeline, editor state set up through tools and stores, and pointer and keyboard
// steps aimed at what the page shows. One vocabulary for both tools, so a recipe reads the same everywhere.
//
//   import { openProject, runSteps, locate, registerTargets, StepTargetError } from './docShotSteps.mjs';
//   const ctx = await openProject(page, { url, name: 'Export panel', media: ['harbor_town.jpg'], failDir });
//   await runSteps(page, recipe.steps, ctx);              // ui-shot: no visible pointer
//   await runSteps(page, recipe.steps, ctx, { pointer });  // doc-clip: its animated pointer
//   const box = await locate(page, 'panel:Export', ctx);   // { left, top, right, bottom, x, y }
//
// ── Steps ───────────────────────────────────────────────────────────────────────────────────────────────
// A step is an object; its first known key says what it does. String values in `args` of a tool or store step
// are substituted: "$media:<file>" → the media id of that imported file, "$clip:<name>" → the id of the first
// clip with that name, "$last" → the clip the last place/tool step added, "$<var>" or "$<var>.<path>" → what
// a step saved with "as": "<var>".
//   Editor state (no pointer):
//   { "place": "<file>", "start": 0, "duration": 5, "track": null, "as": "a" }  import (if not yet) and put on the timeline
//   { "import": ["<file>", …] }                     import into the Media panel only
//   { "tool": "<ai tool>", "args": { … }, "as": "x" }  window.aiTools.execute; fails on success: false
//   { "store": "timeline|media|dock|settings|<module path>", "call": "<action>", "args": [ … ], "as": "x" }
//   { "store": "…", "set": { … } }                  setState(partial)
//   { "panel": "<panel title or type>" }            show and activate a dock panel (Export, Properties, Scopes, …)
//   { "dock": { "<split id>": ratio } }             DockLayout split ratios
//   { "layout": "<saved layout name or id>" }      load a saved/factory dock layout
//   { "theme": "light" }                            editor theme (default from docShotSettings.mjs)
//   { "login": "dana" | "ben", "plan": "pro" }     dev quick login (station rule: only these two)
//   { "script": "<async JS body>", "args": … }      runs in the page with `docShot` and `args` in scope
//   { "module": "scripts/ui-shots/setup/x.mjs", "args": … }  a file whose `export default async function (docShot, args)`
//                                                   runs in the page; no imports: use docShot.importApp('/src/…')
//   { "viewport": { "width": 1400, "height": 900 } }
//   { "css": "<style text>" }  { "hide": target | [targets] }   page-only cosmetics (no product change)
//   Pointer and keyboard:
//   { "click": target, "button": "right", "modifiers": ["Shift"], "count": 2 }   also { "dblclick": t }, { "rightclick": t }
//   { "hover": target }  { "move": target, "ms": 400 }
//   { "drag": target, "to": target | [targets], "modifiers": [], "button": "left", "holdMs": 0 }
//   { "drag": "<row label>", "to": 12 | [12, 40] }   a slider row to these values
//   { "type": "text", "delay": 60 }  { "fill": target, "value": "text" }  { "key": "Shift+C" | ["Escape", "Enter"] }
//   { "scroll": target }  (into view)   { "scroll": target, "by": [0, 300] }  (wheel over it)
//   { "menu": ["Edit", "Settings"] }    clicks each visible text in turn, waiting for each
//   { "wait": target, "timeout": 10000 }  { "waitGone": target }  { "pause": ms } (prefer wait)
//   { "waitPainted": target, "min": 0.05 }  until that area shows a picture (a scope trace, the preview), not an empty canvas
// Importing dismisses the "Copied into project" notice (ctx.keepNotices = true keeps it).
//   { "dblclick": target, "popup": true | { "width": 1200, "height": 700 } }  the window the step opens (Piano Roll,
//                                                   Score); next steps, crop and marks work there
//   { "window": "main" | "popup" | "peer", "width", "height" }  switch back to the editor / to the newest window
//   { "peer": { "login": "ben", "cookie": "collab-test-user=ben", "link": css, "url": … } }  a second person in
//                                                   their own context opens the invitation link the share dialog
//                                                   shows (or `url`); no login = a guest. Steps then run in their
//                                                   window (editor steps too) until { "window": "main" }
//   { "importLinked": ["harbor_town.jpg"], "folder": "Media on disk" }  copy test media to the run's folder on the
//                                                   real disk and drop them on the Media panel: linked, real handles
//   { "dropFiles": ["x.mp4"], "on": target, "folder": "…" }  the same drop on any target (timeline, a dialog)
//   { "diskFiles": ["x.mp4"], "folder": "Moved" }   write test media to the browser's private storage ("Moved/x.mp4")
//   { "pick": ["Moved/x.mp4"] }                     the next file-picker answer (Relink, Import); else it cancels
//                                                   (Chrome's real picker cancels under automation, so it answers
//                                                   from that storage)
//   { "deleteDiskFile": "Media on disk/x.mp4" }     the linked file is gone (real disk first, else that storage)
//   { "reload": true, "wait": target }              reload; the editor reopens the project (missing media show then)
// Any step may carry "optional": true (a miss is logged, not fatal) and "nth": n (the n-th visible match, 1-based).
//
// ── Targets ─────────────────────────────────────────────────────────────────────────────────────────────
//   "Exact visible text"        the innermost visible element with exactly this text, else one with this
//                               aria-label, title or placeholder
//   text:<t>  contains:<t>      exact text only / text containing t (any case)
//   aria:<label>  title:<t>     [aria-label="…"] / [title="…"]
//   role:<role>:<name>          e.g. role:tab:Export, role:button:Close, role:menuitem:Settings
//   css:<selector>              first visible match (or "nth")
//   tab:<title>                 a dock tab;  panel:<title | group id>  the dock pane showing that panel
//   dialog  dialog:<title>      the top visible dialog ([role=dialog], aria-modal) / the one with that title
//   menu                        the top visible menu ([role=menu], [role=listbox], context menus, the menu bar's dropdowns)
//   preview  preview:x,y  preview:x0,y0,x1,y1   the preview canvas, a point or part of it (0–1)
//   row:<label>  slider:<label> a card row by its label / its slider handle (with value: where the value sits)
//   @x,y                        a page point in CSS px;  window  the whole viewport
//   A >> B                      B searched inside A (A an element target), e.g. "panel:Export >> Presets"
//   <prefix>:… or <prefix>@…    a prefix another module registered (registerTargets, e.g. clip:, ruler@3)
// A target that matches nothing throws StepTargetError with a screenshot of the page and the text (and aria
// labels) of the area searched: a picture is never made without what it should show.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { answerFolderPicker } from './docShotBrowser.mjs';
import { applyEditorTheme, docShotSettings, findMedia, REPO_ROOT } from './docShotSettings.mjs';

/** A target, step or wait that found nothing; `screenshot` is the page at that moment, `area` its text. */
export class StepTargetError extends Error {
  constructor(message, { screenshot, area } = {}) {
    super(`${message}${area ? `\n  the area reads: ${area}` : ''}${screenshot ? `\n  page at that moment: ${screenshot}` : ''}`);
    this.name = 'StepTargetError';
    this.screenshot = screenshot;
    this.area = area;
  }
}

const STORE_MODULES = {
  timeline: ['/src/stores/timeline/index.ts', 'useTimelineStore'],
  media: ['/src/stores/mediaStore/index.ts', 'useMediaStore'],
  dock: ['/src/stores/dockStore/index.ts', 'useDockStore'],
  settings: ['/src/stores/settingsStore.ts', 'useSettingsStore'],
  history: ['/src/stores/historyStore/index.ts', 'useHistoryStore'],
  account: ['/src/stores/accountStore.ts', 'useAccountStore'],
};

/** Target resolvers other modules add: { prefix: function (rest, opts) } run in the page (see registerTargets). */
const registered = new Map();

/**
 * Adds target prefixes. Each resolver is a self-contained function (no closures: it is sent to the page as
 * source) `(rest, opts) => box | { missing, area } | null`, run in the page with `window.__docShot` (stores,
 * importApp, visible, box, textBox, find) available. box = { left, top, right, bottom, x?, y? } in CSS px (x/y:
 * the point to aim at when it is not the middle); { missing: "why", area: box } names what is there instead;
 * null: not this resolver's target.
 */
export function registerTargets(resolvers) {
  for (const [prefix, resolver] of Object.entries(resolvers)) {
    if (typeof resolver !== 'function') throw new Error(`registerTargets: ${prefix} is not a function`);
    registered.set(prefix.replace(/:$/, ''), resolver.toString());
  }
}

// ── Page side ─────────────────────────────────────────────────────────────────────────────────────────────
/** Installed into the editor page once per document: window.__docShot. */
function installPageHelpers({ stores, resolvers }) {
  const docShot = window.__docShot ?? (window.__docShot = { targets: {} });
  const loaded = (modulePath) => {
    // The URL the editor itself loaded (Vite adds ?t= to edited modules; a plain import would load a second copy).
    const names = performance.getEntriesByType('resource').map((entry) => entry.name).filter((name) => new URL(name).pathname === modulePath);
    return names.at(-1) ?? new URL(modulePath, location.origin).href;
  };
  docShot.importApp = (modulePath) => import(/* @vite-ignore */ loaded(modulePath));
  docShot.stores ??= {};
  docShot.loadStores = async () => {
    for (const [name, [modulePath, exportName]] of Object.entries(stores)) {
      try { docShot.stores[name] = (await docShot.importApp(modulePath))[exportName]; } catch { /* not in this build */ }
    }
    return Object.keys(docShot.stores);
  };
  const box = (element) => { const rect = element.getBoundingClientRect(); return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }; };
  const textBox = (element) => {
    const range = document.createRange(); range.selectNodeContents(element);
    const rect = range.getBoundingClientRect();
    return rect.width ? { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom } : box(element);
  };
  const visible = (element) => {
    if (!element?.getBoundingClientRect || element.closest?.('#doc-clip-pointer, #doc-clip-keys')) return false;
    const rect = element.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return false;
    // A scroll step looks past the window's edges too (a row further down a long inspector).
    if (!docShot.offscreen && (rect.bottom <= 0 || rect.right <= 0 || rect.top >= innerHeight || rect.left >= innerWidth)) return false;
    for (let node = element; node && node !== document.documentElement; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) < 0.05) return false;
    }
    return true;
  };
  const norm = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const own = (element, text) => norm(element.textContent) === text && ![...element.children].some((child) => norm(child.textContent) === text);
  const all = (scope, selector = '*') => [...(scope ?? document).querySelectorAll(selector)];
  // Matches inside docShot.within (a box: the picture's crop while marks are placed) come first.
  const inside = (element) => {
    const area = docShot.within, rect = element.getBoundingClientRect();
    const x = (rect.left + rect.right) / 2, y = (rect.top + rect.bottom) / 2;
    return !area || (x >= area.left && x <= area.right && y >= area.top && y <= area.bottom);
  };
  const pick = (list, nth = 1) => {
    const shown = list.filter(visible);
    return [...shown.filter(inside), ...shown.filter((element) => !inside(element))][nth - 1];
  };
  const roleSelectors = { button: 'button, [role=button], input[type=button], input[type=submit]', tab: '[role=tab]', checkbox: 'input[type=checkbox], [role=checkbox], [role=switch]',
    textbox: 'input:not([type]), input[type=text], input[type=search], input[type=number], textarea, [role=textbox]', combobox: 'select, [role=combobox]',
    menuitem: '[role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], [role=option]', option: '[role=option], option', link: 'a[href], [role=link]', slider: 'input[type=range], [role=slider]' };
  const named = (element, name) => norm(element.getAttribute('aria-label')) === name || norm(element.getAttribute('title')) === name || norm(element.textContent) === name;
  const dockPane = (name) => {
    const byId = document.querySelector(`.dock-tab-pane[data-group-id="${CSS.escape(name)}"]`);
    if (byId && visible(byId)) return byId;
    for (const pane of all(document, '.dock-tab-pane[data-group-id]')) {
      const active = pane.querySelector('[role=tab][aria-selected="true"], .dock-tab.active');
      if (active && (named(active, name) || norm(active.querySelector('.dock-tab-title')?.textContent) === name) && visible(pane)) return pane;
    }
    return undefined;
  };
  // Dialogs with a role, and the editor's own dialog boxes without one (class "…-dialog", e.g. .project-name-dialog).
  const dialogs = () => all(document, '[role=dialog], [role=alertdialog], [aria-modal="true"], dialog[open], [class$="-dialog"], [class*="-dialog "]')
    .filter(visible).filter((element, index, list) => !list.some((other) => other !== element && other.contains(element)));
  const previewCanvas = () => all(document, '[data-group-id="preview-group"] canvas, canvas.preview-canvas').filter(visible)
    .toSorted((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];

  /** The element(s) of an element target inside `scope`, or undefined. */
  const findElement = (target, scope, nth = 1) => {
    const colon = target.indexOf(':');
    const prefix = colon > 0 ? target.slice(0, colon) : '';
    const rest = colon > 0 ? target.slice(colon + 1) : target;
    switch (prefix) {
      case 'text': return pick(all(scope).filter((element) => own(element, norm(rest))), nth);
      case 'contains': {
        const wanted = norm(rest).toLowerCase();
        return pick(all(scope).filter((element) => norm(element.textContent).toLowerCase().includes(wanted)
          && ![...element.children].some((child) => norm(child.textContent).toLowerCase().includes(wanted))), nth);
      }
      case 'aria': return pick(all(scope, '[aria-label]').filter((element) => norm(element.getAttribute('aria-label')) === norm(rest)), nth);
      case 'title': return pick(all(scope, '[title]').filter((element) => norm(element.getAttribute('title')) === norm(rest)), nth);
      case 'css': return pick(all(scope, rest), nth);
      case 'role': {
        const [role, ...nameParts] = rest.split(':');
        const name = norm(nameParts.join(':'));
        const list = all(scope, roleSelectors[role] ?? `[role="${role}"]`);
        return pick(name ? list.filter((element) => named(element, name)) : list, nth);
      }
      case 'tab': {
        const name = norm(rest);
        return pick(all(scope, '[role=tab], .dock-tab').filter((element) => named(element, name) || norm(element.querySelector('.dock-tab-title')?.textContent) === name), nth);
      }
      case 'panel': return dockPane(norm(rest));
      case 'dialog': {
        const list = dialogs();
        if (!rest || target === 'dialog') return list.at(-1);
        const name = norm(rest);
        return list.filter((element) => norm(element.getAttribute('aria-label')) === name
          || norm(document.getElementById(element.getAttribute('aria-labelledby') ?? '')?.textContent) === name
          || all(element, 'h1, h2, h3, h4, [class*="title"]').some((heading) => norm(heading.textContent) === name)).at(-1);
      }
      case 'menu': return all(document, '[role=menu], [role=listbox], .context-menu, [class*="context-menu"], [class*="dropdown-menu"], .menu-dropdown').filter(visible).at(-1);
      case 'row': {
        for (const label of all(scope).filter((element) => own(element, norm(rest)) && visible(element))) {
          let row = label;
          while (row && !row.querySelector('.handle-only-range, select, [role="combobox"], input')) row = row.parentElement;
          if (row) return row;
        }
        return undefined;
      }
      default: {
        if (target === 'dialog') return dialogs().at(-1);
        if (target === 'menu') return findElement('menu:', scope, nth);
        const text = norm(target);
        return pick(all(scope).filter((element) => own(element, text)), nth)
          ?? pick(all(scope, '[aria-label], [title], [placeholder]').filter((element) => [element.getAttribute('aria-label'), element.getAttribute('title'), element.getAttribute('placeholder')]
            .some((value) => norm(value) === text)), nth);
      }
    }
  };

  /** Text and aria labels of an area, for an error message. */
  const describe = (element) => {
    const area = element ?? document.body;
    const text = norm(area.innerText).slice(0, 500);
    const labels = [...new Set(all(area, '[aria-label]').filter(visible).map((node) => norm(node.getAttribute('aria-label'))))].slice(0, 25);
    return `"${text}"${labels.length ? `; aria labels: ${labels.join(' | ')}` : ''}`;
  };

  /** A target → { left, top, right, bottom, x, y } in CSS px, or { missing, area }. */
  docShot.locate = (target, { value, nth = 1, within } = {}) => {
    docShot.within = within;
    try { return locateIn(target, { value, nth }); } finally { docShot.within = undefined; }
  };
  const locateIn = (target, { value, nth = 1 } = {}) => {
    const withPoint = (found) => ({ ...found, x: found.x ?? (found.left + found.right) / 2, y: found.y ?? (found.top + found.bottom) / 2 });
    const parts = String(target).split(' >> ');
    let scope = document;
    for (const [index, part] of parts.entries()) {
      const last = index === parts.length - 1;
      const colon = part.indexOf(':');
      // "ruler@3" is "ruler:3" for a registered prefix (the recipe form of point targets).
      const at = colon < 0 ? /^([a-z][\w-]*)@(.*)$/.exec(part) : null;
      const prefix = colon > 0 ? part.slice(0, colon) : at && docShot.targets[at[1]] ? at[1] : part;
      const rest = colon > 0 ? part.slice(colon + 1) : at && docShot.targets[at[1]] ? at[2] : '';
      if (last && docShot.targets[prefix]) {
        const found = docShot.targets[prefix](rest, { value, nth, scope });
        // A resolver names what it found instead: { missing, area: { left, top, right, bottom, text } }.
        if (found && found.missing) return { missing: found.missing, area: found.area?.text ? `"${found.area.text}"` : describe(scope === document ? undefined : scope) };
        if (found) return withPoint(found);
      }
      if (last && part === 'window') return withPoint({ left: 0, top: 0, right: innerWidth, bottom: innerHeight });
      if (last && part.startsWith('@')) {
        const [x, y] = part.slice(1).split(',').map(Number);
        return { left: x, top: y, right: x, bottom: y, x, y };
      }
      if (last && (part === 'preview' || part.startsWith('preview:'))) {
        const canvas = previewCanvas();
        if (!canvas) return { missing: 'no visible preview canvas', area: describe() };
        const rect = canvas.getBoundingClientRect();
        const numbers = rest ? rest.split(',').map(Number) : [0, 0, 1, 1];
        const [x0, y0, x1 = x0, y1 = y0] = numbers;
        return withPoint({ left: rect.left + x0 * rect.width, top: rect.top + y0 * rect.height, right: rect.left + x1 * rect.width, bottom: rect.top + y1 * rect.height });
      }
      if (last && prefix === 'slider') {
        const row = findElement(`row:${rest}`, scope);
        const slider = row?.querySelector('.handle-only-range, input[type=range], [role=slider]');
        if (!slider || !visible(slider)) return { missing: `no visible slider in a row labelled "${rest}"`, area: describe(scope === document ? undefined : scope) };
        const rect = slider.getBoundingClientRect();
        const min = Number(slider.getAttribute('aria-valuemin') ?? slider.min ?? 0), max = Number(slider.getAttribute('aria-valuemax') ?? slider.max ?? 1);
        const now = value ?? Number(slider.getAttribute('aria-valuenow') ?? slider.value);
        const thumb = 7, ratio = Math.min(1, Math.max(0, (now - min) / (max - min || 1)));
        return { ...box(slider), x: rect.left + thumb / 2 + ratio * (rect.width - thumb), y: (rect.top + rect.bottom) / 2 };
      }
      const element = findElement(part, scope === document ? document : scope, last ? nth : 1);
      if (!element) {
        return { missing: `nothing visible matches "${part}"${index ? ` inside "${parts.slice(0, index).join(' >> ')}"` : ''}`,
          area: describe(scope === document ? undefined : scope) };
      }
      if (last) {
        // Text targets point at the words themselves (callout arrows end there), larger elements at their box.
        const leafText = !element.children.length && norm(element.textContent);
        return withPoint(leafText ? textBox(element) : box(element));
      }
      scope = element;
    }
    return { missing: `empty target "${target}"`, area: describe() };
  };

  /** Applies `action` to the element of an element target: scroll | hide | focus. */
  docShot.act = (target, action, { nth = 1 } = {}) => {
    const parts = String(target).split(' >> ');
    let scope = document, element;
    docShot.offscreen = action === 'scroll';
    try {
      for (const [index, part] of parts.entries()) {
        element = findElement(part, scope, index === parts.length - 1 ? nth : 1);
        if (!element) return { missing: `nothing visible matches "${part}"`, area: describe(scope === document ? undefined : scope) };
        scope = element;
      }
    } finally { docShot.offscreen = false; }
    if (action === 'scroll') element.scrollIntoView({ block: 'center', inline: 'nearest' });
    if (action === 'hide') element.style.setProperty('visibility', 'hidden', 'important');
    if (action === 'focus') element.focus();
    return { ok: true };
  };

  docShot.visible = visible;
  docShot.box = box;
  docShot.textBox = textBox;
  docShot.find = findElement;
  docShot.describe = describe;
  for (const [prefix, source] of resolvers) docShot.targets[prefix] = (0, eval)(`(${source})`);
  docShot.ready = true;
  return docShot.loadStores();
}

/** Installs the page helpers (again after a navigation) and the registered target prefixes. */
export async function ensurePageHelpers(page) {
  const count = await page.evaluate(() => (window.__docShot?.ready ? Object.keys(window.__docShot.targets).length : -1));
  if (count === registered.size) return;
  await page.evaluate(installPageHelpers, { stores: STORE_MODULES, resolvers: [...registered] });
}

// ── Node side ─────────────────────────────────────────────────────────────────────────────────────────────
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The page as a step found it: a screenshot in ctx.failDir. */
async function failShot(page, ctx, label) {
  if (!ctx?.failDir) return undefined;
  fs.mkdirSync(ctx.failDir, { recursive: true });
  const file = path.join(ctx.failDir, `${(ctx.name ?? 'shot').replace(/[^\w.-]+/g, '-')}.${label}.failed.png`);
  await page.screenshot({ path: file }).catch(() => {});
  return file;
}

/**
 * Where `target` is: { left, top, right, bottom, x, y } in CSS px. Throws StepTargetError (with a screenshot in
 * ctx.failDir) when nothing matches; `opts.optional` returns undefined instead. `opts.within` (a box): among
 * several matches, those inside it come first (marks prefer the picture's crop); `opts.nth`, `opts.value`.
 */
export async function locate(page, target, ctx = {}, opts = {}) {
  await ensurePageHelpers(page);
  const found = await page.evaluate(({ target, value, nth, within }) => window.__docShot.locate(target, { value, nth, within }),
    { target, value: opts.value, nth: opts.nth ?? 1, within: opts.within });
  if (!found.missing) return found;
  if (opts.optional) return undefined;
  throw new StepTargetError(`${ctx.name ? `${ctx.name}: ` : ''}${found.missing}`, { screenshot: await failShot(page, ctx, 'target'), area: found.area });
}

/** Waits until `target` is there (or gone): polls every 150 ms, up to `timeout` ms (default 15 s). */
export async function waitFor(page, target, ctx = {}, { timeout = 15000, gone = false, nth } = {}) {
  const until = Date.now() + timeout;
  let found;
  while (Date.now() < until) {
    await ensurePageHelpers(page).catch(() => {});
    found = await page.evaluate(({ target, nth }) => window.__docShot?.locate(target, { nth }), { target, nth }).catch(() => undefined);
    if (found && (gone ? found.missing : !found.missing)) return found;
    await pause(150);
  }
  throw new StepTargetError(`${ctx.name ? `${ctx.name}: ` : ''}${gone ? `"${target}" is still there` : `"${target}" did not appear`} after ${timeout} ms`,
    { screenshot: await failShot(page, ctx, 'wait'), area: found?.area });
}

/**
 * Waits until the area of `target` shows a picture, not an empty canvas: at least `min` (default 0.05) of its
 * pixels differ clearly from its most common colour (a scope trace, a rendered preview, a thumbnail).
 */
export async function waitPainted(page, target, ctx = {}, { timeout = 20000, min = 0.05 } = {}) {
  const until = Date.now() + timeout;
  let share = 0;
  while (Date.now() < until) {
    // The area may still be loading: wait for it as well.
    const box = await locate(page, target, ctx, { optional: true });
    if (!box) { await pause(300); continue; }
    const clip = { x: box.left, y: box.top, width: Math.max(1, box.right - box.left), height: Math.max(1, box.bottom - box.top) };
    const png = await page.screenshot({ type: 'png', clip });
    share = await page.evaluate(async (data) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const width = Math.min(160, bitmap.width), height = Math.max(1, Math.round(bitmap.height * width / bitmap.width));
      const canvas = new OffscreenCanvas(width, height), context = canvas.getContext('2d');
      context.drawImage(bitmap, 0, 0, width, height);
      const pixels = context.getImageData(0, 0, width, height).data, counts = new Map();
      for (let index = 0; index < pixels.length; index += 4) {
        const key = (pixels[index] >> 4) << 8 | (pixels[index + 1] >> 4) << 4 | pixels[index + 2] >> 4;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      const common = Math.max(...counts.values());
      return 1 - common / (pixels.length / 4);
    }, png.toString('base64'));
    if (share >= min) return share;
    await pause(300);
  }
  throw new StepTargetError(`${ctx.name ? `${ctx.name}: ` : ''}"${target}" still shows an empty picture after ${timeout} ms (${(share * 100).toFixed(1)} % of it differs from its main colour, wanted ${min * 100} %)`,
    { screenshot: await failShot(page, ctx, 'painted') });
}

/** The editor's tool caller: tool(name, args) → data, throwing on success: false. */
export const editorTool = (page) => async (name, input = {}) => {
  const result = await page.evaluate(([toolName, toolInput]) => window.aiTools.execute(toolName, toolInput), [name, input]);
  if (!result?.success) throw new Error(`${name}: ${result?.error ?? 'failed'}${result?.data?.errors ? ` ${JSON.stringify(result.data.errors).slice(0, 300)}` : ''}`);
  return result.data;
};

/**
 * Prepares a browser context for throwaway projects: project folders come from the browser's private file
 * system instead of the native picker, and the session does not count as product usage. Call before newPage.
 */
export const prepareContext = (context, folder = 'docs-shot') => answerFolderPicker(context, folder);

/** The absolute file of a media name (Effect Lab footage and stills, see docShotSettings.mjs). */
export function mediaFile(name) {
  const file = findMedia(name);
  if (!file) throw new Error(`Media ${name} not found in the docs footage and test images (tests/browser/effect-lab)`);
  return file;
}

// ── Media on disk ─────────────────────────────────────────────────────────────────────────────────────────
// Linked media need files with a location. importLinked copies test media into a throwaway folder of the run on
// the real disk (/tmp) and drops them on the Media panel through Chrome's own drag and drop (CDP), so the editor
// gets real disk handles, as from a file manager; deleteDiskFile deletes such a file. Under automation Chrome's
// native file picker cancels at once, so the picker answers from the browser's private storage instead (OPFS:
// diskFiles + pick, e.g. for the file a Relink chooses).
const DISK_ROUTE = '/__docshot_media/';
const runDisks = new Set();
process.once('exit', () => { for (const dir of runDisks) fs.rmSync(dir, { recursive: true, force: true }); });

/** The run's folder on the real disk (removed when the process ends). */
function runDisk(ctx) {
  if (!ctx.disk) {
    const root = path.join(process.env.DOCS_SHOT_TMP || path.join('/tmp', `docs-shot-${os.userInfo().username}`), 'disk');
    fs.mkdirSync(root, { recursive: true });
    ctx.disk = fs.mkdtempSync(path.join(root, `${String(ctx.name ?? 'shot').replace(/[^\w.-]+/g, '-')}-`));
    runDisks.add(ctx.disk);
  }
  return ctx.disk;
}

/** Copies test media into a folder of the run's real disk; returns their absolute paths. */
export function copyToRunDisk(ctx, names, folder = 'Media on disk') {
  const dir = path.join(runDisk(ctx), folder);
  fs.mkdirSync(dir, { recursive: true });
  return names.map((name) => {
    const target = path.join(dir, path.basename(name));
    fs.copyFileSync(mediaFile(name), target);
    return target;
  });
}

/** Drops files from the real disk on a target through Chrome's drag and drop, as a file manager would. */
export async function dropFiles(page, ctx, files, target) {
  const point = await locate(page, target, ctx);
  const cdp = await page.context().newCDPSession(page);
  try {
    const data = { items: [], files, dragOperationsMask: 1 };
    for (const type of ['dragEnter', 'dragOver', 'drop']) await cdp.send('Input.dispatchDragEvent', { type, x: point.x, y: point.y, data });
  } finally {
    await cdp.detach().catch(() => {});
  }
}
const routedContexts = new WeakSet();

/** Writes test media into a folder of the browser's private storage (OPFS); returns their paths ("<folder>/<file>"). */
export async function writeDiskFiles(page, names, folder = 'Media on disk') {
  const context = page.context();
  if (!routedContexts.has(context)) {
    routedContexts.add(context);
    await context.route(`**${DISK_ROUTE}**`, (route) => route.fulfill({ path: mediaFile(decodeURIComponent(new URL(route.request().url()).pathname.slice(DISK_ROUTE.length))) }));
  }
  return page.evaluate(async ({ names, folder, prefix }) => {
    let dir = await navigator.storage.getDirectory();
    for (const part of folder.split('/').filter(Boolean)) dir = await dir.getDirectoryHandle(part, { create: true });
    const written = [];
    for (const name of names) {
      const response = await fetch(`${prefix}${encodeURIComponent(name)}`);
      if (!response.ok) throw new Error(`${name}: ${response.status}`);
      const writable = await (await dir.getFileHandle(name, { create: true })).createWritable();
      await response.body.pipeTo(writable);
      written.push(`${folder}/${name}`);
    }
    return written;
  }, { names: names.map((name) => path.basename(name)), folder, prefix: DISK_ROUTE });
}

/** Queues the next file-picker answer: these disk paths (one-shot). */
export const queuePick = (page, paths) => page.evaluate((list) => { window.__docShotPick = list; }, paths);

/** Deletes a linked file: from the run's real disk if it is there ("<folder>/<file>"), else from the browser's OPFS. */
export async function deleteDiskFile(page, ctx, file) {
  const onDisk = ctx.disk && path.join(ctx.disk, file);
  if (onDisk && onDisk.startsWith(ctx.disk + path.sep) && fs.existsSync(onDisk)) {
    fs.rmSync(onDisk);
    return;
  }
  await deleteOpfsFile(page, file);
}

const deleteOpfsFile = (page, file) => page.evaluate(async (target) => {
  const parts = target.split('/');
  let dir = await navigator.storage.getDirectory();
  for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part);
  await dir.removeEntry(parts.at(-1));
}, file);

/** Waits until the Media panel lists these names (dev: through the tools, with ids; built editor: by name). */
async function waitImported(page, ctx, wanted) {
  if (ctx.build) {
    for (const name of wanted) {
      await waitFor(page, `panel:Media >> contains:${path.basename(name).replace(/\.[^.]+$/, '')}`, ctx, { timeout: 120000 });
      ctx.media[path.basename(name)] = path.basename(name);
    }
    return;
  }
  const tool = editorTool(page);
  for (let attempt = 0; attempt < 480; attempt += 1) {
    const files = (await tool('getMediaItems', {})).files ?? [];
    for (const file of files) if (!file.isImporting) ctx.media[file.name] ??= file.id;
    if (wanted.every((name) => ctx.media[path.basename(name)])) return;
    await pause(250);
  }
  throw new Error(`${ctx.name}: not imported in 2 min: ${wanted.filter((name) => !ctx.media[path.basename(name)]).join(', ')}`);
}

/**
 * Imports media linked to files on the real disk: they are copied into the run's folder and dropped on the Media
 * panel, so the project keeps links with real disk handles (no copy into the project), as from a file manager.
 */
export async function importLinked(page, ctx, names, { folder, on = 'panel:Media' } = {}) {
  await dropFiles(page, ctx, copyToRunDisk(ctx, names, folder), on);
  await waitImported(page, ctx, names);
}

/** Imports media files into the Media panel and waits until they are ready; fills ctx.media { name: id }. */
export async function importMedia(page, ctx, names) {
  const wanted = names.filter((name) => !ctx.media[path.basename(name)]);
  if (!wanted.length) return;
  const tool = editorTool(page);
  await page.setInputFiles('#media-panel-import-input', wanted.map(mediaFile));
  if (ctx.build) {
    // No tools: the file names showing in the Media panel mark them imported (ids are the names).
    for (const name of wanted) {
      await waitFor(page, `panel:Media >> contains:${path.basename(name).replace(/\.[^.]+$/, '')}`, ctx, { timeout: 120000 });
      ctx.media[path.basename(name)] = path.basename(name);
    }
    await page.locator('.project-media-copy-toast button').filter({ hasText: 'Dismiss' }).first().click({ timeout: 2500 }).catch(() => {});
    return;
  }
  for (let attempt = 0; attempt < 480; attempt += 1) {
    const files = (await tool('getMediaItems', {})).files ?? [];
    for (const file of files) if (!file.isImporting) ctx.media[file.name] ??= file.id;
    if (wanted.every((name) => ctx.media[path.basename(name)])) {
      // The "Copied into project" notice would sit over the picture: dismiss it like a user would.
      if (!ctx.keepNotices) {
        const notice = page.locator('.project-media-copy-toast button').filter({ hasText: 'Dismiss' }).first();
        await notice.click({ timeout: 2500 }).catch(() => {});
      }
      return;
    }
    await pause(250);
  }
  throw new Error(`${ctx.name}: not imported in 2 min: ${wanted.filter((name) => !ctx.media[path.basename(name)]).join(', ')}`);
}

/** New project → name → Continue, past the setup dialog and the walkthrough. */
async function createProject(page, project) {
  // A new project of a name this run already used would land in the old folder, which the editor rightly refuses
  // ("This folder already contains a project"): the old throwaway project goes first. Only the run's own
  // browser storage is touched (the folder the docs folder picker answers with).
  await page.evaluate(async (name) => {
    const folder = window.__docShotPickerFolder;
    if (!folder) return;
    const root = await navigator.storage.getDirectory();
    const parent = await root.getDirectoryHandle(folder).catch(() => null);
    if (parent) await parent.removeEntry(name, { recursive: true }).catch(() => {});
  }, project);
  await page.getByRole('button', { name: /New project/ }).click({ timeout: 60000 });
  await page.locator('form input').first().fill(project);
  await page.getByRole('button', { name: 'Continue' }).click();
  const failure = page.locator('.editor-project-error:not(.editor-project-storage-notice)');
  const failed = async () => {
    if (!await failure.first().isVisible().catch(() => false)) return;
    const text = (await failure.first().innerText()).trim();
    const known = await page.evaluate(() => Boolean(window.__docShotPickerFolder));
    throw new Error(`New project "${project}" failed: ${text}${/already contains a project/i.test(text) && !known
      ? ' (this context answers the folder picker itself; use answerFolderPicker from docShotBrowser.mjs, then openProject replaces an older project of the same name)' : ''}`);
  };
  for (let attempt = 0; attempt < 20 && await page.locator('.editor-project-backdrop').count(); attempt += 1) {
    await failed();
    await pause(500);
  }
  // Without the local API the setup dialog can stay up; the editor behind it works. A dialog with an error is
  // never hidden: that would leave the run in some other project.
  await failed();
  if (await page.locator('.editor-project-backdrop').count()) {
    await page.addStyleTag({ content: '.editor-project-backdrop, .editor-project-dialog { display: none !important; }' });
  }
  await page.getByRole('button', { name: 'End walkthrough' }).click({ timeout: 8000 }).catch(() => {});
}

/**
 * Makes the editor forget its last project, the way a new browser session starts: its folder handle (IndexedDB
 * "fsHandles", lastProject…) and its browser-storage name (localStorage) go, the recent-projects list stays.
 */
export async function forgetLastProject(page) {
  await page.evaluate(async () => {
    for (const key of Object.keys(localStorage)) {
      if (/^ms-(opfs-last-project-name|native-last-project-path)/.test(key)) localStorage.removeItem(key);
    }
    await new Promise((resolve, reject) => {
      const open = indexedDB.open('MASterSelectsDB');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        if (!db.objectStoreNames.contains('fsHandles')) { db.close(); resolve(); return; }
        const store = db.transaction('fsHandles', 'readwrite').objectStore('fsHandles');
        const keys = store.getAllKeys();
        keys.onsuccess = () => {
          for (const key of keys.result) if (String(key).startsWith('lastProject')) store.delete(key);
          store.transaction.oncomplete = () => { db.close(); resolve(); };
        };
        keys.onerror = () => reject(keys.error);
      };
    });
  });
}

/** Reloads the editor with no project open (forgetLastProject, then reload): it shows Choose project. */
export async function reloadWithoutProject(page) {
  await forgetLastProject(page);
  await page.reload();
}

/** The built editor's theme: its persisted settings, written before the page loads again (no store import there). */
async function buildTheme(page, theme) {
  const shown = () => page.evaluate(() => document.documentElement.dataset.theme);
  if (await shown() === theme) return;
  await page.evaluate((value) => {
    const stored = JSON.parse(localStorage.getItem('masterselects-settings') ?? 'null') ?? { state: {}, version: 0 };
    stored.state = { ...stored.state, theme: value };
    localStorage.setItem('masterselects-settings', JSON.stringify(stored));
  }, theme);
  await page.reload();
  await page.waitForFunction((value) => document.documentElement.dataset.theme === value, theme, { timeout: 15000 })
    .catch(async () => { throw new Error(`the built editor shows theme "${await shown()}", not "${theme}"`); });
}

// Steps that need the dev editor (window.aiTools, /src modules). In a built editor they stop with this hint.
const BUILD_ONLY = ['place', 'tool', 'store', 'module', 'layout', 'login', 'theme'];

/**
 * A fresh throwaway project in the editor at `url`: New project, the walkthrough ended, the docs theme, the
 * page helpers installed and `media` imported. Returns the step context { name, url, media, vars, last, failDir }.
 * The context must come from prepareContext (no folder picker).
 */
// The project's name shows in the title bar of every picture: a plain one, not the shot's name (which a
// "contains:" target would also find there).
export const DOC_SHOT_PROJECT = 'My project';

export async function openProject(page, { url, name = 'Docs shot', project = DOC_SHOT_PROJECT, projects, media = [], theme = docShotSettings().theme, failDir } = {}) {
  const ctx = { name, url: url.replace(/\/$/, ''), media: {}, vars: {}, last: undefined, failDir, theme };
  // A page that already shows the editor (a second project in the same browser) would reopen its last project.
  if (/^https?:/.test(page.url()) && new URL(page.url()).pathname.startsWith('/editor')) await forgetLastProject(page);
  await page.goto(`${ctx.url}/editor`);
  // A built editor (vite preview) has no window.aiTools and no /src modules: only the UI drives it (see BUILD_ONLY).
  ctx.build = !(await page.evaluate(() => Boolean(document.querySelector('script[src*="/@vite/client"]'))));
  if (ctx.build) await buildTheme(page, theme);
  // `projects`: make these projects one after another, then start at "Choose project" with them as recent
  // projects and none open (the editor reopens the last project on a reload unless it is forgotten).
  for (const [index, projectName] of (projects?.length ? projects : [project]).entries()) {
    if (index > 0) await reloadWithoutProject(page);
    await createProject(page, projectName);
  }
  if (projects?.length) {
    if (media.length) throw new Error(`${name}: "media" needs an open project; with "projects" the editor starts at Choose project`);
    await reloadWithoutProject(page);
    await page.getByRole('heading', { name: 'Choose project' }).waitFor({ timeout: 30000 });
    ctx.startScreen = true;
  }
  if (!ctx.build) {
    await page.waitForFunction(() => typeof window.aiTools?.execute === 'function', null, { timeout: 30000 });
    await applyEditorTheme(page, theme);
  }
  await ensurePageHelpers(page);
  // Every picture starts from an empty project: never from one an earlier openProject left behind.
  if (!ctx.build && !ctx.startScreen) {
    const leftovers = await page.evaluate(() => ({
      media: window.__docShot.stores.media?.getState().files.length ?? 0,
      clips: window.__docShot.stores.timeline?.getState().clips.length ?? 0,
    }));
    if (leftovers.media || leftovers.clips) {
      throw new Error(`${name}: the new project "${project}" is not empty (${leftovers.media} media, ${leftovers.clips} clips): the editor opened an older project`);
    }
  }
  if (media.length) await importMedia(page, ctx, media);
  return ctx;
}

/** Substitutes "$media:…", "$clip:…", "$last" and "$<var>.<path>" in a step's arguments. */
async function resolveArgs(page, ctx, value) {
  if (Array.isArray(value)) return Promise.all(value.map((entry) => resolveArgs(page, ctx, entry)));
  if (value && typeof value === 'object') {
    return Object.fromEntries(await Promise.all(Object.entries(value).map(async ([key, entry]) => [key, await resolveArgs(page, ctx, entry)])));
  }
  if (typeof value !== 'string' || !value.startsWith('$')) return value;
  if (value.startsWith('$media:')) {
    const file = value.slice(7);
    if (!ctx.media[file]) await importMedia(page, ctx, [file]);
    return ctx.media[file];
  }
  if (value.startsWith('$clip:')) {
    const wanted = value.slice(6);
    const id = await page.evaluate((clipName) => window.__docShot.stores.timeline?.getState().clips.find((clip) => clip.name === clipName || clip.id === clipName)?.id, wanted);
    if (!id) throw new Error(`${ctx.name}: no clip named "${wanted}" on the timeline`);
    return id;
  }
  if (value === '$last') {
    if (!ctx.last) throw new Error(`${ctx.name}: "$last" before any step added a clip`);
    return ctx.last;
  }
  const [variable, ...keys] = value.slice(1).split('.');
  if (!(variable in ctx.vars)) return value; // a literal that happens to start with $
  return keys.reduce((object, key) => object?.[key], ctx.vars[variable]);
}

/** The clip id a tool result names (addClipSegment and friends). */
const addedClip = (data) => data?.clips?.[0]?.id ?? data?.clipId ?? data?.clip?.id ?? data?.id;

const MODIFIERS = { ctrl: 'Control', control: 'Control', shift: 'Shift', alt: 'Alt', meta: 'Meta', cmd: 'Meta' };
const modifierKeys = (list = []) => list.map((key) => MODIFIERS[key.toLowerCase()] ?? key);

/**
 * A pointer that jumps (for still pictures). doc-clip passes its animated pointer with the same methods:
 * move(point, step), down(button, clickCount), up(button, clickCount), wheel(dx, dy). clickCount is the press's
 * number in a multi-click (2 for the second press of a double click); a pointer must pass it on to the page.
 */
export function instantPointer(page) {
  let at = { x: 0, y: 0 };
  return {
    async move(point, step = {}) {
      const steps = Math.max(1, Math.round((step.ms ?? 0) / 16)) || 1;
      await page.mouse.move(point.x, point.y, { steps: step.drag ? Math.max(steps, 12) : steps });
      at = point;
    },
    down: (button = 'left', clickCount = 1) => page.mouse.down({ button, clickCount }),
    up: (button = 'left', clickCount = 1) => page.mouse.up({ button, clickCount }),
    wheel: (dx, dy) => page.mouse.wheel(dx, dy),
    get position() { return at; },
  };
}

async function withModifiers(page, list, action) {
  const keys = modifierKeys(list);
  for (const key of keys) await page.keyboard.down(key);
  try { return await action(); } finally { for (const key of keys.toReversed()) await page.keyboard.up(key); }
}

/** One step (see the head of this file). */
async function runStep(page, step, ctx, pointer) {
  if (ctx.build) {
    const devOnly = BUILD_ONLY.find((key) => key in step) ?? ('script' in step && /importApp|stores\./.test(step.script) ? 'script' : null);
    if (devOnly) {
      throw new Error(`"${devOnly}" needs the dev editor (window.aiTools, /src modules); this is a built editor (${ctx.url}). `
        + 'Use the UI here: import, click, drag "panel:Media >> <file>" to a point "@x,y", menu, key, type.');
    }
    if ('panel' in step) {
      // No dock store here: click the panel's tab, or open it from the View menu.
      const tab = await locate(page, `tab:${step.panel}`, ctx, { optional: true });
      if (!tab) throw new Error(`no tab "${step.panel}" visible in the built editor; open it with { "menu": ["View", "…"] } first`);
      return pointerClick(pointer, page, tab);
    }
  }
  const tool = editorTool(page);
  const target = (value, extra = {}) => locate(page, value, ctx, { nth: step.nth, ...extra });
  const evalInPage = (body, args) => page.evaluate(async ({ body, args }) => {
    const run = new Function('docShot', 'args', `return (async () => {\n${body}\n})();`);
    return run(window.__docShot, args);
  }, { body, args });
  if ('place' in step) {
    const file = step.place;
    if (!ctx.media[file]) await importMedia(page, ctx, [file]);
    const info = (await tool('getMediaItems', {})).files?.find((item) => item.id === ctx.media[file]);
    const duration = step.duration ?? info?.duration ?? 5;
    const data = await tool('addClipSegment', { mediaFileId: ctx.media[file], trackId: step.track ?? null, startTime: step.start ?? 0,
      inPoint: step.in ?? 0, outPoint: (step.in ?? 0) + duration, ...(step.args ?? {}) });
    ctx.last = addedClip(data);
    if (step.as) ctx.vars[step.as] = data;
    return;
  }
  if ('import' in step) return importMedia(page, ctx, [step.import].flat());
  if ('importLinked' in step) return importLinked(page, ctx, [step.importLinked].flat(), { folder: step.folder, on: step.on });
  if ('dropFiles' in step) return dropFiles(page, ctx, copyToRunDisk(ctx, [step.dropFiles].flat(), step.folder), step.on ?? 'panel:Media');
  if ('diskFiles' in step) {
    const written = await writeDiskFiles(page, [step.diskFiles].flat(), step.folder);
    if (step.as) ctx.vars[step.as] = written;
    return;
  }
  if ('pick' in step) return queuePick(page, [step.pick].flat());
  if ('deleteDiskFile' in step) {
    for (const file of [step.deleteDiskFile].flat()) await deleteDiskFile(page, ctx, file);
    return;
  }
  if ('reload' in step) {
    // The editor reopens the project; wait for it like openProject does.
    await page.reload();
    if (!ctx.build) await page.waitForFunction(() => typeof window.aiTools?.execute === 'function', null, { timeout: 30000 });
    await ensurePageHelpers(page);
    if (step.wait) await waitFor(page, step.wait, ctx, { timeout: step.timeout ?? 60000 });
    return;
  }
  if ('tool' in step) {
    const data = await tool(step.tool, await resolveArgs(page, ctx, step.args ?? {}));
    if (addedClip(data) && /^add|^create|^split|^duplicate/i.test(step.tool)) ctx.last = addedClip(data);
    if (step.as) ctx.vars[step.as] = data;
    return;
  }
  if ('store' in step) {
    const [modulePath, exportName] = STORE_MODULES[step.store] ?? [step.store, step.export];
    const args = await resolveArgs(page, ctx, step.args ?? []);
    const result = await page.evaluate(async ({ modulePath, exportName, call, args, set }) => {
      const store = exportName ? (await window.__docShot.importApp(modulePath))[exportName] : undefined;
      if (!store?.getState) return { error: `no store ${exportName ?? '(name it with "export")'} in ${modulePath}` };
      if (set) { store.setState(set); return { ok: true }; }
      const action = store.getState()[call];
      if (typeof action !== 'function') return { error: `${exportName} has no action ${call}; actions: ${Object.keys(store.getState()).filter((key) => typeof store.getState()[key] === 'function').slice(0, 60).join(', ')}` };
      const value = await action(...[args].flat());
      try { return { ok: true, value: JSON.parse(JSON.stringify(value ?? null)) }; } catch { return { ok: true, value: null }; }
    }, { modulePath, exportName, call: step.call, args, set: step.set });
    if (result.error) throw new Error(`${ctx.name}: ${result.error}`);
    if (typeof result.value === 'string' && step.store === 'timeline' && /^add/.test(step.call ?? '')) ctx.last = result.value;
    if (step.as) ctx.vars[step.as] = result.value;
    return;
  }
  if ('panel' in step) {
    const result = await page.evaluate(async (name) => {
      const { PANEL_CONFIGS } = await window.__docShot.importApp('/src/types/dock.ts');
      const wanted = name.toLowerCase();
      const type = Object.entries(PANEL_CONFIGS).find(([key, config]) => key.toLowerCase() === wanted || config.title.toLowerCase() === wanted)?.[0];
      if (!type) return { error: `no panel "${name}"; panels: ${Object.values(PANEL_CONFIGS).map((config) => config.title).join(', ')}` };
      window.__docShot.stores.dock.getState().activatePanelType(type);
      return { ok: true };
    }, step.panel);
    if (result.error) throw new Error(`${ctx.name}: ${result.error}`);
    return waitFor(page, `tab:${step.panel}`, ctx, { timeout: 5000 }).catch(() => pause(300));
  }
  if ('dock' in step) {
    return page.evaluate((ratios) => { for (const [id, ratio] of Object.entries(ratios)) window.__docShot.stores.dock.getState().setSplitRatio(id, ratio); }, step.dock);
  }
  if ('layout' in step) {
    const result = await page.evaluate((name) => {
      const state = window.__docShot.stores.dock.getState();
      const layouts = [...(state.savedLayouts ?? []), ...(state.factoryLayouts ?? [])];
      const found = layouts.find((layout) => layout.id === name || layout.name?.toLowerCase() === name.toLowerCase());
      if (!found) return { error: `no saved layout "${name}"; layouts: ${layouts.map((layout) => layout.name ?? layout.id).join(', ')}` };
      state.loadSavedLayout(found.id);
      return { ok: true };
    }, step.layout);
    if (result.error) throw new Error(`${ctx.name}: ${result.error}`);
    return pause(400);
  }
  if ('theme' in step) return applyEditorTheme(page, step.theme);
  if ('login' in step) {
    const email = { dana: 'dana@example.com', ben: 'ben@example.com' }[step.login];
    if (!email) throw new Error(`${ctx.name}: login only as "dana" or "ben" (station rule)`);
    const status = await page.evaluate(async ({ email, plan }) => (await fetch('/api/auth/dev-login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, plan }) })).status, { email, plan: step.plan ?? 'pro' });
    if (status >= 400) throw new Error(`${ctx.name}: dev login answered ${status}`);
    // The editor reads the account once at start: load it again, so the menu, credits and AI panels see the login.
    const signedIn = await page.evaluate(async () => {
      const store = window.__docShot.stores.account;
      if (!store) return false;
      await store.getState().loadAccountState();
      return Boolean(store.getState().session?.authenticated);
    });
    if (!signedIn) throw new Error(`${ctx.name}: dev login answered ${status}, but the editor's account still has no session`);
    return;
  }
  if ('script' in step) {
    const value = await evalInPage(step.script, await resolveArgs(page, ctx, step.args));
    if (step.as) ctx.vars[step.as] = value;
    return;
  }
  if ('module' in step) {
    const source = fs.readFileSync(path.resolve(REPO_ROOT, step.module), 'utf8');
    if (/^\s*import\s/m.test(source)) throw new Error(`${step.module}: no import statements (the module runs in the page); use await docShot.importApp('/src/…')`);
    const body = source.replace(/export\s+default\s+(async\s+)?function\s*\w*\s*\(([^)]*)\)\s*\{/, 'return await (async function ($2) {')
      .replace(/\}\s*;?\s*$/, '})(docShot, args);');
    const value = await evalInPage(body, await resolveArgs(page, ctx, step.args));
    if (step.as) ctx.vars[step.as] = value;
    return;
  }
  if ('viewport' in step) return page.setViewportSize(step.viewport);
  if ('css' in step) return page.addStyleTag({ content: step.css });
  if ('hide' in step) {
    for (const entry of [step.hide].flat()) {
      const done = await page.evaluate(({ target, nth }) => window.__docShot.act(target, 'hide', { nth }), { target: entry, nth: step.nth ?? 1 });
      if (done.missing) throw new StepTargetError(`${ctx.name}: hide: ${done.missing}`, { screenshot: await failShot(page, ctx, 'hide'), area: done.area });
    }
    return;
  }
  if ('menu' in step) {
    for (const entry of step.menu) {
      const point = await waitFor(page, entry, ctx, { timeout: step.timeout ?? 5000 });
      await pointer.move(point, step);
      await pointer.down();
      await pointer.up();
      await pause(step.gap ?? 200);
    }
    return;
  }
  if ('click' in step || 'dblclick' in step || 'rightclick' in step) {
    const aim = step.click ?? step.dblclick ?? step.rightclick;
    const point = await target(aim);
    const button = step.rightclick ? 'right' : step.button ?? 'left';
    const count = step.dblclick ? 2 : step.count ?? 1;
    await pointer.move(point, step);
    await withModifiers(page, step.modifiers, async () => {
      for (let index = 0; index < count; index += 1) {
        // The press number goes along (clickCount): without it Chrome sends no dblclick event.
        await pointer.down(button, index + 1);
        await pointer.up(button, index + 1);
        if (index < count - 1) await pause(60);
      }
    });
    return;
  }
  if ('hover' in step || 'move' in step) return pointer.move(await target(step.hover ?? step.move), step);
  if ('drag' in step) {
    const button = step.button ?? 'left';
    const destinations = [step.to].flat();
    const slider = destinations.every((entry) => typeof entry === 'number');
    const from = slider ? await target(`slider:${step.drag}`) : await target(step.drag);
    await pointer.move(from, step);
    await withModifiers(page, step.modifiers, async () => {
      await pointer.down(button);
      for (const destination of destinations) {
        const point = slider ? await target(`slider:${step.drag}`, { value: destination }) : await target(destination);
        await pointer.move(point, { ...step, drag: true });
        if (step.holdMs) await pause(step.holdMs);
      }
      await pointer.up(button);
    });
    return;
  }
  if ('type' in step) return page.keyboard.type(String(step.type), { delay: step.delay ?? 40 });
  if ('fill' in step) {
    const point = await target(step.fill);
    await pointer.move(point, step);
    await pointer.down();
    await pointer.up();
    await page.keyboard.press('ControlOrMeta+A');
    return page.keyboard.type(String(step.value ?? ''), { delay: step.delay ?? 20 });
  }
  if ('key' in step) {
    for (const key of [step.key].flat()) await page.keyboard.press(key);
    return;
  }
  if ('scroll' in step) {
    if (step.by) {
      const point = await target(step.scroll);
      await pointer.move(point, step);
      return pointer.wheel(step.by[0] ?? 0, step.by[1] ?? 0);
    }
    const done = await page.evaluate(({ aim, nth }) => window.__docShot.act(aim, 'scroll', { nth }), { aim: step.scroll, nth: step.nth ?? 1 });
    if (done.missing) throw new StepTargetError(`${ctx.name}: scroll: ${done.missing}`, { screenshot: await failShot(page, ctx, 'scroll'), area: done.area });
    return pause(150);
  }
  if ('wait' in step) return waitFor(page, step.wait, ctx, { timeout: step.timeout, nth: step.nth });
  if ('waitPainted' in step) return waitPainted(page, step.waitPainted, ctx, step);
  if ('waitGone' in step) return waitFor(page, step.waitGone, ctx, { timeout: step.timeout, gone: true });
  if ('pause' in step) return pause(step.pause);
  throw new Error(`${ctx.name}: unknown step ${JSON.stringify(step)} (see the head of scripts/docShotSteps.mjs)`);
}

/**
 * Runs `steps` in order. `pointer`: doc-clip's animated pointer; default instantPointer. A failing step throws
 * with its index and the step itself; target misses carry a screenshot of the page (StepTargetError).
 */
/**
 * A second person: a fresh browser context (own storage, own account or none) in the same browser opens the
 * invitation link the main window shows, as someone who got the link would. Options: `link` (a CSS selector of the
 * field with the link, default the share dialog's "Invitation link") or `url`; `login` ("dana" | "ben") or none
 * for a guest; `cookie` ("name=value") set before the editor loads; `width`/`height` (default: the main window's).
 */
async function openPeer(page, ctx, { link = '[aria-label="Invitation link"]', url, login, cookie, width, height } = {}) {
  if (ctx.peerPage) throw new Error('one peer per picture: switch to it with { "window": "peer" }');
  const target = url ?? await page.locator(link).first().inputValue({ timeout: 15000 })
    .catch(() => { throw new Error(`no invitation link in "${link}" (open the share dialog and make a link first)`); });
  if (!/^https?:\/\//.test(target)) throw new Error(`"${target}" is not a link`);
  const size = page.viewportSize();
  const browser = page.context().browser();
  if (!browser) throw new Error('the page has no browser to open a second person in');
  const context = await browser.newContext({ viewport: { width: width ?? size.width, height: height ?? size.height },
    deviceScaleFactor: await page.evaluate(() => devicePixelRatio), locale: 'en-US', timezoneId: 'Europe/Berlin', acceptDownloads: true });
  await prepareContext(context, 'Projects');
  if (cookie) {
    const [name, ...value] = cookie.split(';')[0].split('=');
    await context.addCookies([{ name: name.trim(), value: value.join('=').trim(), url: ctx.url }]);
  }
  const peer = await context.newPage();
  if (ctx.onPage) ctx.onPage(peer);
  if (login) {
    const email = { dana: 'dana@example.com', ben: 'ben@example.com' }[login];
    if (!email) throw new Error('the peer logs in only as "dana" or "ben" (station rule)');
    await peer.goto(`${ctx.url}/editor`);
    const status = await peer.evaluate(async (email) => (await fetch('/api/auth/dev-login', { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, plan: 'pro' }) })).status, email);
    if (status >= 400) throw new Error(`the peer's dev login answered ${status}`);
  }
  await peer.goto(target);
  if (!ctx.build) await peer.waitForFunction(() => typeof window.aiTools?.execute === 'function', null, { timeout: 30000 });
  ctx.peerPage = peer;
  return peer;
}

// Steps that change the editor's state, not what the pointer sees: they always run in the editor's own page.
const EDITOR_STEPS = ['place', 'import', 'tool', 'store', 'panel', 'dock', 'layout', 'theme', 'login', 'module'];

/**
 * Runs the steps in order and returns the page they ended in. A step with `"popup": true` (or a size
 * `{ "width", "height" }`) waits for the window the editor opens during it (Piano Roll, Score: window.open), and
 * the next steps, crop and marks work in that window; `{ "window": "main" }` goes back, `{ "window": "popup" }`
 * to the newest window. Editor-state steps (tool, store, place, …) always run in the editor itself.
 */
export async function runSteps(page, steps = [], ctx, { pointer = instantPointer(page) } = {}) {
  ctx.mainPage ??= page;
  let current = ctx.page ?? page;
  let currentPointer = current === page ? pointer : instantPointer(current);
  const switchTo = async (next) => {
    await next.waitForLoadState('domcontentloaded').catch(() => {});
    await ensurePageHelpers(next);
    current = next; ctx.page = next;
    currentPointer = next === ctx.mainPage ? pointer : instantPointer(next);
  };
  for (const [index, step] of steps.entries()) {
    try {
      if ('peer' in step) {
        await switchTo(await openPeer(current, ctx, step.peer === true ? {} : step.peer));
        continue;
      }
      if ('window' in step && Object.keys(step).every((key) => ['window', 'optional', 'width', 'height', 'timeout'].includes(key))) {
        const pages = current.context().pages().filter((candidate) => !candidate.isClosed());
        const next = step.window === 'main' ? ctx.mainPage : step.window === 'peer' ? ctx.peerPage
          : step.window === 'popup' ? pages.filter((candidate) => candidate !== ctx.mainPage && candidate !== ctx.peerPage).at(-1) : null;
        if (!next) throw new Error(`no ${step.window === 'popup' ? 'open popup window' : step.window === 'peer' ? 'peer window (open one with a "peer" step)' : `window "${step.window}" (use "main", "peer" or "popup")`}`);
        await switchTo(next);
        if (step.width && step.height) await next.setViewportSize({ width: step.width, height: step.height });
        continue;
      }
      const editorStep = EDITOR_STEPS.some((key) => key in step);
      // The peer's window is an editor of its own; its media ids are not the main editor's.
      if (current === ctx.peerPage && ['place', 'import', 'importLinked'].some((key) => key in step)) {
        throw new Error('the peer window gets its media through the shared project: place and import only run in the main window');
      }
      const where = editorStep && current !== ctx.peerPage ? ctx.mainPage : current;
      const popup = step.popup ? where.context().waitForEvent('page', { timeout: step.timeout ?? 15000 }) : null;
      await runStep(where, step, ctx, where === ctx.mainPage ? pointer : currentPointer);
      if (popup) {
        const opened = await popup.catch(() => { throw new Error('the step opened no window ("popup": true expects one)'); });
        await switchTo(opened);
        if (typeof step.popup === 'object') await opened.setViewportSize({ width: step.popup.width, height: step.popup.height });
        await opened.waitForFunction(() => document.body && document.body.innerText.trim().length > 0, null, { timeout: 15000 }).catch(() => {});
      }
    } catch (error) {
      if (step.optional) { console.warn(`${ctx.name}: optional step ${index + 1} skipped: ${error.message.split('\n')[0]}`); continue; }
      const where = `step ${index + 1} ${JSON.stringify(step).slice(0, 160)}`;
      if (error instanceof StepTargetError) { error.message = `${where}: ${error.message}`; throw error; }
      throw new StepTargetError(`${ctx.name}: ${where}: ${error.message}`, { screenshot: await failShot(current, ctx, `step${index + 1}`) });
    }
  }
  return current;
}

// What the editor shows while it is still loading. A picture waits until none of it is visible in its crop.
export const LOADING_TEXTS = ['Building thumbnails', 'Waiting for preview', 'Loading...', 'Loading…', 'Generating thumbnails'];

/**
 * Waits until no loading text is visible inside `crop` ({ left, top, right, bottom } CSS px; default the window).
 * `shot`: { name, loading: false skips it, loadingTimeout ms (default 30000) }. Throws a StepTargetError otherwise.
 */
export async function waitLoaded(page, shot = {}, crop) {
  crop ??= { left: 0, top: 0, right: page.viewportSize()?.width ?? 1e6, bottom: page.viewportSize()?.height ?? 1e6 };
  if (shot.loading === false) return;
  const until = Date.now() + (shot.loadingTimeout ?? 30000);
  let left = [];
  do {
    left = await page.evaluate(({ texts, crop }) => {
      const found = new Set();
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent;
        const hit = texts.find((loading) => text.includes(loading));
        if (!hit || !node.parentElement) continue;
        const rect = node.parentElement.getBoundingClientRect(), style = getComputedStyle(node.parentElement);
        if (!rect.width || !rect.height || style.visibility === 'hidden' || Number(style.opacity) === 0) continue;
        if (rect.right < crop.left || rect.left > crop.right || rect.bottom < crop.top || rect.top > crop.bottom) continue;
        found.add(hit);
      }
      return [...found];
    }, { texts: LOADING_TEXTS, crop });
    if (!left.length) return;
    await pause(400);
  } while (Date.now() < until);
  throw new StepTargetError(`${shot.name}: the picture still shows "${left.join('", "')}" after ${shot.loadingTimeout ?? 30000} ms`
    + ' (still loading; "loading": false takes it anyway, "loadingTimeout" waits longer)');
}

/** One plain left click at a point. */
async function pointerClick(pointer, page, point) {
  await pointer.move(point, {});
  await pointer.down('left', 1);
  await pointer.up('left', 1);
}

/** The setup part of a recipe: the same steps; kept as its own name for doc-clip's "setup". */
export const runSetup = (page, ctx, setup = []) => runSteps(page, setup, ctx);
