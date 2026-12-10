// Real browsers for shared-project checks: one browser with its own profile on disk per person, signed in by a test cookie.
// Shared by check-shared-editing.mjs and check-shared-typing.mjs. Every browser starts muted.
import { mkdtempSync, rmSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { sleep } from './editorTabs.mjs';

export const until = async (text, test, ms = 60_000) => {
  const start = Date.now();
  while (!await test().catch(() => false)) { if (Date.now() - start > ms) throw new Error(`${text}: not within ${ms / 1000} s`); await sleep(100); }
};
export const endGuide = (page) => page.getByRole('button', { name: 'End walkthrough' }).click({ timeout: 4000 }).catch(() => {});
export const live = (page) => page.evaluate(async () => (await import('/src/stores/collabStore.ts')).useCollabStore.getState().connection === 'live');

/**
 * `gpu`: windows on the current display with its real graphics card; without it the picture is computed on the CPU.
 * `lan`: only the own network (a helper binary), the room server is not reachable.
 */
export function sharedBrowsers({ url, gpu = false, lan = false }) {
  const contexts = [], folders = [];
  /** `features`: the parts of working together this person's server offers (default: what the server says). */
  async function browserOf(name, { features } = {}) {
    const folder = mkdtempSync('/var/tmp/ms-shared-editing-'); folders.push(folder);
    const context = await chromium.launchPersistentContext(folder, { channel: 'chrome', headless: !gpu, viewport: { width: 1000, height: 640 },
      args: ['--mute-audio', '--enable-unsafe-webgpu', '--enable-features=Vulkan', ...(gpu ? ['--use-angle=vulkan', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'] : ['--use-webgpu-adapter=swiftshader']), '--disable-features=WebRtcHideLocalIpsWithMdns', '--js-flags=--expose-gc'] });
    contexts.push(context);
    await context.addCookies([{ name: 'collab-test-user', value: name, url }]);
    const plan = { id: 'free', label: 'Free', monthlyCredits: 0 };
    await context.route('**/api/me', route => route.fulfill({ json: { session: { authenticated: true, provider: 'dev' }, user: { id: name, email: `${name}@test.invalid` }, billing: plan, plan: 'free', creditBalance: 0, entitlements: {} } }));
    await context.route('**/api/billing/summary', route => route.fulfill({ json: { creditBalance: 0, creditMeterReference: 0, entitlements: {}, hostedAIEnabled: false, plan, recentCredits: [], subscription: null, user: null } }));
    if (lan) await context.route('**/api/collab/**', route => route.abort());
    context.features = features;
    await context.route('**/api/collab/status', async route => {
      if (!context.features) return route.fallback();
      const response = await route.fetch(), body = await response.json();
      return route.fulfill({ response, json: { ...body, features: context.features } });
    });
    await context.addInitScript(() => {
      // The dev server loads hundreds of modules: past the default 250 entries a later one (Yjs) would not be listed.
      performance.setResourceTimingBufferSize(100_000);
      delete window.showDirectoryPicker;
      if (!localStorage.getItem('ms.collab.features')) localStorage.setItem('ms.collab.features', 'review,variants,assistants,picture,network,show');
      localStorage.setItem('ms.announcement.sharing', '1');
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
  /** Ann's page shares the open project under her name. */
  async function share(page, name) {
    await page.evaluate(async () => (await import('/src/stores/collabStore.ts')).useCollabStore.getState().setDialog('share'));
    await page.getByLabel(/Your name/).fill(name); await page.getByRole('button', { name: 'Share project' }).click(); await until(`${name} is live`, () => live(page));
  }
  /** `host` makes an invitation link; `page` follows it and joins as `name`. `origin`: open the link on another server (an older build). */
  async function join(host, page, name, { origin, expectLive = true } = {}) {
    // The sharing window closes after a join; open it again for the next invitation.
    const invite = host.getByRole('button', { name: /^(Copy link|New link|Create link)$/ });
    if (!await invite.isVisible()) await host.evaluate(async () => (await import('/src/stores/collabStore.ts')).useCollabStore.getState().setDialog('share'));
    await invite.click(); await sleep(500);
    const link = new URL(await host.getByLabel('Invitation link').inputValue());
    await page.goto(origin ? `${origin}${link.pathname}${link.search}${link.hash}` : link.href);
    await page.getByLabel(/Your name/).fill(name, { timeout: 60_000 }); await page.getByRole('button', { name: 'Continue', exact: true }).click(); await page.getByRole('button', { name: 'Join', exact: true }).click({ timeout: 90_000 });
    if (expectLive) { await until(`${name} is live`, () => live(page)); await endGuide(page); }
  }
  async function close() {
    for (const context of contexts) await context.close().catch(() => {});
    for (const folder of folders) rmSync(folder, { recursive: true, force: true });
  }
  return { browserOf, openPage, share, join, close, contexts };
}
