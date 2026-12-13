// @vitest-environment node
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { onRequest } from '../../functions/api/collab/rooms/[id]/cloud';
import { PLAN_ENDED_NOTE, PLAN_REQUIRED_MESSAGE } from '../../functions/lib/cloudPlan';
import { GB } from '../../functions/lib/cloudStorage';
import { accountIdentity } from '../../functions/lib/collabIdentity';
import type { AppD1Database } from '../../functions/lib/env';
import { addUsers, d1, givePlan, grantCredits } from './support/cloudStorageDb';

const ROOM = 'room-0123456789-abcdefgh', ORIGIN = 'https://editor.test';
const SECRET = { SESSION_SECRET: 'test-session-secret' };

describe('cloud storage in the dialog: costs, switching on, handing the payment over', () => {
  let db: AppD1Database, sqlite: DatabaseSync;
  let roles: Record<string, string>, size: number, told: string[];
  const memberOf = async (user: string) => (await accountIdentity(SECRET as never, ROOM, { id: user }, null)).memberId;
  const COLLAB_ROOM = {
    idFromName: (name: string) => name,
    get: () => ({ fetch: async (request: Request) => {
      const question = request.headers.get('X-Collab-Internal');
      if (question === 'role') return Response.json({ role: roles[request.headers.get('X-Collab-Member') ?? ''] ?? null });
      if (question === 'size') return Response.json({ bytes: size });
      told.push(question ?? ''); return new Response(null, { status: 204 });
    } }),
  };
  const env = (features = 'review,cloud', accounts?: string) => ({ ...SECRET, COLLAB_FEATURES: features, CLOUD_MEDIA_ACCOUNTS: accounts, COLLAB_ROOM, DB: db });
  const call = async (user: string | null, body?: object, options: { features?: string; origin?: string; accounts?: string } = {}) => {
    const request = new Request(`${ORIGIN}/api/collab/rooms/${ROOM}/cloud`, body
      ? { method: 'POST', headers: { Origin: options.origin ?? ORIGIN, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : { method: 'GET' });
    const data = { user: user ? { id: user, email: `${user}@test.invalid` } : null };
    const response = await onRequest({ request, env: env(options.features, options.accounts), params: { id: ROOM }, data } as never);
    return { status: response.status, body: await response.json() as Record<string, unknown> };
  };

  beforeEach(async () => {
    ({ db, sqlite } = d1()); addUsers(sqlite, 'ann', 'bob', 'cleo');
    roles = { [await memberOf('ann')]: 'manage', [await memberOf('bob')]: 'manage', [await memberOf('cleo')]: 'edit' };
    size = 2 * GB; told = [];
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-15T10:00:00Z'));
    return () => { vi.useRealTimers(); };
  });

  it('is not there while the part is off, and only for members', async () => {
    expect((await call('ann', undefined, { features: 'review' })).status).toBe(404);
    expect((await call(null)).status).toBe(401);
    addUsers(sqlite, 'dora');
    expect((await call('dora')).body).toEqual({ error: 'not_a_member' });
  });

  it('shows a managing person the costs before switching on: size, credits per month, this month, balance, months', async () => {
    grantCredits(sqlite, 'ann', 1000);
    expect((await call('ann')).body).toMatchObject({ tier: 'off', manages: true, payer: null, bytes: 2 * GB, creditsPerMonth: 120, creditsThisMonth: 66, balance: 1000, months: 8,
      terms: { creditsPerGbMonth: 60, minimumCreditsPerMonth: 20 } });
    expect((await call('cleo')).body).toMatchObject({ manages: false });
    expect((await call('cleo', { action: 'enable', tier: 'edit', creditsPerMonth: 120 })).body).toEqual({ error: 'manage_required' });
  });

  it('switches on only with the confirmed costs and enough credits, and tells the room', async () => {
    grantCredits(sqlite, 'ann', 1000);
    expect((await call('ann', { action: 'enable', tier: 'edit', creditsPerMonth: 120 }, { origin: 'https://evil.test' })).status).toBe(403);
    // The project grew since the person looked: the new costs are shown again, nothing is charged.
    size = 3 * GB;
    const changed = await call('ann', { action: 'enable', tier: 'edit', creditsPerMonth: 120 });
    expect(changed).toMatchObject({ status: 409, body: { error: 'cost_changed', view: { creditsPerMonth: 180 } } });
    expect(told).toEqual([]);
    const on = await call('ann', { action: 'enable', tier: 'edit', creditsPerMonth: 180 });
    expect(on).toMatchObject({ status: 200, body: { ok: true, charged: 99, roomTold: true, view: { tier: 'edit', payer: 'you', paidThrough: '2026-12', standing: 'paid' } } });
    expect(told).toEqual(['cloud-on']);
    expect((await call('bob')).body).toMatchObject({ tier: 'edit', payer: 'someone', offeredToYou: false });
  });

  it('stores the project-only choice for every member without enabling original uploads', async () => {
    const options = { features: 'review,cloud,cloud-media' };
    grantCredits(sqlite, 'ann', 1000);
    const enable = { action: 'enable', tier: 'project', creditsPerMonth: 120 };
    expect((await call('cleo', enable, options)).status).toBe(403);
    expect((await call('ann', { ...enable, creditsPerMonth: 0 }, options)).status).toBe(409);
    expect((await call('ann', enable, options)).body).toMatchObject({ ok: true, roomTold: true, view: { tier: 'project' } });
    expect((await call('bob', undefined, options)).body).toMatchObject({ tier: 'project' });
    expect((await call('ann', { action: 'originals', on: true, rights: true }, options)).status).toBe(400);
    expect((await call('ann', { action: 'disable' }, options)).body).toMatchObject({ view: { tier: 'off' } });
  });

  it('refuses switching on without enough credits and leaves the room as it is', async () => {
    grantCredits(sqlite, 'ann', 10);
    expect(await call('ann', { action: 'enable', tier: 'edit', creditsPerMonth: 120 })).toMatchObject({ status: 402, body: { error: 'insufficient_credits', needed: 66 } });
    expect(told).toEqual([]);
    expect((await call('ann')).body).toMatchObject({ tier: 'off' });
  });

  it('hands the payment over only to a managing person who accepts the costs shown', async () => {
    grantCredits(sqlite, 'ann', 1000); grantCredits(sqlite, 'bob', 200);
    await call('ann', { action: 'enable', tier: 'edit', creditsPerMonth: 120 });
    expect((await call('bob', { action: 'offer', memberId: await memberOf('ann') })).body).toMatchObject({ error: 'payer_required' });
    expect((await call('ann', { action: 'offer', memberId: await memberOf('cleo') })).body).toMatchObject({ error: 'not_managing' });
    expect((await call('ann', { action: 'offer', memberId: await memberOf('bob') })).body).toMatchObject({ ok: true, view: { offeredTo: await memberOf('bob') } });
    expect((await call('bob')).body).toMatchObject({ offeredToYou: true, payer: 'someone', creditsPerMonth: 120, balance: 200, months: 1 });
    expect((await call('cleo', { action: 'accept', creditsPerMonth: 120 })).body).toMatchObject({ error: 'manage_required' });
    expect((await call('bob', { action: 'accept' })).body).toMatchObject({ error: 'cost_changed' });
    expect((await call('bob', { action: 'accept', creditsPerMonth: 120 })).body).toMatchObject({ ok: true, view: { payer: 'you', offeredToYou: false } });
    expect((await call('ann')).body).toMatchObject({ payer: 'someone' });
    expect((await call('ann', { action: 'accept', creditsPerMonth: 120 })).body).toMatchObject({ error: 'no_offer' });
  });

  it('switches off and tells the room', async () => {
    grantCredits(sqlite, 'ann', 1000);
    await call('ann', { action: 'enable', tier: 'edit', creditsPerMonth: 120 });
    expect((await call('bob', { action: 'disable' })).body).toMatchObject({ ok: true, roomTold: true, view: { tier: 'off', payer: null } });
    expect(told).toEqual(['cloud-on', 'cloud-off']);
  });

  it('switches originals on only for managing people who confirm the rights, and counts the media in the size', async () => {
    const media = 'review,cloud,cloud-media';
    grantCredits(sqlite, 'ann', 1000);
    expect((await call('ann', undefined, { features: 'review,cloud' })).body).not.toHaveProperty('media');
    expect((await call('ann', { action: 'originals', on: true, rights: true }, { features: 'review,cloud' })).body).toMatchObject({ error: 'tier_unavailable' });
    expect((await call('ann', { action: 'originals', on: true, rights: true }, { features: media })).body).toMatchObject({ error: 'not_in_cloud' });
    await call('ann', { action: 'enable', tier: 'edit', creditsPerMonth: 120 }, { features: media });
    expect((await call('cleo', { action: 'originals', on: true, rights: true }, { features: media })).body).toEqual({ error: 'manage_required' });
    expect((await call('ann', { action: 'originals', on: true }, { features: media })).body).toMatchObject({ error: 'rights_required' });
    givePlan(sqlite, 'ann');
    sqlite.prepare("INSERT INTO cloud_media_objects VALUES (?, ?, 'preview', ?, NULL, 'x', '2026-12-15', '2026-12-15')").run(ROOM, 'p'.repeat(43), GB);
    const on = await call('ann', { action: 'originals', on: true, rights: true }, { features: media });
    expect(on.body).toMatchObject({ ok: true, view: { tier: 'originals', bytes: 3 * GB, creditsPerMonth: 180, media: { bytes: GB, originalsOffAt: null } } });
    const off = await call('ann', { action: 'originals', on: false }, { features: media });
    expect(off.body).toMatchObject({ ok: true, view: { tier: 'edit', media: { originalsOffAt: '2026-12-15T10:00:00.000Z' } } });
  });

  it('offers media in the cloud only to rooms paid by an account on CLOUD_MEDIA_ACCOUNTS, while that list is set', async () => {
    const media = 'review,cloud,cloud-media';
    grantCredits(sqlite, 'ann', 1000);
    // Before switching on, the person who would pay counts.
    expect((await call('ann', undefined, { features: media, accounts: 'ann' })).body).toHaveProperty('media');
    expect((await call('ann', undefined, { features: media, accounts: 'bob' })).body).not.toHaveProperty('media');
    await call('ann', { action: 'enable', tier: 'edit', creditsPerMonth: 120 }, { features: media });
    givePlan(sqlite, 'ann');
    // Then the paying account, for everybody in the room.
    expect((await call('cleo', undefined, { features: media, accounts: 'ann' })).body).toHaveProperty('media');
    expect((await call('ann', undefined, { features: media, accounts: 'cleo' })).body).not.toHaveProperty('media');
    expect((await call('ann', { action: 'originals', on: true, rights: true }, { features: media, accounts: 'cleo' })).body)
      .toMatchObject({ error: 'tier_unavailable' });
    expect((await call('ann', { action: 'originals', on: true, rights: true }, { features: media, accounts: ' ann ,cleo' })).body)
      .toMatchObject({ ok: true, view: { tier: 'originals' } });
  });

  it('switches originals on only with a plan of the paying person, off always, and says when the plan ended', async () => {
    const media = 'review,cloud,cloud-media';
    grantCredits(sqlite, 'ann', 1000);
    // Before switching on, the plan of the person who would pay counts.
    expect((await call('ann', undefined, { features: media })).body).toMatchObject({ planNeededFor: 'originals', hasPlan: false, planEndedNote: null });
    expect((await call('ann', undefined, { features: 'review,cloud' })).body).not.toHaveProperty('planNeededFor');
    await call('ann', { action: 'enable', tier: 'edit', creditsPerMonth: 120 }, { features: media });
    const refused = await call('ann', { action: 'originals', on: true, rights: true }, { features: media });
    expect(refused).toMatchObject({ status: 402, body: { error: 'plan_required', message: PLAN_REQUIRED_MESSAGE,
      view: { tier: 'edit', hasPlan: false, planEndedNote: null } } });
    // A cancelled plan still counts until the end of the period paid for.
    givePlan(sqlite, 'ann', { plan_id: 'pro', status: 'canceled', current_period_end: '2026-12-31T00:00:00.000Z' });
    expect(await call('ann', { action: 'originals', on: true, rights: true }, { features: media }))
      .toMatchObject({ status: 200, body: { ok: true, view: { tier: 'originals', hasPlan: true, planEndedNote: null } } });
    // cleo has no plan herself: the payer's plan is what the room sees.
    expect((await call('cleo', undefined, { features: media })).body).toMatchObject({ hasPlan: true });
    sqlite.prepare("INSERT INTO cloud_media_objects VALUES (?, ?, 'original', ?, NULL, 'x', '2026-12-15', '2026-12-15')").run(ROOM, 'o'.repeat(43), GB);
    // The period ends: the room is told, and nothing in the cloud is removed or switched off.
    vi.setSystemTime(new Date('2027-01-02T10:00:00Z'));
    expect((await call('cleo', undefined, { features: media })).body)
      .toMatchObject({ tier: 'originals', hasPlan: false, planEndedNote: PLAN_ENDED_NOTE, media: { bytes: GB } });
    expect(sqlite.prepare('SELECT name, kind FROM cloud_media_objects').all()).toEqual([{ name: 'o'.repeat(43), kind: 'original' }]);
    // Switching the originals off works without a plan.
    expect(await call('ann', { action: 'originals', on: false }, { features: media }))
      .toMatchObject({ status: 200, body: { ok: true, view: { tier: 'edit', planEndedNote: null } } });
  });

  it('shows what the project uses: storage by kind, credits of this and the last month, and traffic that costs nothing', async () => {
    const media = 'review,cloud,cloud-media';
    grantCredits(sqlite, 'ann', 1000);
    await call('ann', { action: 'enable', tier: 'edit', creditsPerMonth: 120 }, { features: media });
    const object = sqlite.prepare("INSERT INTO cloud_media_objects VALUES (?, ?, ?, ?, NULL, 'x', '2026-12-15', '2026-12-15')");
    object.run(ROOM, 'p'.repeat(43), 'preview', 1000);
    object.run(ROOM, 'i'.repeat(43), 'info', 24);
    object.run(ROOM, 'o'.repeat(43), 'original', 50_000);
    sqlite.prepare("INSERT INTO cloud_media_parts VALUES (?, ?, 1, 7000, 'e')").run(ROOM, 'q'.repeat(43));
    sqlite.prepare("INSERT INTO cloud_media_traffic VALUES (?, '2026-12', 58024, 9000), (?, '2026-11', 0, 12)").run(ROOM, ROOM);
    // A charge of last month for this room, and one of another room that does not count.
    const spend = sqlite.prepare(
      "INSERT INTO credit_ledger (id, user_id, entry_type, amount, balance_after, source, source_id) VALUES (?, 'ann', 'spend', ?, 0, 'cloud-storage', ?)");
    spend.run('last', -20, `${ROOM}:2026-11`);
    spend.run('other', -9, 'room-other-0123456789:2026-12');
    const { body } = await call('cleo', undefined, { features: media });
    const { usage } = body as { usage: Record<string, unknown> };
    expect(usage).toMatchObject({
      storage: { previews: 1024, originals: 57_000 },
      credits: { lastMonth: 20 },
      traffic: [{ month: '2026-12', up: 58_024, down: 9000 }, { month: '2026-11', up: 0, down: 12 }],
      trafficCharged: false,
    });
    expect((usage.credits as { thisMonth: number }).thisMonth).toBeGreaterThan(0);
    expect((usage.storage as { project: number }).project).toBe(2 * GB);
  });
});
