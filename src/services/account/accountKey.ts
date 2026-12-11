/**
 * The account key of the project overview in the browser (docs/Features/Project-Overview.md, Account key): set a
 * passphrase, unlock a device with it, and seal this device's shared projects into the account.
 */
import type { AccountKeyRecord, SealedRecord, SealedRoomEntry } from '../../collab/accountKeyFormat';
import type { AccountProject } from '../../collab/accountProjects';
import { msg } from '../../i18n';
import { getRecentProjects } from '../project/recentProjects';
import {
  createAccountKey, importAccountKey, lockWithPassphrase, openForRoom, openPassphraseLock, sealForRoom, PASSPHRASE_MIN_CHARS, UnknownLockError,
} from './accountKeyCrypto';
import { keepAccountKey, readAccountKey, readAccountKeyByKid, readRooms, type StoredAccountKey, type StoredRoom } from './accountKeyStore';

/** No key yet; a key exists but this device cannot open it; or this device holds it. */
export type AccountKeyState = 'none' | 'locked' | 'unlocked';
export const ACCOUNT_KEY_CHANGED_EVENT = 'masterselects-account-key-changed';
const SEALED_HASHES_KEY = 'ms-account-sealed';

const changed = () => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(ACCOUNT_KEY_CHANGED_EVENT)); };

export class AccountKeyError extends Error {
  readonly code: 'short' | 'wrong' | 'busy' | 'changed' | 'failed';
  constructor(code: AccountKeyError['code'], message: string) { super(message); this.code = code; }
}

/** The state for the overview: `serverKid` comes with the account's project list. */
export async function readAccountKeyState(userId: string, serverKid: string | null | undefined): Promise<{ state: AccountKeyState; key: StoredAccountKey | null }> {
  const local = await readAccountKey(userId);
  if (!serverKid) return { state: 'none', key: null };
  return local?.kid === serverKid ? { state: 'unlocked', key: local } : { state: 'locked', key: null };
}

