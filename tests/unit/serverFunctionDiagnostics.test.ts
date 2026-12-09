import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppContext } from '../../functions/lib/env';
import { serverFunctionRoutePath } from '../../functions/lib/serverFunctionDiagnostics';

// Unhandled Function errors used to surface only as Cloudflare 1101 and never reached the production
// error list. The middleware now answers 500 JSON and records one privacy-safe row per route and error per minute.

const mocks = vi.hoisted(() => ({ loadUser: vi.fn(), guest: vi.fn() }));
vi.mock('../../functions/lib/auth', () => ({ loadUserFromSession: mocks.loadUser, clearAuthCookies: async () => {} }));
vi.mock('../../functions/lib/guestAccess', () => ({ ensureGuestAccess: mocks.guest }));
import { onRequest } from '../../functions/_middleware';

const REVISION = 'a'.repeat(40);

function createKv() {
  const values = new Map<string, string>();
  return {
    delete: async (key: string) => { values.delete(key); },
    get: async (key: string) => values.get(key) ?? null,
    list: async () => ({ keys: [], list_complete: true }),
    put: async (key: string, value: string) => { values.set(key, String(value)); },
  };
}

function createWorld(options: { insert?: () => Promise<void> } = {}) {
  const rows: unknown[][] = [];
  const db = {
    prepare: () => {
      const statement = { values: [] as unknown[], bind(...values: unknown[]) { statement.values = values; return statement; } };
      return statement;
    },
    batch: async (statements: Array<{ values: unknown[] }>) => {
      await options.insert?.();
      rows.push(...statements.map(statement => statement.values));
      return [];
    },
  };
  const env = {
    DB: db,
    KV: createKv(),
    ASSETS: { fetch: vi.fn(async () => new Response(JSON.stringify({ sourceRevision: REVISION, version: '3.6.9' }))) },
  };
  const pending: Promise<unknown>[] = [];
  const context = (url: string, next: () => Promise<Response>, init: RequestInit = {}) => ({
    data: {}, env, params: {},
    waitUntil: (promise: Promise<unknown>) => { pending.push(promise); },
    request: new Request(url, init),
    next: vi.fn(next),
  }) as unknown as AppContext;
  return { context, rows, settle: () => Promise.all(pending), pending };
}

const fail = (message: string, name = 'TypeError') => async () => {
  const error = new Error(message);
  error.name = name;
  throw error;
};

describe('unhandled Pages Function errors', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.loadUser.mockResolvedValue(null);
    mocks.guest.mockResolvedValue(null);
  });

  it('answers 500 JSON and records route, method, status, error, revision, but no cookies, headers, query or body', async () => {
    const world = createWorld();
    const ctx = world.context('https://www.masterselects.com/api/collab/rooms/0f1e2d3c4b5a69788796a5b4c3d2e1f0?token=secret-query', fail('cannot read x of undefined'), {
      method: 'POST', headers: { Cookie: '__ms_session=secret-cookie', Authorization: 'Bearer secret-header' }, body: 'secret-body',
    });
    const response = await onRequest(ctx);
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ error: 'internal_error' });
    await world.settle();
    expect(world.rows).toHaveLength(1);
    const stored = JSON.stringify(world.rows[0]);
    for (const secret of ['secret-query', 'secret-cookie', 'secret-header', 'secret-body', '0f1e2d3c4b5a']) expect(stored).not.toContain(secret);
    expect(stored).toContain('/api/collab/rooms/:id');
    expect(stored).toContain('cannot read x of undefined');
    expect(stored).toContain('pages-function');
    expect(JSON.parse(world.rows[0].at(-1) as string)).toEqual({ method: 'POST', route: '/api/collab/rooms/:id', sourceRevision: REVISION, status: 500 });
  });

  it('records each route and error at most once per minute', async () => {
    const world = createWorld();
    for (let attempt = 0; attempt < 3; attempt += 1) await onRequest(world.context('https://www.masterselects.com/api/me', fail('boom')));
    await onRequest(world.context('https://www.masterselects.com/api/me', fail('other')));
    await onRequest(world.context('https://www.masterselects.com/api/billing/summary', fail('boom')));
    await world.settle();
    expect(world.rows).toHaveLength(3);
  });

  it('never lets the diagnostic delay the answer or throw, even when writing it fails or hangs', async () => {
    const hanging = createWorld({ insert: () => new Promise(() => {}) });
    const answer = await onRequest(hanging.context('https://www.masterselects.com/api/me', fail('slow')));
    expect(answer.status).toBe(500);
    expect(hanging.pending).toHaveLength(1);

    const broken = createWorld({ insert: async () => { throw new Error('D1 down'); } });
    expect((await onRequest(broken.context('https://www.masterselects.com/api/me', fail('x')))).status).toBe(500);
    await expect(broken.settle()).resolves.toEqual([false]);
  });

  it('passes successful upgrades and streams through untouched and records nothing', async () => {
    const world = createWorld();
    const upgrade = { status: 101, statusText: 'Switching Protocols', headers: new Headers(), body: null, webSocket: {} } as unknown as Response;
    await expect(onRequest(world.context('https://www.masterselects.com/api/collab/rooms/abc', async () => upgrade, { headers: { Upgrade: 'websocket' } }))).resolves.toBe(upgrade);
    const stream = new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode('chunk')); controller.close(); } });
    const streamed = await onRequest(world.context('https://www.masterselects.com/api/stream/x', async () => new Response(stream)));
    expect(await streamed.text()).toBe('chunk');
    await world.settle();
    expect(world.rows).toHaveLength(0);
  });

  it('masks id-like path segments so one route is one group', () => {
    expect(serverFunctionRoutePath('https://x.test/api/collab/rooms/550e8400-e29b-41d4-a716-446655440000/join?a=1')).toBe('/api/collab/rooms/:id/join');
    expect(serverFunctionRoutePath('https://x.test/api/media/12345')).toBe('/api/media/:id');
    expect(serverFunctionRoutePath('https://x.test/api/direct-codex/ws')).toBe('/api/direct-codex/ws');
  });
});
