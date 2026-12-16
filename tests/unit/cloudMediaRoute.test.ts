// @vitest-environment node
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PART_BYTES } from '../../src/collab/media/cloudFormat';

/**
 * The media route in the real Workers runtime, with Miniflare's own R2 and D1: part sizes, ranges and multipart
 * uploads behave as they will on Cloudflare. Only the room is replaced: it answers the role by test user.
 */
const ROOM = 'room-0123456789-abcdefgh', ORIGIN = 'https://editor.test', BASE = `${ORIGIN}/api/collab/rooms/${ROOM}/media`;
const MIGRATIONS = ['0001_users_and_auth', '0002_billing_and_subscriptions', '0003_credits_and_usage', '0004_credit_ledger_source_uniques', '0030_cloud_projects',
  '0032_cloud_enforcement', '0033_cloud_media', '0034_cloud_media_traffic'];
const name = (letter: string): string => letter.repeat(43);
let worker: Miniflare;

beforeAll(async () => {
  const entry = `import { onRequest } from './functions/api/collab/rooms/[id]/media.ts';
    const ROLES = { ann: 'manage', cleo: 'edit', vera: 'view' };
    export default { fetch(request, env) {
      const user = request.headers.get('X-Test-User');
      const role = user ? ROLES[user] ?? null : request.headers.get('X-Collab-Guest') ? 'view' : null;
      const COLLAB_ROOM = { idFromName: id => id, get: () => ({ fetch: async () => Response.json({ role }) }) };
      const features = request.headers.get('X-Test-Features') ?? env.COLLAB_FEATURES;
      const accounts = request.headers.get('X-Test-Accounts') ?? '';
      const id = new URL(request.url).pathname.split('/').at(-2);
      // R2's own transient failure, as production saw it once: "put: We encountered an internal error. Please try again. (10001)".
      const COLLAB_MEDIA = request.headers.get('X-Test-R2-Fail') ? new Proxy(env.COLLAB_MEDIA, { get: (target, key) => key === 'put'
        ? async () => { throw new Error('put: We encountered an internal error. Please try again. (10001)'); }
        : typeof target[key] === 'function' ? target[key].bind(target) : target[key] }) : env.COLLAB_MEDIA;
      return onRequest({ request, env: { ...env, COLLAB_MEDIA, COLLAB_ROOM, COLLAB_FEATURES: features, CLOUD_MEDIA_ACCOUNTS: accounts }, params: { id },
        data: { user: user ? { id: user, email: user + '@test.invalid' } : null } });
    } };`;
  const { outputFiles } = await build({
    stdin: { contents: entry, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', write: false, target: 'es2022',
  });
  worker = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: outputFiles[0]!.text, compatibilityDate: '2026-03-18', r2Buckets: ['COLLAB_MEDIA'], d1Databases: ['DB'],
    bindings: { SESSION_SECRET: 'test-only', COLLAB_FEATURES: 'review,cloud,cloud-media', CLOUD_MEDIA_MAX_GB: '1' },
  }));
  const db = await worker.getD1Database('DB');
  for (const migration of MIGRATIONS) {
    const text = readFileSync(`migrations/${migration}.sql`, 'utf8').split('\n').filter(line => !line.trim().startsWith('--')).join('\n');
    for (const statement of text.split(';').map(part => part.trim()).filter(Boolean)) await db.prepare(statement).run();
  }
  for (const user of ['ann', 'cleo', 'vera']) await db.prepare('INSERT INTO users (id, email) VALUES (?, ?)').bind(user, `${user}@test.invalid`).run();
}, 60_000);
afterAll(async () => { await worker?.dispose(); });

async function sql(query: string, ...values: unknown[]): Promise<void> {
  await (await worker.getD1Database('DB')).prepare(query).bind(...values).run();
}
const credits = (user: string, amount: number) => sql(
  "INSERT INTO credit_ledger (id, user_id, entry_type, amount, balance_after, source, source_id) VALUES (?, ?, 'grant', ?, 0, 'test', ?)",
  crypto.randomUUID(), user, amount, crypto.randomUUID());
/** A running paid plan of the payer: keeping originals in the cloud needs one (functions/lib/cloudPlan.ts). */
const plan = (user: string) => sql(
  "INSERT INTO subscriptions (id, user_id, stripe_subscription_id, plan_id, status) VALUES (?, ?, ?, 'pro', 'active')",
  crypto.randomUUID(), user, `sub_${crypto.randomUUID()}`);
