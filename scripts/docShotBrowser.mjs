// The browser every docs picture and clip is taken in: Google Chrome on the machine's real GPU, without a
// window on the desktop and without sound. Shared by effect-editor-shot.mjs, effect-graph-shot.mjs,
// effect-lab.mjs, doc-clip.mjs, ui-shot.mjs and tutorialBrowser.mjs.
//
//   import { launchDocShotBrowser } from './docShotBrowser.mjs';
//   const shot = await launchDocShotBrowser({ window: { width: 1600, height: 1000 } });
//   const context = await shot.browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 });
//   …
//   await shot.close();
//
// How: Chrome runs inside `gamescope --backend headless` (a compositor of its own with no output), as an X11
// client with ANGLE on Vulkan, and Playwright drives it over CDP. Measured on the AMD Radeon 890M (RADV,
// 2026-12-11): this is the only window-less mode whose WebGPU canvases reach the screenshot. Chrome's own
// --headless=new finds the Radeon adapter too, but a WebGPU canvas never composites there (the page shows
// white where the canvas drew), so the editor preview would be blank; without Vulkan flags headless has no
// adapter at all. Every launch checks both: the WebGPU adapter is not a software one (llvmpipe, SwiftShader,
// lavapipe) and a WebGPU canvas cleared to orange shows orange in a screenshot. Anything else aborts the run.
//
// Each launch has its own profile under /tmp (RAM), removed on close, its own gamescope and its own DevTools
// port, so any number of runs can work side by side; nothing is shared but the GPU. Chrome always runs with
// --mute-audio. Downloads land in the run's folder, never in ~/Downloads.
//
// Environment: DOCS_SHOT_TMP (parent folder of the run folders, default /tmp/docs-shot-<user>),
// DOCS_SHOT_KEEP_PROFILE=1 (keep the run folder for a look afterwards).
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

/** Software WebGPU or GL: pictures from it show no real preview, so a run stops instead. */
const SOFTWARE = /llvmpipe|swiftshader|lavapipe|softpipe|software|microsoft basic/i;

/** Chrome switches of every docs browser (no window: gamescope; no sound: --mute-audio; English dates and numbers: --lang). */
export const DOC_SHOT_CHROME_ARGS = Object.freeze([
  '--mute-audio', '--lang=en-US', '--no-first-run', '--no-default-browser-check', '--password-store=basic', '--disable-sync',
  '--ozone-platform=x11', '--use-gl=angle', '--use-angle=vulkan',
  '--enable-features=Vulkan,DefaultANGLEVulkan,VulkanFromANGLE', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist',
  '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-session-crashed-bubble',
  '--hide-crash-restore-bubble', '--disable-features=Translate,MediaRouter,OptimizationHints',
]);

const tmpRoot = () => process.env.DOCS_SHOT_TMP || path.join('/tmp', `docs-shot-${os.userInfo().username}`);
const which = (tool) => spawnSync('sh', ['-c', `command -v ${tool}`], { encoding: 'utf8' }).stdout.trim();

/** Chrome's own download folder for the profile, so a download never ends up in ~/Downloads. */
function seedProfile(profile, downloads) {
  const file = path.join(profile, 'Default', 'Preferences');
  if (fs.existsSync(file)) {
    try {
      const prefs = JSON.parse(fs.readFileSync(file, 'utf8'));
      prefs.download = { ...prefs.download, default_directory: downloads, prompt_for_download: false };
      fs.writeFileSync(file, JSON.stringify(prefs));
    } catch { /* a profile Chrome is writing: leave it */ }
    return;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ download: { default_directory: downloads, prompt_for_download: false },
    browser: { has_seen_welcome_page: true }, profile: { exit_type: 'Normal' } }));
}

