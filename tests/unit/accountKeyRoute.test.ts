// @vitest-environment node
import { readFileSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { onRequest as keyRoute, ACCOUNT_KEY_FETCH_LIMIT } from '../../functions/api/account/key';
import { onRequest as projects } from '../../functions/api/collab/projects';
import { onRequest as entry } from '../../functions/api/collab/projects/[id]';
import { noteAccountRoom } from '../../functions/lib/accountRooms';
import { accountIdentity } from '../../functions/lib/collabIdentity';
import type { AppD1Database } from '../../functions/lib/env';
import { createAccountKey, importAccountKey, lockWithPassphrase, openForRoom, sealForRoom } from '../../src/services/account/accountKeyCrypto';
import { addUsers, d1 } from './support/cloudStorageDb';

const ROOM = 'room-aaaaaaaaaa-0000000001', OTHER = 'room-bbbbbbbbbb-0000000002', ORIGIN = 'https://editor.test', SECRET = { SESSION_SECRET: 'test-session-secret' };

describe('the account key on the server: stored wrapped, never opened', () => {
  let db: AppD1Database, sqlite: DatabaseSync, members: Set<string>, kv: Map<string, string>;
  const COLLAB_ROOM = {
    idFromName: (name: string) => name,
    get: (room: string) => ({ fetch: async (request: Request) => {
      const member = request.headers.get('X-Collab-Member') ?? '';
      return Response.json({ role: members.has(`${room}:${member}`) ? 'edit' : null, members: 2 });
    } }),
  };
  const env = () => ({ ...SECRET, COLLAB_SHARING: 'on', COLLAB_ROOM, DB: db, KV: { get: async (key: string) => kv.get(key) ?? null, put: async (key: string, value: string) => { kv.set(key, value); } } });
  const call = async (handler: typeof keyRoute, path: string, user: string | null, body?: object, params: Record<string, string> = {}) => {
    const request = new Request(`${ORIGIN}${path}`, body ? { method: 'PUT', headers: { Origin: ORIGIN, 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { method: 'GET' });
    const response = await handler({ request, env: env(), params, data: { user: user ? { id: user } : null } } as never);
    return { status: response.status, body: await response.json() as Record<string, unknown> };
  };
  const join = async (room: string, user: string) => members.add(`${room}:${(await accountIdentity(SECRET as never, room, { id: user }, null)).memberId}`);

  beforeEach(() => {
    ({ db, sqlite } = d1()); addUsers(sqlite, 'ann', 'bob');
    for (const name of ['0035_account_rooms', '0036_account_key']) sqlite.exec(readFileSync(new URL(`../../migrations/${name}.sql`, import.meta.url), 'utf8'));
    (db as unknown as { batch: (statements: { run(): Promise<unknown> }[]) => Promise<unknown[]> }).batch = async statements => { for (const statement of statements) await statement.run(); return []; };
    members = new Set(); kv = new Map();
  });

  it('keeps the passphrase lock, hands it back, and keeps sealed entries the server cannot read', async () => {
    await join(ROOM, 'ann'); await noteAccountRoom(db, 'ann', ROOM, true);
    expect((await call(keyRoute, '/api/account/key', 'ann')).body).toEqual({ kid: null });
    const { kid, raw } = await createAccountKey(), key = await importAccountKey(raw);
    const lock = await lockWithPassphrase(kid, raw, 'a long passphrase', 1000);
    const sealed = await sealForRoom(key, kid, ROOM, { name: 'Frida Trailer', key: 'room-key', sharedByMe: true, updatedAt: 1 });
    expect((await call(keyRoute, '/api/account/key', 'ann', { kid, previousKid: null, locks: [lock], entries: [{ roomId: ROOM, sealed }] })).status).toBe(200);
    const fetched = await call(keyRoute, '/api/account/key?locks=1', 'ann');
    expect(fetched.body).toEqual({ kid, locks: [lock] });
    const stored = JSON.stringify(sqlite.prepare('SELECT * FROM account_key_locks').all()) + JSON.stringify(sqlite.prepare('SELECT * FROM account_rooms').all());
    expect(stored).not.toMatch(/Frida|room-key|a long passphrase/);
    const listed = await call(projects, '/api/collab/projects', 'ann');
    expect(listed.body.kid).toBe(kid);
    const project = (listed.body.projects as Array<{ sealed: never }>)[0]!;
    expect(await openForRoom(key, ROOM, project.sealed)).toMatchObject({ name: 'Frida Trailer', key: 'room-key' });
    // Another account sees nothing of it.
    expect((await call(keyRoute, '/api/account/key?locks=1', 'bob')).body).toEqual({ kid: null, locks: [] });
  });

  it('limits how often the locks are handed out, so passphrases cannot be tried here', async () => {
    for (let index = 0; index < ACCOUNT_KEY_FETCH_LIMIT.limit; index += 1) expect((await call(keyRoute, '/api/account/key?locks=1', 'ann')).status).toBe(200);
    expect((await call(keyRoute, '/api/account/key?locks=1', 'ann')).status).toBe(429);
    expect((await call(keyRoute, '/api/account/key', 'ann')).status).toBe(200);
  });

  it('replaces the key only from the key it started from, and drops entries of the old key', async () => {
    await join(ROOM, 'ann'); await noteAccountRoom(db, 'ann', ROOM, true);
    const first = await createAccountKey(), second = await createAccountKey();
    const lock1 = await lockWithPassphrase(first.kid, first.raw, 'first passphrase', 1000), lock2 = await lockWithPassphrase(second.kid, second.raw, 'second passphrase', 1000);
    const sealed = await sealForRoom(await importAccountKey(first.raw), first.kid, ROOM, { name: 'x' });
    await call(keyRoute, '/api/account/key', 'ann', { kid: first.kid, locks: [lock1], entries: [{ roomId: ROOM, sealed }] });
    expect((await call(keyRoute, '/api/account/key', 'ann', { kid: second.kid, previousKid: null, locks: [lock2] })).status).toBe(409);
    expect((await call(keyRoute, '/api/account/key', 'ann', { kid: second.kid, previousKid: first.kid, locks: [lock2] })).status).toBe(200);
    expect(sqlite.prepare('SELECT sealed FROM account_rooms').all()).toEqual([{ sealed: null }]);
    // A lock for another key, or an entry under another key, is refused.
    expect((await call(keyRoute, '/api/account/key', 'ann', { kid: second.kid, locks: [lock1] })).status).toBe(400);
  });

  it('takes a sealed entry for a room only from a member and only under the current key', async () => {
    const { kid, raw } = await createAccountKey(), key = await importAccountKey(raw);
    await call(keyRoute, '/api/account/key', 'ann', { kid, locks: [await lockWithPassphrase(kid, raw, 'a long passphrase', 1000)] });
    const sealed = await sealForRoom(key, kid, OTHER, { name: 'y' });
    expect((await call(entry, `/api/collab/projects/${OTHER}`, 'ann', { sealed }, { id: OTHER })).status).toBe(403);
    await join(OTHER, 'ann');
    expect((await call(entry, `/api/collab/projects/${OTHER}`, 'ann', { sealed }, { id: OTHER })).status).toBe(200);
    expect((await call(entry, `/api/collab/projects/${OTHER}`, 'ann', { sealed: { ...sealed, kid: 'e'.repeat(32) } }, { id: OTHER })).status).toBe(409);
    expect(sqlite.prepare('SELECT room_id, sealed_kid FROM account_rooms').all()).toEqual([{ room_id: OTHER, sealed_kid: kid }]);
  });
});