const inCloud = (tier: 'project' | 'edit' | 'originals', locked: string | null = null) => sql(
  `INSERT INTO cloud_projects (room_id, payer_user_id, tier, measured_day, day_max_bytes, previous_day_max_bytes, paid_through, enabled_at,
   updated_at, locked_at) VALUES (?, 'ann', ?, '2026-12-10', 0, 0, '2026-12', '2026-12-10', '2026-12-10', ?)`, ROOM, tier, locked);

async function call(user: string | null, init: { method?: string; query?: string; body?: BodyInit | object; headers?: Record<string, string> } = {}) {
  const json = init.body !== undefined && !(init.body instanceof Uint8Array);
  const response = await worker.dispatchFetch(`${BASE}${init.query ?? ''}`, {
    method: init.method ?? 'GET',
    headers: { Origin: ORIGIN, ...(user ? { 'X-Test-User': user } : {}), ...(json ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
    body: init.body === undefined ? undefined : json ? JSON.stringify(init.body) : (init.body as BodyInit),
  });
  const type = response.headers.get('Content-Type') ?? '';
  return { status: response.status, headers: response.headers,
    body: type.includes('json') ? await response.json() as Record<string, unknown> : new Uint8Array(await response.arrayBuffer()) };
}
const put = (user: string, letter: string, kind: string, bytes: Uint8Array) =>
  call(user, { method: 'PUT', query: `?name=${name(letter)}&kind=${kind}`, body: bytes });
const filled = (size: number, seed: number) => Uint8Array.from({ length: size }, (_, index) => (index * 31 + seed) % 251);

describe('media of a shared project in the cloud', () => {
  beforeEach(async () => {
    for (const table of ['cloud_media_parts', 'cloud_media_objects', 'cloud_projects', 'credit_ledger', 'cloud_media_traffic', 'subscriptions']) {
      await sql(`DELETE FROM ${table}`);
    }
    await credits('ann', 1000);
    // ann pays the room; she has a plan unless a test takes it away.
    await plan('ann');
  });

  it('keeps project-only rooms out of all media paths, including old clients and multipart uploads', async () => {
    await inCloud('project');
    expect(await call('cleo', { query: '?policy' })).toMatchObject({ status: 200, body: { projectOnly: true } });
    expect(await call('ann')).toMatchObject({ status: 404, body: { error: 'cloud_media_unavailable' } });
    for (const kind of ['preview', 'artifact', 'info']) {
      expect((await put('cleo', 'a', kind, filled(200, 1))).status).toBe(404);
    }
    for (const action of ['start', 'complete']) {
      expect((await call('ann', { method: 'POST', body: { action, name: name('a'), bytes: 200 } })).status).toBe(404);
    }
    expect((await call('ann', { query: '?name=' + name('a') })).status).toBe(404);
  });

  it('refuses originals with 402 plan_required while the payer has no plan, and still takes previews', async () => {
    await sql('DELETE FROM subscriptions');
    await inCloud('originals');
    const start = { action: 'start', name: name('o'), bytes: 2000 };
    expect(await call('cleo', { method: 'POST', body: start })).toMatchObject({ status: 402, body: { error: 'plan_required' } });
    expect(await call('cleo', { method: 'PUT', query: `?name=${name('o')}&part=1`, body: filled(2000, 7) }))
      .toMatchObject({ status: 402, body: { error: 'plan_required' } });
    expect((await put('cleo', 'p', 'preview', filled(64, 8))).status).toBe(200);
    // The list says why originals do not go up although the project keeps them.
    expect((await call('cleo')).body).toMatchObject({ upload: { kinds: ['preview', 'artifact', 'info'], refused: null, originals: 'plan_required' } });
    // With a plan, originals go up again and the list says nothing more.
    await plan('ann');
    expect((await call('cleo', { method: 'POST', body: start })).body).toMatchObject({ parts: 1, done: false });
    const list = (await call('cleo')).body as { upload: Record<string, unknown> };
    expect(list.upload).toEqual({ kinds: ['preview', 'artifact', 'info', 'original'], refused: null });
  });

  it('is there only for rooms paid by an account on CLOUD_MEDIA_ACCOUNTS, while that list is set', async () => {
    await inCloud('originals');
    expect((await put('ann', 'p', 'preview', filled(64, 1))).status).toBe(200);
    const only = (accounts: string) => ({ headers: { 'X-Test-Accounts': accounts } });
    // Paid by ann: on the list, or no list at all.
    expect((await call('cleo', only('ann, zoe'))).status).toBe(200);
    expect((await call('cleo', { ...only('ann'), query: `?name=${name('p')}` })).status).toBe(200);
    expect((await call('cleo', only(''))).status).toBe(200);
    // Not on the list: as if the part were off, for reading and uploading alike.
    expect(await call('ann', only('zoe'))).toMatchObject({ status: 404, body: { error: 'cloud_media_unavailable' } });
    expect((await call('cleo', { ...only('zoe'), query: `?name=${name('p')}` })).status).toBe(404);
    expect((await call('ann', { ...only('zoe'), method: 'PUT', query: `?name=${name('q')}&kind=preview`, body: filled(8, 2) })).status).toBe(404);
  });

  it('is not there while the part is off, and only members read', async () => {
    expect((await call('ann', { headers: { 'X-Test-Features': 'review,cloud' } })).status).toBe(404);
    expect((await call(null)).status).toBe(401);
    expect((await call('dora')).body).toEqual({ error: 'not_a_member' });
    expect((await call(null, { headers: { 'X-Collab-Guest': 'g'.repeat(40) } })).body).toMatchObject({
      objects: [], upload: { kinds: [], refused: 'account_required' } });
  });

  it('takes pieces only from members who edit, while the project is in the cloud, and says why not', async () => {
    const piece = filled(3000, 1);
    expect((await put('cleo', 'a', 'preview', piece)).body).toEqual({ error: 'not_in_cloud' });
    expect((await call('cleo')).body).toMatchObject({ upload: { kinds: [], refused: 'not_in_cloud' } });
    await inCloud('edit');
    expect((await put('vera', 'a', 'preview', piece)).body).toEqual({ error: 'role' });
    expect((await put('cleo', 'a', 'original', piece)).body).toEqual({ error: 'invalid_kind' });
    const foreign = await call('cleo', { method: 'PUT', query: `?name=${name('a')}&kind=preview`, body: piece, headers: { Origin: 'https://evil.test' } });
    expect(foreign.status).toBe(403);
    expect(await put('cleo', 'a', 'preview', piece)).toMatchObject({ status: 200, body: { ok: true } });
    expect((await call('vera')).body).toMatchObject({ objects: [{ name: name('a'), kind: 'preview', bytes: 3000 }], upload: { refused: 'role' } });
    expect((await call('ann')).body).toMatchObject({ upload: { kinds: ['preview', 'artifact', 'info'], refused: null } });
  });

  // Production 3.9.0: PUT /api/collab/rooms/:id/media failed once with R2's "internal error, please try again (10001)"
  // and was reported as a server error; the upload pass sent the piece again and it went through.
  it('answers an R2 write that asks to be retried with 503 failed, so the upload pass tries again, and stores nothing', async () => {
    await inCloud('edit');
    const refused = await call('cleo', { method: 'PUT', query: `?name=${name('r')}&kind=preview`, body: filled(8, 3), headers: { 'X-Test-R2-Fail': '1' } });
    expect(refused).toMatchObject({ status: 503, body: { error: 'failed' } });
    expect((await call('cleo', { query: `?name=${name('r')}` })).status).toBe(404);
    expect((await put('cleo', 'r', 'preview', filled(8, 3))).body).toEqual({ ok: true });
  });

  it('serves a whole object and any range of it to every member, guests too', async () => {
    await inCloud('edit');
    const piece = filled(5000, 2);
    await put('cleo', 'b', 'artifact', piece);
    const whole = await call(null, { query: `?name=${name('b')}`, headers: { 'X-Collab-Guest': 'g'.repeat(40) } });
    expect(whole.status).toBe(200);
    expect(whole.body).toEqual(piece);
    const part = await call('vera', { query: `?name=${name('b')}`, headers: { Range: 'bytes=1000-1999' } });
    expect(part.status).toBe(206);
    expect(part.headers.get('Content-Range')).toBe('bytes 1000-1999/5000');
    expect(part.body).toEqual(piece.subarray(1000, 2000));
    expect((await call('vera', { query: `?name=${name('b')}`, headers: { Range: 'bytes=6000-' } })).status).toBe(416);
    expect((await call('vera', { query: `?name=${name('c')}` })).status).toBe(404);
    // Traffic: one row for the room and month, what went up and what was read; refused and missing reads do not count.
    const traffic = await (await worker.getD1Database('DB')).prepare('SELECT * FROM cloud_media_traffic').all();
    expect(traffic.results).toEqual([{ room_id: ROOM, month: expect.stringMatching(/^\d{4}-\d{2}$/), up_bytes: 5000, down_bytes: 6000 }]);
  });

  it('refuses what the payer cannot carry for a month, what passes the room limit, and anything while read-only', async () => {
    await inCloud('edit');
    await sql('DELETE FROM credit_ledger');
    await credits('ann', 19);
    expect(await put('cleo', 'a', 'preview', filled(100, 3))).toMatchObject({ status: 402, body: { error: 'credits_short' } });
    await credits('ann', 100);
    expect((await put('cleo', 'a', 'preview', filled(100, 3))).status).toBe(200);
    const huge = await call('ann', { method: 'POST', body: { action: 'start', name: name('o'), bytes: 2 * 1024 ** 3 } });
    expect(huge.body).toEqual({ error: 'originals_off' });
    await sql("UPDATE cloud_projects SET tier = 'originals'");
    expect((await call('ann', { method: 'POST', body: { action: 'start', name: name('o'), bytes: 2 * 1024 ** 3 } })).body).toEqual({ error: 'room_full' });
    await sql("UPDATE cloud_projects SET locked_at = '2026-12-10'");
    expect((await put('cleo', 'd', 'preview', filled(100, 4))).body).toEqual({ error: 'read_only' });
  });

  it('takes an original in parts of one size, completes it once every part is there, and reads any range', async () => {
    await inCloud('originals');
    await credits('ann', 1000);
    const sealed = PART_BYTES + 1000, original = filled(sealed, 5), start = { action: 'start', name: name('o'), bytes: sealed };
    expect((await call('ann', { method: 'POST', body: start })).body).toMatchObject({ parts: 2, done: false });
    const partQuery = (number: number) => `?name=${name('o')}&part=${number}`;
    expect((await call('cleo', { method: 'PUT', query: partQuery(1), body: original.subarray(0, 1000) })).body).toEqual({ error: 'wrong_size' });
    expect((await call('cleo', { method: 'PUT', query: partQuery(2), body: original.subarray(PART_BYTES) })).body).toEqual({ ok: true });
    expect((await call('cleo', { method: 'POST', body: { action: 'complete', name: name('o') } })).body).toEqual({ error: 'parts_missing' });
    // An interrupted upload goes on where it stopped: the same start returns the open upload and its parts.
    expect((await call('cleo', { method: 'POST', body: start })).body).toMatchObject({ parts: 2, done: false });
    expect((await call('cleo')).body).toMatchObject({ objects: [{ name: name('o'), kind: 'original', bytes: sealed, parts: [2] }] });
    expect((await call('cleo', { method: 'PUT', query: partQuery(1), body: original.subarray(0, PART_BYTES) })).body).toEqual({ ok: true });
    expect((await call('cleo', { method: 'POST', body: { action: 'complete', name: name('o') } })).body).toEqual({ ok: true });
    const range = await call('vera', { query: `?name=${name('o')}`, headers: { Range: `bytes=${PART_BYTES - 10}-${PART_BYTES + 9}` } });
    expect(range.body).toEqual(original.subarray(PART_BYTES - 10, PART_BYTES + 10));
    expect((await call('ann', { method: 'POST', body: start })).body).toMatchObject({ done: true });
  }, 60_000);

  it('aborts an open original for its uploader or a managing person, and the book forgets its parts', async () => {
    await inCloud('originals');
    const start = { action: 'start', name: name('p'), bytes: 2000 };
    await call('ann', { method: 'POST', body: start });
    await call('ann', { method: 'PUT', query: `?name=${name('p')}&part=1`, body: filled(2000, 6) });
    expect((await call('cleo', { method: 'POST', body: { action: 'abort', name: name('p') } })).body).toEqual({ error: 'role' });
    expect((await call('ann', { method: 'POST', body: { action: 'abort', name: name('p') } })).body).toEqual({ ok: true });
    expect((await call('ann')).body).toMatchObject({ objects: [] });
  });
});