async function request<T>(url: string, init?: RequestInit): Promise<{ status: number; body: T | null }> {
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...init }).catch(() => null);
  if (!response) return { status: 0, body: null };
  return { status: response.status, body: await response.json().catch(() => null) as T | null };
}
const put = (body: unknown): RequestInit => ({ method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** Name and place of a room this device knows, from its recent projects. */
function entryFor(room: StoredRoom): SealedRoomEntry | null {
  const recent = getRecentProjects().find(entry => entry.repositoryId === room.repositoryId);
  if (!recent) return null;
  return { name: recent.name, ...(room.key ? { key: room.key } : {}), sharedByMe: room.sharedByMe, place: room.place, updatedAt: recent.lastOpenedAt };
}

/**
 * Sets the passphrase, first or anew. It always makes a new account key: a device keeps its key only in a form that
 * cannot be read out, so it cannot wrap it again. A device that holds the old key moves every sealed entry over;
 * without it, what was sealed is lost except what this device can seal again. Other devices enter the new passphrase once.
 */
export async function setPassphrase(userId: string, passphrase: string, account: { kid: string | null; projects: readonly AccountProject[] }, keep: StoredAccountKey | null): Promise<void> {
  if (passphrase.length < PASSPHRASE_MIN_CHARS) throw new AccountKeyError('short', msg('The passphrase is too short.'));
  const fresh = await createAccountKey(), kid = fresh.kid, key = await importAccountKey(fresh.raw);
  const entries: { roomId: string; sealed: SealedRecord }[] = [];
  const sealedHere = new Set<string>();
  // Entries sealed under the key this device holds move to the new key.
  if (keep) {
    for (const project of account.projects) {
      if (!project.sealed || project.sealed.kid !== keep.kid) continue;
      const entry = await openForRoom<SealedRoomEntry>(keep.key, project.roomId, project.sealed);
      if (entry) { entries.push({ roomId: project.roomId, sealed: await sealForRoom(key, kid, project.roomId, entry) }); sealedHere.add(project.roomId); }
    }
  }
  const listed = new Set(account.projects.map(project => project.roomId));
  for (const room of await readRooms()) {
    const entry = !sealedHere.has(room.roomId) && listed.has(room.roomId) ? entryFor(room) : null;
    if (entry) entries.push({ roomId: room.roomId, sealed: await sealForRoom(key, kid, room.roomId, entry) });
  }
  const lock = await lockWithPassphrase(kid, fresh.raw, passphrase);
  const answer = await request<AccountKeyRecord & { error?: string }>('/api/account/key', put({ kid, previousKid: account.kid, locks: [lock], entries }));
  if (answer.status === 409) throw new AccountKeyError('changed', msg('Another device changed the passphrase meanwhile. Open the list again.'));
  if (answer.status !== 200) throw new AccountKeyError('failed', msg('The passphrase could not be saved. Try again.'));
  await keepAccountKey({ userId, kid, key });
  changed();
}

/** Opens the account key on this device with the passphrase. */
export async function unlockAccountKey(userId: string, passphrase: string): Promise<void> {
  const answer = await request<AccountKeyRecord>('/api/account/key?locks=1');
  if (answer.status === 429) throw new AccountKeyError('busy', msg('Too many tries. Wait an hour, then try again.'));
  if (answer.status !== 200 || !answer.body?.kid) throw new AccountKeyError('failed', msg('The passphrase could not be checked. Try again.'));
  for (const lock of answer.body.locks) {
    if (lock.kind !== 'passphrase' || lock.kid !== answer.body.kid) continue;
    const key = await openPassphraseLock(lock, passphrase).catch(error => { if (error instanceof UnknownLockError) return null; throw error; });
    if (key) { await keepAccountKey({ userId, kid: lock.kid, key }); changed(); return; }
  }
  throw new AccountKeyError('wrong', msg('That passphrase does not open your projects.'));
}

/** Opens the sealed entries of the account's projects with the key of this device. */
export async function openSealedEntries(key: StoredAccountKey, projects: readonly AccountProject[]): Promise<Map<string, SealedRoomEntry>> {
  const opened = new Map<string, SealedRoomEntry>();
  await Promise.all(projects.map(async project => {
    if (project.sealed?.kid !== key.kid) return;
    const entry = await openForRoom<SealedRoomEntry>(key.key, project.roomId, project.sealed);
    if (entry && typeof entry.name === 'string') opened.set(project.roomId, entry);
  }));
  return opened;
}

function readSealed(): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(SEALED_HASHES_KEY) ?? '{}') as Record<string, string>; } catch { return {}; }
}
/** Which room was last sealed under which key, with what, so an unchanged entry is not sent again. */
function rememberSealed(pairs: [roomId: string, stamp: string][]): void {
  try { localStorage.setItem(SEALED_HASHES_KEY, JSON.stringify({ ...readSealed(), ...Object.fromEntries(pairs) })); } catch { /* sent again next time */ }
}

/**
 * Seals this device's shared projects into the account where their entry is missing or changed. Quiet: an entry that
 * does not go up now goes up the next time a shared project connects or the overview opens.
 */
export async function sealKnownRooms(userId?: string): Promise<void> {
  // Without a user id the server says whose key it is (401 when signed out): the device's key with that kid seals.
  let key: StoredAccountKey | null | undefined;
  if (userId) key = await readAccountKey(userId);
  else {
    const answer = await request<{ kid: string | null }>('/api/account/key');
    key = answer.status === 200 && answer.body?.kid ? await readAccountKeyByKid(answer.body.kid) : null;
  }
  if (!key) return;
  const known = readSealed();
  for (const room of await readRooms()) {
    const entry = entryFor(room);
    if (!entry) continue;
    const stamp = `${key.kid}:${entry.name}:${entry.key ?? ''}:${entry.sharedByMe}:${entry.place}`;
    if (known[room.roomId] === stamp) continue;
    const answer = await request(`/api/collab/projects/${encodeURIComponent(room.roomId)}`, put({ sealed: await sealForRoom(key.key, key.kid, room.roomId, entry) }));
    if (answer.status === 200) rememberSealed([[room.roomId, stamp]]);
  }
}