/** A tiny page of its own origin (WebGPU needs a secure context: localhost is one) for the GPU check. */
async function probeServer() {
  const html = `<!doctype html><body style="margin:0;background:#fff"><canvas id=c width=64 height=64 style="width:64px;height:64px"></canvas><script>
window.probe = async () => {
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) return { adapter: null };
  const device = await adapter.requestDevice();
  const context = document.getElementById('c').getContext('webgpu');
  context.configure({ device, format: navigator.gpu.getPreferredCanvasFormat(), alphaMode: 'opaque' });
  const encoder = device.createCommandEncoder();
  encoder.beginRenderPass({ colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 1, g: 0.5, b: 0, a: 1 } }] }).end();
  device.queue.submit([encoder.finish()]);
  await device.queue.onSubmittedWorkDone();
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const gl = document.createElement('canvas').getContext('webgl2');
  const debug = gl?.getExtension('WEBGL_debug_renderer_info');
  const info = adapter.info ?? {};
  return { adapter: [info.vendor, info.architecture, info.device, info.description].filter(Boolean).join(' ') || 'unnamed adapter',
    gl: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : null };
};</script>`;
  const server = http.createServer((request, response) => { response.setHeader('content-type', 'text/html'); response.end(html); });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://localhost:${server.address().port}/`, close: () => server.close() };
}

/**
 * Checks the GPU of a running docs browser: a hardware WebGPU adapter whose canvas reaches a screenshot.
 * Returns { adapter, gl }; throws with a clear message otherwise.
 */
export async function checkDocShotGpu(browser) {
  const server = await probeServer();
  const context = await browser.newContext({ viewport: { width: 200, height: 200 } });
  try {
    const page = await context.newPage();
    await page.goto(server.url);
    let found;
    // Right after the launch, requestAdapter() answers null for a moment.
    for (let attempt = 0; attempt < 30 && !found?.adapter; attempt += 1) {
      found = await page.evaluate(() => window.probe()).catch((error) => ({ adapter: null, error: error.message }));
      if (!found.adapter) await page.waitForTimeout(500);
    }
    if (!found?.adapter) throw new Error(`docs browser: no WebGPU adapter in 15 s${found?.error ? ` (${found.error})` : ''}. Check the Vulkan driver (vulkaninfo --summary).`);
    if (SOFTWARE.test(found.adapter) || SOFTWARE.test(found.gl ?? '')) {
      throw new Error(`docs browser: software rendering (WebGPU "${found.adapter}", GL "${found.gl}"), not the hardware GPU. Pictures from it are worthless; stop and report it.`);
    }
    const png = await page.screenshot({ clip: { x: 16, y: 16, width: 8, height: 8 } });
    const pixel = await page.evaluate(async (data) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height), context2d = canvas.getContext('2d');
      context2d.drawImage(bitmap, 0, 0);
      return [...context2d.getImageData(4, 4, 1, 1).data];
    }, png.toString('base64'));
    if (!(pixel[0] > 230 && pixel[1] > 100 && pixel[1] < 160 && pixel[2] < 30)) {
      throw new Error(`docs browser: the WebGPU canvas does not reach the screenshot (pixel ${pixel.slice(0, 3).join(',')} instead of orange) on "${found.adapter}". The editor preview would be blank.`);
    }
    return found;
  } finally {
    await context.close().catch(() => {});
    server.close();
  }
}

/** Live docs browsers of this process, stopped when it exits. */
const live = new Set();
let exitHooked = false;
function hookExit() {
  if (exitHooked) return;
  exitHooked = true;
  const stopAll = () => { for (const run of live) run.kill(); };
  process.on('exit', stopAll);
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(signal, () => { stopAll(); process.exit(128 + (signal === 'SIGINT' ? 2 : signal === 'SIGTERM' ? 15 : 1)); });
  }
}

