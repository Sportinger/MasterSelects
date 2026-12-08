const NAME = 'collab-media-pieces', MAX_PIECES = 4000;
const urlOf = (version: string, index: number): string => `/collab-media-pieces/${encodeURIComponent(version)}/${index}`;
let count: Promise<number> | null = null;

/** Preview pieces this device already received. They play again without the other device and can be passed on. */
export async function readPiece(version: string, index: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (typeof caches === 'undefined') return null;
  try { const found = await (await caches.open(NAME)).match(urlOf(version, index)); return found ? new Uint8Array(await found.arrayBuffer()) : null; } catch { return null; }
}
export async function keepPiece(version: string, index: number, bytes: Uint8Array<ArrayBuffer>): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(NAME), held = await (count ??= cache.keys().then(keys => keys.length));
    await cache.put(urlOf(version, index), new Response(bytes)); count = Promise.resolve(held + 1);
    // The oldest pieces make room.
    if (held >= MAX_PIECES) { const old = (await cache.keys()).slice(0, MAX_PIECES / 10); await Promise.all(old.map(key => cache.delete(key))); count = null; }
  } catch { /* A full disk only means the piece is fetched again. */ }
}
