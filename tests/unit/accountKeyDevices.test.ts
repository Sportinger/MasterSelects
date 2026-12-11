// @vitest-environment node
// Three devices of one account against the real key route: changing the passphrase keeps the account key, so a
// device that is unlocked stays unlocked, other locks stay, and the old passphrase no longer opens a new device.
import { readFileSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { onRequest as keyRoute } from '../../functions/api/account/key';
import type { AppD1Database } from '../../functions/lib/env';
import { unwrapForDevice, type DeviceWrappedKey } from '../../src/services/account/accountKeyCrypto';
import { addUsers, d1 } from './support/cloudStorageDb';

// The device store in memory, one per device; the wrap under the device key is the real one.
const devices = vi.hoisted(() => ({ current: 'A', kept: new Map<string, Map<string, unknown>>() }));
vi.mock('../../src/services/account/accountKeyStore', async () => {
  const crypto = await import('../../src/services/account/accountKeyCrypto');
  const here = () => { let map = devices.kept.get(devices.current); if (!map) devices.kept.set(devices.current, map = new Map()); return map; };
  const read = (userId: string) => here().get(userId) as (DeviceWrappedKey & { userId: string }) | undefined;
  const open = async (kept: (DeviceWrappedKey & { userId: string }) | undefined) => {
    const raw = kept ? await crypto.unwrapForDevice(kept) : null;
    return kept && raw ? { userId: kept.userId, kid: kept.kid, key: await crypto.importAccountKey(raw) } : null;
  };
  return {
    readAccountKey: (userId: string) => open(read(userId)),
    readAccountKeyByKid: (kid: string) => open([...here().values()].find(entry => (entry as DeviceWrappedKey).kid === kid) as never),
    readAccountKeyBytes: async (userId: string) => { const kept = read(userId), raw = kept ? await crypto.unwrapForDevice(kept) : null; return kept && raw ? { kid: kept.kid, raw } : null; },
    keepAccountKey: async (userId: string, kid: string, raw: Uint8Array<ArrayBuffer>) => { here().set(userId, { userId, ...await crypto.wrapForDevice(kid, raw) }); },
    readRooms: async () => [],
    keepRoom: async () => {},
  };
});
vi.mock('../../src/services/project/recentProjects', () => ({ getRecentProjects: () => [] }));

const { readAccountKey, readAccountKeyBytes } = await import('../../src/services/account/accountKeyStore');
const { readAccountKeyState, setPassphrase, unlockAccountKey, replaceAccountKey } = await import('../../src/services/account/accountKey');

const ORIGIN = 'https://editor.test';
let db: AppD1Database, sqlite: DatabaseSync, kv: Map<string, string>;
vi.stubGlobal('fetch', async (input: string, init: RequestInit = {}) => {
  const request = new Request(new URL(input, ORIGIN), { ...init, headers: { ...init.headers as Record<string, string>, Origin: ORIGIN } });
  return keyRoute({ request, env: { DB: db, KV: { get: async (key: string) => kv.get(key) ?? null, put: async (key: string, value: string) => { kv.set(key, value); } } }, params: {}, data: { user: { id: 'ann' } } } as never);
});
const on = (device: string) => { devices.current = device; };
const serverKid = async () => ((await (await fetch('/api/account/key')).json()) as { kid: string | null }).kid;
const account = async () => ({ kid: await serverKid(), projects: [] });

beforeEach(() => {
  ({ db, sqlite } = d1()); addUsers(sqlite, 'ann');
  for (const name of ['0035_account_rooms', '0036_account_key']) sqlite.exec(readFileSync(new URL(`../../migrations/${name}.sql`, import.meta.url), 'utf8'));
  (db as unknown as { batch: (statements: { run(): Promise<unknown> }[]) => Promise<unknown[]> }).batch = async statements => { for (const statement of statements) await statement.run(); return []; };
  kv = new Map(); devices.kept.clear(); on('A');
});

describe('one account key on several devices', () => {
  it('a new passphrase locks the same key anew: device B stays unlocked, the old passphrase does not open device C', async () => {
    on('A'); await setPassphrase('ann', 'first passphrase', await account(), null);
    const kid = await serverKid();
    on('B'); await unlockAccountKey('ann', 'first passphrase');
    expect((await readAccountKeyState('ann', kid)).state).toBe('unlocked');

    on('A'); await setPassphrase('ann', 'second passphrase', await account(), await readAccountKey('ann'));
    expect(await serverKid()).toBe(kid);
    on('B'); expect((await readAccountKeyState('ann', await serverKid())).state).toBe('unlocked');

    on('C');
    await expect(unlockAccountKey('ann', 'first passphrase')).rejects.toMatchObject({ code: 'wrong' });
    await unlockAccountKey('ann', 'second passphrase');
    expect((await readAccountKeyBytes('ann'))?.kid).toBe(kid);
    on('A'); const a = await readAccountKeyBytes('ann');
    on('C'); expect((await readAccountKeyBytes('ann'))?.raw).toEqual(a?.raw);
  }, 30_000);

  it('keeps a lock of another kind (a later passkey or device link) when the passphrase changes', async () => {
    on('A'); await setPassphrase('ann', 'first passphrase', await account(), null);
    const [passphraseLock] = (await (await fetch('/api/account/key?locks=1')).json() as { locks: Array<Record<string, unknown>> }).locks;
    const deviceLock = { ...passphraseLock, lockId: 'd'.repeat(32), kind: 'device' };
    await fetch('/api/account/key', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kid: passphraseLock!.kid, previousKid: passphraseLock!.kid, locks: [deviceLock] }) });
    await setPassphrase('ann', 'second passphrase', await account(), await readAccountKey('ann'));
    const kinds = (sqlite.prepare('SELECT kind FROM account_key_locks ORDER BY kind').all() as Array<{ kind: string }>).map(row => row.kind);
    expect(kinds).toEqual(['device', 'passphrase']);
  }, 30_000);

  it('a forgotten passphrase on a locked device makes a new key: the other devices are locked out', async () => {
    on('A'); await setPassphrase('ann', 'first passphrase', await account(), null);
    const kid = await serverKid();
    on('B'); await replaceAccountKey('ann', 'a new passphrase', await account(), null);
    expect(await serverKid()).not.toBe(kid);
    on('A'); expect((await readAccountKeyState('ann', await serverKid())).state).toBe('locked');
  }, 30_000);

  it('the device wrap is what is kept, never the bytes of the key', async () => {
    on('A'); await setPassphrase('ann', 'first passphrase', await account(), null);
    const kept = devices.kept.get('A')!.get('ann') as DeviceWrappedKey;
    expect(kept.deviceKey.extractable).toBe(false);
    expect(await unwrapForDevice(kept)).toEqual((await readAccountKeyBytes('ann'))?.raw);
    expect(Object.keys(kept).toSorted()).toEqual(['deviceKey', 'iv', 'kid', 'userId', 'wrapped']);
  }, 30_000);
});
