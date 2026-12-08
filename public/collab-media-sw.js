// Lets media elements read files that live on another device of a shared project. The page fetches the bytes; this
// worker answers /collab-media/. On devices that keep the editor for networks without internet (offlineEditor.ts) it also
// opens the kept copy when the server cannot be reached. Pages always come from the network first.
self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', event => { event.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', event => {
  const [, area, page, id] = new URL(event.request.url).pathname.split('/');
  if (area === 'collab-media') { event.respondWith(answer(event.request, page, id)); return; }
  const { request } = event, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || request.headers.has('Range')) return;
  if (request.mode === 'navigate' && (area === 'editor' || area === 'review')) event.respondWith(fetch(request).catch(error => kept('/editor', error)));
  // Names in /assets/ contain a hash of the content, so a kept file is always the right one.
  else if (area === 'assets') event.respondWith(caches.match(url.pathname).then(file => file ?? fetch(request)));
  else if (page === undefined && url.pathname.includes('.')) event.respondWith(fetch(request).catch(error => kept(url.pathname, error)));
});
async function kept(path, error) { const file = await caches.match(path); if (file) return file; throw error; }
function answer(request, page, id) {
  return new Promise(resolve => {
    const range = /bytes=(\d+)-(\d*)/.exec(request.headers.get('Range') ?? ''), start = range ? Number(range[1]) : 0, key = `${id}:${Math.random()}`;
    const line = new BroadcastChannel(`collab-media:${page}`);
    const finish = response => { clearTimeout(timer); line.close(); resolve(response); };
    const timer = setTimeout(() => finish(Response.error()), 120000);
    request.signal?.addEventListener('abort', () => finish(Response.error()));
    line.onmessage = ({ data }) => {
      if (data.answer !== key) return;
      if (!data.bytes) { finish(new Response(null, { status: 404 })); return; }
      // Only a part: the player asks for the next one when it needs it.
      const headers = { 'Content-Type': data.type, 'Content-Length': String(data.bytes.byteLength), 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'Cross-Origin-Resource-Policy': 'same-origin' };
      finish(range ? new Response(data.bytes, { status: 206, headers: { ...headers, 'Content-Range': `bytes ${start}-${start + data.bytes.byteLength - 1}/${data.size}` } }) : new Response(data.bytes, { headers }));
    };
    line.postMessage({ ask: key, id, start, end: range?.[2] ? Number(range[2]) + 1 : null, whole: !range });
  });
}
