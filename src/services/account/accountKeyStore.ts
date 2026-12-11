import { importAccountKey, unwrapForDevice, wrapForDevice, type DeviceWrappedKey } from './accountKeyCrypto';

/**
 * What this device keeps for the account key (docs/Features/Project-Overview.md, Account key), in IndexedDB:
 * - per account the account key wrapped under a key of this device that cannot be read out (`wrapForDevice`);
 * - the rooms this device knows, with their keys, so they can be sealed into the account once it is unlocked.
 *   The same keys already lie in the projects on this device.
 */
const DB_NAME = 'ms-account-key', DB_VERSION = 1, KEYS = 'keys', ROOMS = 'rooms';

/** The account key opened for use: it seals and opens, and cannot be read out. */
export interface StoredAccountKey { userId: string; kid: string; key: CryptoKey }
interface KeptAccountKey extends DeviceWrappedKey { userId: string }
export interface StoredRoom { roomId: string; repositoryId: string; key?: string; sharedByMe: boolean; place: 'folder' | 'browser' }

function open(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise(resolve => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(KEYS)) db.createObjectStore(KEYS, { keyPath: 'userId' });
      if (!db.objectStoreNames.contains(ROOMS)) db.createObjectStore(ROOMS, { keyPath: 'roomId' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
}

async function run<T>(store: string, mode: IDBTransactionMode, action: (objects: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  const db = await open();
  if (!db) return null;
  try {
    return await new Promise<T | null>(resolve => {
      const request = action(db.transaction(store, mode).objectStore(store));
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => resolve(null);
    });
  } finally { db.close(); }
}

const readKept = (userId: string) => run<KeptAccountKey>(KEYS, 'readonly', objects => objects.get(userId) as IDBRequest<KeptAccountKey>);
async function opened(kept: KeptAccountKey | null | undefined): Promise<StoredAccountKey | null> {
  const raw = kept?.deviceKey ? await unwrapForDevice(kept) : null;
  return kept && raw ? { userId: kept.userId, kid: kept.kid, key: await importAccountKey(raw) } : null;
}
export const readAccountKey = async (userId: string): Promise<StoredAccountKey | null> => opened(await readKept(userId));
/** The key of this device for an account key id: the server names the kid of whoever is signed in. */
export const readAccountKeyByKid = async (kid: string): Promise<StoredAccountKey | null> =>
  opened(((await run<KeptAccountKey[]>(KEYS, 'readonly', objects => objects.getAll() as IDBRequest<KeptAccountKey[]>)) ?? []).find(entry => entry.kid === kid));
/** The account key's bytes, only to lock it anew (a new passphrase); never kept outside the device wrap. */
export async function readAccountKeyBytes(userId: string): Promise<{ kid: string; raw: Uint8Array<ArrayBuffer> } | null> {
  const kept = await readKept(userId), raw = kept?.deviceKey ? await unwrapForDevice(kept) : null;
  return kept && raw ? { kid: kept.kid, raw } : null;
}
export async function keepAccountKey(userId: string, kid: string, raw: Uint8Array<ArrayBuffer>): Promise<void> {
  const kept: KeptAccountKey = { userId, ...await wrapForDevice(kid, raw) };
  await run(KEYS, 'readwrite', objects => objects.put(kept));
}
export const forgetAccountKey = (userId: string) => run(KEYS, 'readwrite', objects => objects.delete(userId));
export const keepRoom = (room: StoredRoom) => run(ROOMS, 'readwrite', objects => objects.put(room));
export const readRooms = async (): Promise<StoredRoom[]> => (await run<StoredRoom[]>(ROOMS, 'readonly', objects => objects.getAll() as IDBRequest<StoredRoom[]>)) ?? [];
