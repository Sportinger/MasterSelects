// Starts the built editor in a headless browser and fails when it does not come up
// (`npm run test:build-boot`, run by Security Checks and by `npm run deploy:pages`).
//
// A circular import can work in the dev server, the unit tests and the type check and still stop the
// bundle ("Cannot access 'x' before initialization"): only the order inside the built chunks breaks it.
// `vite build` does not notice, and its circular-chunk warnings do not tell a broken build from a
// working one, so the build itself has to run. It must
//   1. reach the project selection at /editor, with the project storage worker running (browser
//      recovery open), and the project list of the phone editor at /m,
//   2. raise no uncaught error and show no "could not be loaded" notice,
//   3. load every file it asks for, and
//   4. initialize every chunk the editor can load later (panels, dialogs, effects, the phone skin), and
//   5. start in another language of the interface as well: its texts are a chunk that every module
//      using `t()` waits for (src/i18n/index.ts), which only the built bundle can get wrong.
// No GPU and no network are needed: nothing is rendered, and requests to other hosts and /api are blocked.
//
// Usage: node scripts/check-built-editor.mjs [--dist dist]
// The browser is Chrome, else Playwright's Chromium; MASTERSELECTS_E2E_BROWSER_CHANNEL picks another channel.
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { extractAssetReferences } from './retain-deployed-assets.mjs';

const START_TIMEOUT_MS = 90_000;
const CHUNK_TIMEOUT_MS = 30_000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };

/** Serves dist like production (isolation headers, the app page for routes), but a missing file is a 404. */
function serve(dist) {
  const server = createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    let file = path.join(dist, path.normalize(pathname));
    if (!path.extname(file)) file = path.join(dist, 'index.html');
    if (!file.startsWith(dist + path.sep) || !existsSync(file) || !statSync(file).isFile()) { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream',
      'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'credentialless' });
    createReadStream(file).pipe(response);
  });
  return new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', () => resolve(server)); });
}