/**
 * Starts a docs browser. `window`: the size of gamescope's screen and of Chrome's window in CSS px (make it at
 * least as large as the largest viewport of the run; default 1600 × 1000). `profile`: a profile folder to use and
 * keep (tutorials resume a checkpoint copy); default a fresh one in the run folder, removed on close. `kiosk`: the
 * page fills the window without tabs or address bar (for a default-context page at the window's size).
 * `checkGpu` (default true): the adapter and canvas check above. `name`: a word for the run folder.
 * Returns { browser, context, page, adapter, gl, runDir, downloads, close }: `context`/`page` are Chrome's own
 * first tab (persistent profile, no emulation); new contexts via browser.newContext() get their own storage.
 */
export async function launchDocShotBrowser({ window: size = { width: 1600, height: 1000 }, profile, kiosk = false,
  checkGpu = true, name = 'shot', args = [], url = 'about:blank' } = {}) {
  if (process.platform !== 'linux') throw new Error('docs browser: needs Linux with gamescope (the window-less real-GPU Chrome)');
  const gamescope = which('gamescope');
  const chrome = which('google-chrome-stable') || which('google-chrome');
  if (!gamescope) throw new Error('docs browser: gamescope is not installed (sudo apt install gamescope); without it Chrome would open a window or render without the GPU');
  if (!chrome) throw new Error('docs browser: Google Chrome is not installed (google-chrome-stable)');
  fs.mkdirSync(tmpRoot(), { recursive: true });
  const runDir = fs.mkdtempSync(path.join(tmpRoot(), `${name.replace(/[^\w.-]+/g, '-')}-${process.pid}-`));
  const userDataDir = profile ? path.resolve(profile) : path.join(runDir, 'profile');
  const downloads = path.join(runDir, 'downloads');
  fs.mkdirSync(downloads, { recursive: true });
  fs.mkdirSync(userDataDir, { recursive: true });
  // A Chrome that crashed leaves its lock behind, and the next launch on that profile then fails.
  for (const lock of ['SingletonLock', 'SingletonSocket', 'SingletonCookie']) fs.rmSync(path.join(userDataDir, lock), { force: true });
  seedProfile(userDataDir, downloads);
  const width = Math.ceil(size.width), height = Math.ceil(size.height);
  const chromeArgs = [...DOC_SHOT_CHROME_ARGS, `--user-data-dir=${userDataDir}`, '--remote-debugging-port=0',
    '--window-position=0,0', `--window-size=${width},${height}`, ...(kiosk ? ['--kiosk'] : []), ...args, url];
  const child = spawn('nice', ['-n', '19', gamescope, '--backend', 'headless', '-W', String(width), '-H', String(height), '--', chrome, ...chromeArgs],
    { detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, DOCS_SHOT_RUN: runDir } });
  const logFile = path.join(runDir, 'chrome.log');
  const log = fs.openSync(logFile, 'a');
  let stopped = false;
  const run = {
    kill() {
      if (stopped) return;
      stopped = true;
      try { process.kill(-child.pid, 'SIGTERM'); } catch { /* already gone */ }
      setTimeout(() => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ } }, 3000).unref();
    },
  };
  live.add(run);
  hookExit();
  const endpoint = await new Promise((resolve, reject) => {
    let text = '';
    const timer = setTimeout(() => reject(new Error(`docs browser: Chrome did not open its DevTools port in 30 s (log: ${logFile})`)), 30000);
    const take = (chunk) => {
      fs.writeSync(log, chunk);
      text = `${text}${chunk}`.slice(-20000);
      const match = text.match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    };
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`docs browser: gamescope/Chrome ended with ${code} before it was ready (log: ${logFile})`)); });
  }).catch((error) => { run.kill(); throw error; });
  // Keep the log flowing (a full pipe would stall Chrome).
  child.stdout.on('data', (chunk) => fs.writeSync(log, chunk));
  child.stderr.on('data', (chunk) => fs.writeSync(log, chunk));
  let browser;
  const close = async () => {
    // Browser.close quits Chrome the normal way, so a kept profile is flushed to disk; gamescope ends with it.
    if (browser?.isConnected()) {
      const cdp = await browser.newBrowserCDPSession().catch(() => undefined);
      await cdp?.send('Browser.close').catch(() => {});
    }
    for (let wait = 0; wait < 40; wait += 1) {
      try { process.kill(-child.pid, 0); } catch { break; }
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    await browser?.close().catch(() => {});
    run.kill();
    live.delete(run);
    // Give Chrome a moment to let go of the profile before it is removed.
    for (let wait = 0; wait < 20; wait += 1) {
      try { process.kill(-child.pid, 0); } catch { break; }
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    fs.closeSync(log);
    // A given profile lives outside the run folder and stays.
    if (!process.env.DOCS_SHOT_KEEP_PROFILE) fs.rmSync(runDir, { recursive: true, force: true });
  };
  try {
    browser = await chromium.connectOverCDP(endpoint, { timeout: 30000 });
    const context = browser.contexts()[0];
    const page = context.pages()[0] ?? await context.newPage();
    const gpu = checkGpu ? await checkDocShotGpu(browser) : { adapter: undefined, gl: undefined };
    return { browser, context, page, adapter: gpu.adapter, gl: gpu.gl, runDir, downloads, close };
  } catch (error) {
    await close();
    throw error;
  }
}

/**
 * Lets a window-less browser make editor projects: the folder picker (which nobody can answer without a window)
 * answers with a folder of the context's private file system, and the session does not count as product usage.
 * Call before the context's first page. docShotPage does it; ui-shot does it through docShotSteps.prepareContext.
 */
export async function answerFolderPicker(context, folder = 'docs-shot') {
  await context.addInitScript((name) => {
    window.__docShotPickerFolder = name;
    window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle(name, { create: true });
    // The file picker answers with files a step queued (window.__docShotPick: paths in the origin-private file
    // system, the "disk" of a docs run), as real FileSystemFileHandles; with nothing queued it is cancelled.
    window.showOpenFilePicker = async () => {
      const paths = window.__docShotPick;
      window.__docShotPick = null;
      if (!paths?.length) {
        console.warn('[docShot] file picker opened with no queued answer: cancelled (queue one with a "pick" step)');
        throw new DOMException('The user aborted a request.', 'AbortError');
      }
      const root = await navigator.storage.getDirectory();
      return Promise.all(paths.map(async (file) => {
        const parts = file.split('/');
        let dir = root;
        for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part);
        return dir.getFileHandle(parts.at(-1));
      }));
    };
    Object.defineProperty(Navigator.prototype, 'doNotTrack', { configurable: true, get: () => '1' });
  }, folder);
}

