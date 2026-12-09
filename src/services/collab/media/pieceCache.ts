import type { MediaOffer } from './mediaOffer';

const NAME = 'collab-media-pieces',
  LASTING = 'collab-media-kept',
  MAX_PIECES = 4000;
const folderOf = (version: string): string => `/collab-media-pieces/${encodeURIComponent(version)}/`,
  urlOf = (version: string, index: number): string => `${folderOf(version)}${index}`,
  offerUrl = (media: string): string => `/collab-media-offers/${encodeURIComponent(media)}`;
let count: Promise<number> | null = null;

/** Preview pieces this device already received. They play again without the other device and can be passed on. */
export async function readPiece(version: string, index: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (typeof caches === 'undefined') return null;
  try {
    for (const name of [NAME, LASTING]) {
      const found = await (await caches.open(name)).match(urlOf(version, index));
      if (found) return new Uint8Array(await found.arrayBuffer());
    }
  } catch {
    /* Fetched again. */
  }
  return null;
}
export async function keepPiece(version: string, index: number, bytes: Uint8Array<ArrayBuffer>): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(NAME),
      held = await (count ??= cache.keys().then(keys => keys.length));
    await cache.put(urlOf(version, index), new Response(bytes));
    count = Promise.resolve(held + 1);
    // The oldest pieces make room.
    if (held >= MAX_PIECES) {
      const old = (await cache.keys()).slice(0, MAX_PIECES / 10);
      await Promise.all(old.map(key => cache.delete(key)));
      count = null;
    }
  } catch {
    /* A full disk only means the piece is fetched again. */
  }
}
/** A received picture is small and the only thing to see here while its owner is away: video pieces never push it out. */
export async function keepPicture(version: string, bytes: Uint8Array<ArrayBuffer>): Promise<void> {
  if (typeof caches !== 'undefined')
    await caches
      .open(LASTING)
      .then(cache => cache.put(urlOf(version, 0), new Response(bytes)))
      .catch(() => {});
}
/** Every piece of a preview is here. */
export async function hasAllPieces(version: string, pieces: number): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  try {
    const folder = folderOf(version);
    return (
      (await (await caches.open(NAME)).keys()).filter(({ url }) => new URL(url).pathname.startsWith(folder)).length >=
      pieces
    );
  } catch {
    return false;
  }
}

/** What another device offered for a file, and whose device it was. Kept for the time when nobody is there to ask. */
export interface KeptOffer {
  offer: MediaOffer;
  from: string | null;
  /** The project folder could not take the file: it stays in browser storage. */
  browserOnly?: boolean;
}
export async function keepOffer(media: string, next: KeptOffer): Promise<void> {
  const browserOnly = next.browserOnly ?? (await readOffer(media))?.browserOnly;
  const kept: KeptOffer = { ...next, browserOnly };
  if (typeof caches !== 'undefined')
    await caches
      .open(LASTING)
      .then(cache => cache.put(offerUrl(media), new Response(JSON.stringify(kept))))
      .catch(() => {});
}
export async function readOffer(media: string): Promise<KeptOffer | null> {
  if (typeof caches === 'undefined') return null;
  try {
    const found = await (await caches.open(LASTING)).match(offerUrl(media));
    return found ? ((await found.json()) as KeptOffer) : null;
  } catch {
    return null;
  }
}
