// @vitest-environment node
import { readFileSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { onRequest as projects } from '../../functions/api/collab/projects';
import { onRequest as door } from '../../functions/api/collab/rooms/[id]';
import { ACCOUNT_ROOMS_ASKED, ACCOUNT_ROOMS_LIMIT, noteAccountRoom } from '../../functions/lib/accountRooms';
import { accountIdentity } from '../../functions/lib/collabIdentity';
import type { AppD1Database } from '../../functions/lib/env';
import { COLLAB_SUBPROTOCOL } from '../../src/collab/room/roomProtocol';
import { addUsers, d1 } from './support/cloudStorageDb';

const ROOM_A = 'room-aaaaaaaaaa-0000000001', ROOM_B = 'room-bbbbbbbbbb-0000000002', ROOM_C = 'room-cccccccccc-0000000003';
const ORIGIN = 'https://editor.test', SECRET = { SESSION_SECRET: 'test-session-secret' };

describe('the shared projects of an account', () => {
  let db: AppD1Database, sqlite: DatabaseSync, roles: Record<string, Record<string, string>>, oldRoom: boolean, waiting: Promise<unknown>[];
  const memberOf = async (room: string, user: string) => (await accountIdentity(SECRET as never, room, { id: user }, null)).memberId;
  const COLLAB_ROOM = {
    idFromName: (name: string) => name,
    get: (room: string) => ({ fetch: async (request: Request) => {
      const question = request.headers.get('X-Collab-Internal'), member = request.headers.get('X-Collab-Member') ?? '';
      if (question === 'member' && !oldRoom) return Response.json({ role: roles[room]?.[member] ?? null, members: Object.keys(roles[room] ?? {}).length });
      if (question === 'member') return new Response('Unknown question', { status: 400 });
      if (question === 'role') return Response.json({ role: roles[room]?.[member] ?? null });
      if (request.method === 'POST') return new Response(null, { status: 201 });
      return new Response(null, { status: 200 });
    } }),
  };
  const env = (sharing = 'on') => ({ ...SECRET, COLLAB_SHARING: sharing, COLLAB_FEATURES: 'review,cloud', COLLAB_ROOM, DB: db });
  const list = async (user: string | null, sharing = 'on') => {
    const response = await projects({ request: new Request(`${ORIGIN}/api/collab/projects`), env: env(sharing), params: {}, data: { user: user ? { id: user } : null } } as never);
    return { status: response.status, body: await response.json() as { available: boolean; projects: Array<Record<string, unknown>> } };
  };

  beforeEach(async () => {
    ({ db, sqlite } = d1()); addUsers(sqlite, 'ann', 'bob');
    sqlite.exec(readFileSync(new URL('../../migrations/0035_account_rooms.sql', import.meta.url), 'utf8'));
    roles = {
      [ROOM_A]: { [await memberOf(ROOM_A, 'ann')]: 'manage', [await memberOf(ROOM_A, 'bob')]: 'edit' },
      [ROOM_B]: { [await memberOf(ROOM_B, 'bob')]: 'manage' },
    };
    oldRoom = false; waiting = [];
  });

  it('notes the account at the door when it opens a room, and lists it with role and members', async () => {
    const request = new Request(`${ORIGIN}/api/collab/rooms/${ROOM_A}`, { method: 'POST', headers: { Origin: ORIGIN, 'X-Collab-Hello': COLLAB_SUBPROTOCOL } });
    const response = await door({ request, env: env(), params: { id: ROOM_A }, data: { user: { id: 'ann' } }, waitUntil: (promise: Promise<unknown>) => waiting.push(promise) } as never);
    expect(response.status).toBe(201);
    await Promise.all(waiting);
    const { body } = await list('ann');
    expect(body).toEqual({ available: true, kid: null, projects: [expect.objectContaining({ roomId: ROOM_A, role: 'manage', created: true, members: 2, cloud: null })] });
  });

  it('drops a room the account no longer belongs to, and asks older rooms for the role', async () => {
    await noteAccountRoom(db, 'ann', ROOM_A, false);
    await noteAccountRoom(db, 'ann', ROOM_B, false);
    oldRoom = true;
    const { body } = await list('ann');
    expect(body.projects).toEqual([expect.objectContaining({ roomId: ROOM_A, role: 'manage', created: false, members: null })]);
    expect(sqlite.prepare('SELECT room_id FROM account_rooms WHERE user_id = ?').all('ann')).toEqual([{ room_id: ROOM_A }]);
  });

  it('lists rooms the account pays cloud storage for, with tier, size and standing, but never names', async () => {
    sqlite.prepare("INSERT INTO cloud_projects (room_id, payer_user_id, tier, day_max_bytes, previous_day_max_bytes, enabled_at, updated_at, unpaid_since) VALUES (?, 'ann', 'originals', ?, 0, '2026-12-01', '2026-12-01', ?)")
      .run(ROOM_C, 3 * 1024 ** 3, new Date().toISOString());
    sqlite.prepare("INSERT INTO cloud_media_objects (room_id, name, kind, bytes, upload_id, uploaded_by, created_at) VALUES (?, 'n1', 'original', 10, 'up-1', 'ann', '2026-12-01')").run(ROOM_C);
    const { body } = await list('ann');
    expect(body.projects).toEqual([expect.objectContaining({
      roomId: ROOM_C, role: null, cloud: { tier: 'originals', payer: 'you', bytes: 3 * 1024 ** 3, standing: 'grace', uploading: 1, locked: false },
    })]);
    expect(JSON.stringify(body)).not.toMatch(/name/i);
  });

  it('keeps the subrequests of a long list bounded: a few queries, and only the newest rooms asked', async () => {
    const ids = Array.from({ length: ACCOUNT_ROOMS_LIMIT + 20 }, (_, index) => `room-${String(index).padStart(10, '0')}-0000000000`);
    for (const [index, id] of ids.entries()) {
      roles[id] = index === 1 ? {} : { [await memberOf(id, 'ann')]: 'edit' };
      await noteAccountRoom(db, 'ann', id, false, new Date(Date.UTC(2026, 0, 1, 0, 0, ids.length - index)));
      sqlite.prepare("INSERT INTO cloud_projects (room_id, payer_user_id, tier, day_max_bytes, previous_day_max_bytes, enabled_at, updated_at) VALUES (?, 'bob', 'edit', 1, 0, '2026-12-01', '2026-12-01')").run(id);
    }
    let asked = 0, statements = 0;
    const room = COLLAB_ROOM.get;
    COLLAB_ROOM.get = (id: string) => { const stub = room(id); return { fetch: (request: Request) => { asked++; return stub.fetch(request); } }; };
    const prepare = db.prepare.bind(db);
    db.prepare = ((sql: string) => { statements++; return prepare(sql); }) as typeof db.prepare;
    try {
      const { body } = await list('ann');
      expect(asked).toBe(ACCOUNT_ROOMS_ASKED);
      // Index, paid rooms, account key, then cloud and uploads in lists of 90 rooms and one delete: not one per room.
      expect(statements).toBeLessThanOrEqual(10);
      // The newest room the account left drops out; the rest beyond the asked ones stay, without a role.
      expect(body.projects).toHaveLength(ACCOUNT_ROOMS_LIMIT - 1);
      expect(body.projects.map(project => project.roomId)).not.toContain(ids[1]);
      expect(body.projects[0]).toMatchObject({ roomId: ids[0], role: 'edit', cloud: expect.objectContaining({ payer: 'someone', tier: 'edit' }) });
      expect(body.projects.at(-1)).toMatchObject({ role: null, members: null, cloud: expect.objectContaining({ tier: 'edit' }) });
      expect(sqlite.prepare('SELECT COUNT(*) AS rooms FROM account_rooms').get()).toEqual({ rooms: ids.length - 1 });
    } finally {
      COLLAB_ROOM.get = room; db.prepare = prepare;
    }
  });

  it('needs an account and answers without sharing that nothing is available', async () => {
    expect((await list(null)).status).toBe(401);
    expect((await list('ann', 'off')).body).toEqual({ available: false, projects: [] });
  });
});