/**
 * A docs browser with one fresh context: { browser, context, page, adapter, close }. `viewport` and
 * `deviceScaleFactor` go to the context; the window is made large enough for the viewport. Further options
 * (acceptDownloads, …) go to browser.newContext. The folder picker is answered (answerFolderPicker), so
 * "New project" works without a window.
 */
export async function docShotPage({ viewport = { width: 1600, height: 900 }, deviceScaleFactor = 1, name, contextOptions = {}, ...launch } = {}) {
  const shot = await launchDocShotBrowser({ name, window: { width: Math.max(viewport.width, 800), height: Math.max(viewport.height, 600) }, ...launch });
  try {
    const context = await shot.browser.newContext({ viewport, deviceScaleFactor, acceptDownloads: true, locale: 'en-US', ...contextOptions });
    await answerFolderPicker(context, name ?? 'docs-shot');
    const page = await context.newPage();
    return { ...shot, context, page };
  } catch (error) {
    await shot.close();
    throw error;
  }
}

// `node scripts/docShotBrowser.mjs`: launches once, prints the adapter, closes (a quick check of the machine).
if (import.meta.url === `file://${process.argv[1]}`) {
  const started = Date.now();
  const shot = await launchDocShotBrowser({ name: 'check' });
  console.log(`docs browser ok: WebGPU "${shot.adapter}", GL "${shot.gl}", ${Date.now() - started} ms`);
  await shot.close();
}
