import { useCollabStore } from '../../../stores/collabStore';
import { Logger } from '../../logger';

const log = Logger.create('OfflineEditor');
const CACHE = 'ms-offline-editor', PAGE = '/editor', PARALLEL = 8;
// The same pattern as scripts/retain-deployed-assets.mjs.
const ASSET = /(?:\.\/|\/?assets\/)(\w[\w.-]*\.(?:js|mjs|css|wasm|webp|jpe?g|png|svg|ttf|woff2?|gz|json))/g, PARSED = /\.(?:m?js|css)$/;
const references = (text: string): string[] => [...text.matchAll(ASSET)].map(match => `/assets/${match[1]!}`);

let saving = false;
/** Keeps the whole editor on this device, so it also opens in a network without internet. */
export async function keepEditorOffline(): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || !('caches' in window) || saving) return;
  const show = (offlineEditor: 'saving' | 'ready' | 'failed'): void => useCollabStore.setState({ offlineEditor });
  saving = true; show('saving');
  try {
    await navigator.serviceWorker.register('/collab-media-sw.js');
    const cache = await caches.open(CACHE), page = await fetch(PAGE, { cache: 'no-cache' });
    if (!page.ok) throw new Error(`The editor page answered ${page.status}`);
    const html = await page.clone().text();
    const wanted = new Set([...html.matchAll(/(?:src|href)="(\/[^"/][^"]*)"/g)].map(match => match[1]!).filter(path => /\.\w+$/.test(path))), pending = [...wanted];
    const add = (path: string): void => { if (!wanted.has(path)) { wanted.add(path); pending.push(path); } };
    for (const path of references(html)) add(path);
    while (pending.length) await Promise.all(pending.splice(0, PARALLEL).map(async path => {
      const known = path.startsWith('/assets/') ? await cache.match(path) : undefined, response = known ?? await fetch(path);
      // The pattern also finds names that are no files; a file that is really missing would fail online too.
      if (!response.ok || response.headers.get('Content-Type')?.includes('text/html')) { wanted.delete(path); return; }
      if (PARSED.test(path)) for (const next of references(await response.clone().text())) add(next);
      if (!known) await cache.put(path, response);
    }));
    // The page last: it only counts once everything it needs is here.
    await cache.put(PAGE, page);
    for (const request of await cache.keys()) { const { pathname } = new URL(request.url); if (pathname !== PAGE && !wanted.has(pathname)) await cache.delete(request); }
    show('ready');
  } catch (error) {
    const usable = await caches.open(CACHE).then(cache => cache.match(PAGE)).catch(() => undefined);
    if (!usable) log.warn('The editor could not be kept for use without internet', error);
    show(usable ? 'ready' : 'failed');
  } finally { saving = false; }
}
/** Follows the installed version on devices that keep the editor. */
export async function refreshOfflineEditor(): Promise<void> { if ('caches' in window && await caches.has(CACHE).catch(() => false)) await keepEditorOffline(); }
