// Opens the editor in real tabs of one headless browser, from one or two builds or from a running dev server.
// Shared by check-tab-handover.mjs and check-tabs-random.mjs.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { chromium } from '@playwright/test';

const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
export const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
export const argument = (name) => { const at = process.argv.indexOf(`--${name}`); return at < 0 ? undefined : process.argv[at + 1]; };

/** Says what the tab shows when the project does not open. */
export async function untilReady(page, ready) {
  try { await page.waitForFunction(ready, null, { timeout: 60_000 }); } catch {
    const state = await Promise.race([sleep(5000).then(() => 'the page does not answer'), page.evaluate(() => {
      const media = window.__mediaStoreModule?.useMediaStore.getState();
      return JSON.stringify({ compositions: media?.compositions.map(comp => comp.name), progress: media?.projectLoadProgress, text: document.body.innerText.slice(0, 600) });
    }).catch(String)]);
    throw new Error(`The project did not open within a minute: ${state}`);
  }
}

/** `dists`: folders by version letter. `dev`: origin of a dev server instead, where pages can also import source modules. */
export async function startEditorTabs({ dists = {}, dev, channel }) {
  for (const [version, folder] of Object.entries(dists)) {
    dists[version] = path.resolve(folder);
    if (!existsSync(path.join(dists[version], 'index.html'))) { console.error(`No build in ${dists[version]}`); process.exit(2); }
  }
  // Like production after a deploy: one current version, the assets of all.
  let current = Object.keys(dists)[0];
  const server = dev ? null : createServer((request, response) => {
    const url = decodeURIComponent(request.url.split('?')[0]);
    if (url.startsWith('/api/')) {
      const session = url === '/api/me';
      response.writeHead(session ? 200 : 404, { 'content-type': 'application/json' });
      response.end(session ? JSON.stringify({ session: { authenticated: false }, user: null, billing: null, credits: null, entitlements: {} }) : '{}');
      return;
    }
    const candidates = [current, ...Object.keys(dists)].map(version => path.join(dists[version], path.normalize(url)));
    const file = candidates.find(candidate => existsSync(candidate) && statSync(candidate).isFile()) ?? path.join(dists[current], 'index.html');
    response.writeHead(200, {
      'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache',
      'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'credentialless',
    });
    createReadStream(file).pipe(response);
  });
  if (server) await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = dev ?? `http://localhost:${server.address().port}`;
  const browser = await chromium.launch({ channel: channel ?? 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-webgpu-adapter=swiftshader'] });
  const endWalkthrough = (page) => page.getByRole('button', { name: 'End walkthrough' }).click({ timeout: 1000 }).catch(() => {});
  return {
    browser,
    /** `ready`: a check in the page that the project is open, instead of waiting a fixed time. */
    async openTab(context, version = current, ready) {
      current = version;
      const page = await context.newPage();
      // Without folder access a new project goes into browser storage.
      await page.addInitScript(() => { delete window.showDirectoryPicker; });
      await page.goto(`${origin}/editor`);
      await page.waitForSelector('.toolbar-save-status', { state: 'attached', timeout: 60_000 });
      if (ready) { await untilReady(page, ready); return page; }
      await sleep(3500);
      await endWalkthrough(page);
      return page;
    },
    async createProject(page, name = 'Handover') {
      await page.getByRole('button', { name: /New project/ }).first().click();
      await page.locator('form input').first().fill(name);
      await page.getByRole('button', { name: /^Continue/ }).click();
      await page.waitForSelector('.editor-project-backdrop', { state: 'detached', timeout: 20_000 });
      await sleep(2000);
      await endWalkthrough(page);
    },
    async close() { await browser.close(); server?.close(); },
  };
}