/** Chunks the page can load with import(), found from the entry chunks. Worker scripts are not among them. */
export function findLazyChunks(dist) {
  const read = name => { const file = path.join(dist, 'assets', name); return existsSync(file) ? readFileSync(file, 'utf8') : ''; };
  const entries = [...extractAssetReferences(readFileSync(path.join(dist, 'index.html'), 'utf8'))].filter(name => name.endsWith('.js'));
  const seen = new Set(entries), lazy = new Set(), queue = [...entries];
  while (queue.length) {
    const code = read(queue.pop());
    for (const [, dynamic, name] of code.matchAll(/(?:\bfrom|\bimport(\()?)\s*["'`]\.\/([\w.-]+\.js)["'`]/g)) {
      if (dynamic) lazy.add(name);
      if (!seen.has(name)) { seen.add(name); queue.push(name); }
    }
  }
  return [...lazy].filter(name => !entries.includes(name)).sort();
}

async function launch() {
  const channel = process.env.MASTERSELECTS_E2E_BROWSER_CHANNEL?.trim();
  const options = { headless: true, args: ['--disable-gpu', '--mute-audio'] };
  if (channel) return chromium.launch({ ...options, channel });
  try { return await chromium.launch({ ...options, channel: 'chrome' }); }
  catch (chromeError) {
    try { return await chromium.launch(options); }
    catch { throw new Error(`No browser to start the build in; install Chrome or run \`npx playwright install chromium\`: ${String(chromeError.message).split('\n')[0]}`); }
  }
}

/** The pages the build must start. `isReady` runs in the page. */
const PAGES = [
  { path: '/editor', viewport: { width: 1600, height: 900 }, expected: 'the project selection with browser recovery',
    isReady: () => [...document.querySelectorAll('[role="dialog"]')].some(element => /New project/.test(element.textContent))
      && /Browser recovery/.test(document.querySelector('.toolbar-save-status')?.textContent ?? '') },
  { path: '/m', viewport: { width: 390, height: 844 }, expected: 'the phone editor\'s project list',
    isReady: () => /New project/.test(document.querySelector('main.phone-home')?.textContent ?? '') },
  // No text is asked for here: which texts are translated changes, the language of the page does not.
  { path: '/editor', language: 'de', viewport: { width: 1600, height: 900 }, expected: 'the project selection in German',
    isReady: () => document.documentElement.lang === 'de' && document.querySelector('[role="dialog"]') !== null
      && (document.querySelector('.toolbar-save-status')?.textContent ?? '') !== '' },
];

/** Initializes chunks in the started page, one after the other; runs in the page. */
async function importChunks({ names, timeout }) {
  const failures = [];
  for (const name of names) {
    const limit = new Promise((_, reject) => { setTimeout(() => reject(new Error('did not finish loading')), timeout); });
    try { await Promise.race([import(`/assets/${name}`), limit]); } catch (error) { failures.push(`${name}: ${error}`); }
  }
  return failures;
}

async function checkPage(browser, origin, { path: pagePath, language, viewport, expected, isReady }, lazyChunks) {
  const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
  if (language) await context.addInitScript(chosen => localStorage.setItem('ms.language', chosen), language);
  const problems = new Set(), consoleErrors = new Set();
  try {
    const page = await context.newPage();
    page.on('pageerror', error => problems.add(`uncaught error: ${(error.stack || error.message).split('\n').slice(0, 3).join(' ')}`));
    page.on('console', message => {
      if (message.type() !== 'error') return;
      const text = message.text().replace(/\s+/g, ' ').slice(0, 300);
      // An error boundary catches these, so they are no page errors; a part of the editor is missing all the same.
      if (/Uncaught render error/.test(text)) problems.add(text); else consoleErrors.add(text);
    });
    page.on('response', response => { if (response.status() >= 400 && response.url().startsWith(origin)) problems.add(`HTTP ${response.status()} for ${new URL(response.url()).pathname}`); });
    page.on('crash', () => problems.add('the page crashed'));
    await page.route(url => (url.origin !== origin && /^https?:$/.test(url.protocol)) || url.pathname.startsWith('/api/'), route => route.abort());
    await page.goto(origin + pagePath, { waitUntil: 'domcontentloaded' });

    const started = await page.waitForFunction(`/could not be loaded/i.test(document.body.innerText) ? 'notice' : (${isReady})() ? 'ready' : false`,
      null, { timeout: START_TIMEOUT_MS, polling: 250 }).then(handle => handle.jsonValue(), () => 'timeout');
    if (started === 'ready') {
      // Before the lazy chunks bring their styles: the sign-in and account dialogs can open on every page.
      const covered = await page.evaluate(() => { const element = document.body.appendChild(document.createElement('div')); element.className = 'whats-new-backdrop'; const { position } = getComputedStyle(element); element.remove(); return position === 'fixed'; });
      if (!covered) problems.add('the styles of the sign-in and account dialogs are missing');
      for (const failure of await page.evaluate(importChunks, { names: lazyChunks, timeout: CHUNK_TIMEOUT_MS })) problems.add(`lazily loaded chunk ${failure}`);
    } else {
      const text = (await page.evaluate(() => document.body.innerText).catch(() => '')).replace(/\s+/g, ' ').slice(0, 300);
      problems.add(started === 'notice' ? `part of the editor could not be loaded; the page shows "${text}"`
        : `${expected} did not appear within ${START_TIMEOUT_MS / 1000} s; the page shows "${text}"`);
      for (const error of consoleErrors) problems.add(`console: ${error}`);
    }
  } finally { await context.close().catch(() => {}); }
  return [...problems].map(problem => `${pagePath}${language ? ` (${language})` : ''}: ${problem}`);
}

/** Returns what is wrong with the build; an empty list means the editor starts. */
export async function checkBuiltEditor(distFolder, log = console.log) {
  const dist = path.resolve(distFolder);
  if (!existsSync(path.join(dist, 'index.html'))) return [`${dist}/index.html does not exist; build first`];
  const lazyChunks = findLazyChunks(dist);
  // Without this a changed bundle format would silently skip the whole step.
  if (!lazyChunks.length) return ['no lazily loaded chunk was found in dist/assets; update findLazyChunks to the bundle format'];
  const server = await serve(dist);
  let browser;
  try {
    browser = await launch();
    const origin = `http://127.0.0.1:${server.address().port}`;
    const problems = [];
    // The editor page also initializes the chunks of every other page, so once is enough.
    for (const page of PAGES) problems.push(...await checkPage(browser, origin, page, page === PAGES[0] ? lazyChunks : []));
    if (!problems.length) log(`[check-built-editor] ${PAGES.map(page => page.path + (page.language ? ` (${page.language})` : '')).join(', ')} start and all ${lazyChunks.length} lazily loaded chunks initialize`);
    return problems;
  } finally {
    await browser?.close().catch(() => {});
    server.closeAllConnections(); server.close();
  }
}

if (process.argv[1] && path.basename(process.argv[1]) === 'check-built-editor.mjs') {
  const index = process.argv.indexOf('--dist');
  try {
    const problems = await checkBuiltEditor(index > 0 ? process.argv[index + 1] : 'dist');
    if (problems.length) { console.error(`[check-built-editor] FAILED:\n  - ${problems.join('\n  - ')}`); process.exitCode = 1; }
  } catch (error) { console.error(`[check-built-editor] FAILED: ${error instanceof Error ? error.message : error}`); process.exitCode = 1; }
}
