// Shared by effect-graph-shot.mjs (--editor): pictures of node graphs that are not an effect's default graph –
// a clip's colour graph in Color Nodes, a clip node graph in the Nodes tab (Flocking, Stick Figure, Weave), a
// graph an agent built – taken from the live editor in a throwaway project, after a setup (docClipSetup.mjs).
//
// An entry of { "editor": [ … ] } in a graph shot list:
//   { "name", "sources": [media files], "place": "<file to put on the timeline>", "setup": [entries],
//     "panel": "color-nodes" | "node-workspace" (the canvas to shoot; default: the largest canvas on screen),
//     "include": [step targets also kept in the crop, e.g. "aria:Add color node"],
//     "marks": [{ "target": "node:<id or title>", "from": "left|right|above|below", "reach": 84 }],
//     "layout": "full" | "float", "viewport": { width, height }, "fit": true (the canvas' own Fit, default),
//     "maximize": true (default with "panel": that panel fills the window; false keeps the layout),
//     "alt", "caption" }
// The canvas' Fit frames the graph; the picture is cropped to the cards (and `include`), grown for the
// callouts, encoded as WebP (≤ 200 KB, ≤ 1600 px) and its figure printed with the numbered SVG overlay.
import fs from 'node:fs';
import path from 'node:path';
import { openDocProject } from './docClipProject.mjs';
import { prepareEditor } from './docClipOperation.mjs';
import { calloutOverlay, cropWithCallouts, docsFigure } from './docShotFigure.mjs';
import { docLogicalPath, findMedia } from './docShotSettings.mjs';
import { encodeDocShotWebp } from './docShotWebp.mjs';
import { waitLoaded } from './docShotSteps.mjs';
import { launchDocShotBrowser } from './docShotBrowser.mjs';

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Page side: the node canvas of the named panel (or the largest), its cards' union and its Fit button. */
function graphCanvas(panel) {
  const visible = element => { const r = element.getBoundingClientRect(); return r.width > 40 && r.height > 40; };
  const scope = panel ? [...document.querySelectorAll(`[data-panel-type="${panel}"], .dock-panel-content-inner--${panel}`)].find(visible) : document;
  const canvases = [...(scope ?? document).querySelectorAll('.node-workspace-canvas')].filter(visible)
    .toSorted((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight);
  const canvas = canvases[0];
  if (!canvas) return { missing: `no node canvas${panel ? ` in panel ${panel}` : ''} on screen`, text: (scope ?? document.body).innerText?.replace(/\s+/g, ' ').slice(0, 400) };
  // The dock pane that shows the canvas: its toolbar holds Fit, and its box is what is visible of the canvas.
  const own = canvas.closest('.dock-tab-pane') ?? canvas.parentElement;
  const fit = [...own.querySelectorAll('button')].find(button => button.textContent.trim() === 'Fit' || button.getAttribute('aria-label') === 'Fit');
  const cards = [...canvas.querySelectorAll('.node-workspace-node, .node-workspace-group')].map(card => card.getBoundingClientRect()).filter(rect => rect.width && rect.height);
  const c = canvas.getBoundingClientRect(), p = own.getBoundingClientRect();
  const area = { left: Math.max(c.left, p.left), top: Math.max(c.top, p.top), right: Math.min(c.right, p.right), bottom: Math.min(c.bottom, p.bottom) };
  if (!cards.length) return { missing: 'the node canvas shows no cards', text: own.innerText?.replace(/\s+/g, ' ').slice(0, 400) };
  return { canvas: area, hasFit: Boolean(fit), fitIndex: fit ? [...document.querySelectorAll('button')].indexOf(fit) : -1,
    cards: { left: Math.min(...cards.map(r => r.left)), top: Math.min(...cards.map(r => r.top)), right: Math.max(...cards.map(r => r.right)), bottom: Math.max(...cards.map(r => r.bottom)) } };
}

/** Takes every `editor` entry of `listFile` (only `only` names); returns { results, failures }. */
export async function editorGraphShots(listFile, { url, out, only, recordShot }) {
  const list = JSON.parse(fs.readFileSync(listFile, 'utf8'));
  const entries = (list.editor ?? []).filter(entry => !only || only.includes(entry.name));
  const results = [], failures = [];
  for (const entry of entries) {
    const viewport = entry.viewport ?? { width: 1600, height: 1000 };
    const shot = await launchDocShotBrowser({ name: 'editor-graph', window: viewport });
    try {
      const context = await shot.browser.newContext({ viewport, deviceScaleFactor: entry.scale ?? 2, acceptDownloads: true });
      await context.addInitScript(() => {
        window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('doc-graph', { create: true });
        Object.defineProperty(Navigator.prototype, 'doNotTrack', { configurable: true, get: () => '1' });
      });
      const page = await context.newPage();
      const sources = (entry.sources ?? (entry.place ? [entry.place] : [])).map(name => {
        const found = findMedia(name);
        if (!found) throw new Error(`${entry.name}: media ${name} not found`);
        return found;
      });
      const project = await openDocProject(page, { url, sources, place: entry.place });
      // The graph's panel fills the window (the editor's own maximize), unless "maximize": false.
      const setup = [...(entry.setup ?? []), ...(entry.panel && entry.maximize !== false ? [{ panel: entry.panel }, { maximize: entry.panel }] : [])];
      const editor = await prepareEditor(page, { ...entry, properties: entry.properties ?? false }, project, { viewport, setup });
      await page.mouse.move(viewport.width - 4, viewport.height - 4);
      await pause(entry.settle ?? 2000);
      let found = await page.evaluate(graphCanvas, entry.panel);
      if (found.missing) throw new Error(`${entry.name}: ${found.missing}${found.text ? ` — the panel shows: "${found.text}"` : ''}`);
      if (entry.fit !== false && found.hasFit) {
        await page.locator('button').nth(found.fitIndex).click();
        await page.mouse.move(viewport.width - 4, viewport.height - 4);
        await pause(1200);
        found = await page.evaluate(graphCanvas, entry.panel);
      }
      const extra = [];
      for (const target of entry.include ?? []) extra.push((await editor.locate(target)).box);
      const pad = entry.pad ?? 18, c = found.canvas;
      const boxes = [found.cards, ...extra];
      let crop = { left: Math.max(c.left, Math.min(...boxes.map(b => b.left)) - pad), top: Math.max(extra.length ? 0 : c.top, Math.min(...boxes.map(b => b.top)) - pad),
        right: Math.min(c.right, Math.max(...boxes.map(b => b.right)) + pad), bottom: Math.min(c.bottom, Math.max(...boxes.map(b => b.bottom)) + pad) };
      const marks = entry.marks ?? [];
      const markBoxes = [];
      for (const mark of marks) markBoxes.push((await editor.locate(mark.target)).box);
      if (marks.length) crop = cropWithCallouts({ layout: entry.layout ?? 'full', crop, boxes: markBoxes, marks, bounds: { left: 0, top: 0, right: viewport.width, bottom: viewport.height } });
      // Node previews still saying "Waiting for preview" (or another loading text) hold the picture back.
      await waitLoaded(page, entry, crop);
      await page.addStyleTag({ content: '#doc-clip-pointer, #doc-clip-keys { display: none !important; }' });
      const png = await page.screenshot({ type: 'png', clip: { x: crop.left, y: crop.top, width: crop.right - crop.left, height: crop.bottom - crop.top } });
      const encoded = await encodeDocShotWebp(page, png, { maxBytes: entry.maxBytes ?? 200000, maxPixelWidth: 1600 });
      fs.mkdirSync(out, { recursive: true });
      const file = path.join(out, `${entry.name}.webp`);
      fs.writeFileSync(file, encoded.buffer);
      recordShot?.(entry.name, file);
      const figure = docsFigure({ file: docLogicalPath(file), alt: entry.alt ?? entry.name, caption: entry.caption ?? '',
        svg: marks.length ? calloutOverlay({ name: entry.name, layout: entry.layout ?? 'full', crop, boxes: markBoxes, marks }) : '', classes: 'docs-shot--graph' });
      results.push({ shot: entry.name, file: path.relative(process.cwd(), file), pixels: `${encoded.width}x${encoded.height}`, bytes: encoded.size, quality: encoded.quality, figure });
    } catch (error) {
      failures.push(`${entry.name}: ${error.message}`);
    } finally {
      await shot.close();
    }
  }
  return { results, failures };
}
