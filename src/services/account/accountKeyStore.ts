/**
 * What this device keeps for the account key (docs/Features/Project-Overview.md, Account key), in IndexedDB:
 * - per account the opened key, as a CryptoKey that cannot be read out, with its id;
 * - the rooms this device knows, with their keys, so they can be sealed into the account once it is unlocked.
 *   The same keys already lie in the projects on this device.
 */
const DB_NAME = 'ms-account-key', DB_VERSION = 1, KEYS = 'keys', ROOMS = 'rooms';

export interface StoredAccountKey { userId: string; kid: string; key: CryptoKey }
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

export const readAccountKey = (userId: string) => run<StoredAccountKey>(KEYS, 'readonly', objects => objects.get(userId) as IDBRequest<StoredAccountKey>);
/** The key of this device for an account key id: the server names the kid of whoever is signed in. */
export const readAccountKeyByKid = async (kid: string): Promise<StoredAccountKey | null> =>
  ((await run<StoredAccountKey[]>(KEYS, 'readonly', objects => objects.getAll() as IDBRequest<StoredAccountKey[]>)) ?? []).find(entry => entry.kid === kid) ?? null;
export const keepAccountKey = (entry: StoredAccountKey) => run(KEYS, 'readwrite', objects => objects.put(entry));
export const forgetAccountKey = (userId: string) => run(KEYS, 'readwrite', objects => objects.delete(userId));
export const keepRoom = (room: StoredRoom) => run(ROOMS, 'readwrite', objects => objects.put(room));
export const readRooms = async (): Promise<StoredRoom[]> => (await run<StoredRoom[]>(ROOMS, 'readonly', objects => objects.getAll() as IDBRequest<StoredRoom[]>)) ?? [];
