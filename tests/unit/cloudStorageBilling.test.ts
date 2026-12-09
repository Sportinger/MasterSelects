// @vitest-environment node
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CLOUD_STORAGE_TERMS,
  GB,
  cloudStorageStanding,
  disableCloudProject,
  enableCloudProject,
  estimateCloudCost,
  monthlyCredits,
  operatorDeletionReport,
  recordOperatorNotified,
  readCloudProject,
  recordCloudProjectSize,
  remainingMonthCredits,
  runCloudStorageBilling,
  runCloudStorageDay,
  transferCloudProjectPayer,
  topUpCloudProject,
  chargeCloudProjectNow,
} from '../../functions/lib/cloudStorage';
import type { AppD1Database } from '../../functions/lib/env';
import { runCloudStorageCron } from '../../workers/collab-room/src/cloudStorageCron';
import worker from '../../workers/collab-room/src/index';
import { d1, givePlan } from './support/cloudStorageDb';

/** The test clock: every call gets its time explicitly. */
const at = (iso: string) => new Date(iso);

describe('cloud storage: measurement and monthly charge', () => {
  let db: AppD1Database, sqlite: DatabaseSync;
  const env = () => ({ COLLAB_FEATURES: 'review,cloud', DB: db });
  const grant = (user: string, amount: number) => sqlite.prepare(
    "INSERT INTO credit_ledger (id, user_id, entry_type, amount, balance_after, source, source_id) VALUES (?, ?, 'grant', ?, 0, 'test', ?)",
  ).run(crypto.randomUUID(), user, amount, crypto.randomUUID());
  const spent = (user: string) => sqlite.prepare("SELECT source_id, amount FROM credit_ledger WHERE user_id = ? AND source = 'cloud-storage' ORDER BY created_at, source_id").all(user)
    .map(row => [row.source_id, row.amount]);

  beforeEach(() => {
    ({ db, sqlite } = d1());
    for (const user of ['ann', 'bob']) sqlite.prepare("INSERT INTO users (id, email) VALUES (?, ?)").run(user, `${user}@test.invalid`);
  });

  it('names every day the rooms keeping originals whose payer has no plan any more, and removes nothing', async () => {
    grant('ann', 5000); grant('bob', 5000);
    givePlan(sqlite, 'bob');
    for (const [room, payer, tier] of [['room-a', 'ann', 'originals'], ['room-b', 'bob', 'originals'], ['room-c', 'ann', 'edit']] as const)
      await enableCloudProject(db, room, payer, tier, 1 * GB, at('2026-12-01T10:00:00Z'));
    const warned: unknown[][] = [];
    vi.spyOn(console, 'warn').mockImplementation((...args) => { warned.push(args); });
    const day = await runCloudStorageDay(env(), at('2026-12-02T03:17:00Z'));
    expect(day).toMatchObject({ originalsWithoutPlan: ['room-a'] });
    expect(warned.some(args => String(args[0]).includes('without a plan'))).toBe(true);
    expect(await readCloudProject(db, 'room-a')).toMatchObject({ tier: 'originals' });
    vi.restoreAllMocks();
  });

  it('prices 60 credits per GB and month with a minimum of 20, and the rest of a month when switched on mid-month', () => {
    expect(monthlyCredits(0)).toBe(20);
    expect(monthlyCredits(0.3 * GB)).toBe(20);
    expect(monthlyCredits(0.35 * GB)).toBe(21);
    expect(monthlyCredits(8 * GB)).toBe(480);
    expect(monthlyCredits(76 * GB)).toBe(4560);
    // 15 December: 17 of 31 days are left.
    expect(remainingMonthCredits(2 * GB, at('2026-12-15T10:00:00Z'))).toBe(Math.ceil((120 * 17) / 31));
    expect(estimateCloudCost(8 * GB, 1000)).toEqual({ bytes: 8 * GB, creditsPerMonth: 480, balance: 1000, months: 2 });
  });

  it('books at 60 credits per GB: the rest of the month on switching on, 120 a month for 2 GB, a paid month once, growth by the difference', async () => {
    grant('ann', 1000);
    // 20 December: 12 of 31 days are left.
    expect(await enableCloudProject(db, 'room-1', 'ann', 'edit', 2 * GB, at('2026-12-20T10:00:00Z'))).toMatchObject({ status: 'charged', credits: 47 });
    expect(await runCloudStorageBilling(env(), at('2027-01-01T03:00:00Z'))).toMatchObject({ results: [{ status: 'charged', credits: 120 }] });
    expect(await runCloudStorageBilling(env(), at('2027-01-01T09:00:00Z'))).toEqual({ month: '2027-01', results: [] });
    // 3 GB from 17 January: 15 of 31 days are left; the 2 GB paid already are not charged again.
    await recordCloudProjectSize(db, 'room-1', 3 * GB, at('2027-01-17T03:00:00Z'));
    expect(await topUpCloudProject(db, 'room-1', at('2027-01-17T03:00:00Z'))).toMatchObject({ status: 'charged', credits: 88 - 59 });
    expect(await topUpCloudProject(db, 'room-1', at('2027-01-17T09:00:00Z'))).toBeNull();
    expect(spent('ann')).toEqual([['room-1:2026-12', -47], ['room-1:2027-01', -120], ['room-1:2027-01:grew:2027-01-17', -29]]);
  });

  it('reports where an unpaid room stands after the proposed deadlines, which are settings', () => {
    const sized = { day_max_bytes: 3 * GB, previous_day_max_bytes: 0 };
    // 180 credits a month are 6 a day: 150 credits last 25 days, 60 only 10.
    expect(cloudStorageStanding({ ...sized, unpaid_since: null }, 150, at('2027-01-01T00:00:00Z'))).toEqual({ state: 'paid', daysLeft: 25 });
    expect(cloudStorageStanding({ ...sized, unpaid_since: null }, 60, at('2027-01-01T00:00:00Z'))).toEqual({ state: 'warning', daysLeft: 10 });
    const unpaid = { ...sized, unpaid_since: '2027-01-01T00:00:00.000Z' };
    expect(cloudStorageStanding(unpaid, 0, at('2027-01-20T00:00:00Z'))).toEqual({ state: 'grace', until: '2027-01-31T00:00:00.000Z' });
    expect(cloudStorageStanding(unpaid, 0, at('2027-02-15T00:00:00Z'))).toEqual({ state: 'read-only', until: '2027-04-01T00:00:00.000Z' });
    expect(cloudStorageStanding(unpaid, 0, at('2027-04-02T00:00:00Z'))).toEqual({ state: 'deletion-due', since: '2027-04-01T00:00:00.000Z' });
    const shorter = { ...CLOUD_STORAGE_TERMS, graceDays: 7 };
    expect(cloudStorageStanding(unpaid, 0, at('2027-01-20T00:00:00Z'), shorter)).toMatchObject({ state: 'read-only' });
  });

  it('charges the rest of the month on switching on, then every month in advance after the highest latest level, once', async () => {
    grant('ann', 1000);
    expect(await enableCloudProject(db, 'room-1', 'ann', 'edit', 2 * GB, at('2026-12-15T10:00:00Z')))
      .toMatchObject({ status: 'charged', credits: 66, month: '2026-12', balance: 934 });

    // The highest level of a day counts, and the day before stays known.
    await recordCloudProjectSize(db, 'room-1', 3 * GB, at('2026-12-30T08:00:00Z'));
    await recordCloudProjectSize(db, 'room-1', 1 * GB, at('2026-12-30T20:00:00Z'));
    await recordCloudProjectSize(db, 'room-1', 2.5 * GB, at('2026-12-31T09:00:00Z'));
    expect(await readCloudProject(db, 'room-1')).toMatchObject({ measured_day: '2026-12-31', day_max_bytes: 2.5 * GB, previous_day_max_bytes: 3 * GB });

    // December is paid; nothing is due before January.
    expect(await runCloudStorageBilling(env(), at('2026-12-31T23:00:00Z'))).toEqual({ month: '2026-12', results: [] });
    const january = await runCloudStorageBilling(env(), at('2027-01-01T03:00:00Z'));
    expect(january).toMatchObject({ month: '2027-01', results: [{ roomId: 'room-1', payerUserId: 'ann', status: 'charged', credits: 180 }] });
    // The daily run repeats; January is charged once, even if the paid month were lost.
    expect(await runCloudStorageBilling(env(), at('2027-01-02T03:00:00Z'))).toEqual({ month: '2027-01', results: [] });
    sqlite.prepare("UPDATE cloud_projects SET paid_through = '2026-12'").run();
    expect(await runCloudStorageBilling(env(), at('2027-01-03T03:00:00Z'))).toMatchObject({ results: [{ status: 'already-charged' }] });
    expect(spent('ann')).toEqual([['room-1:2026-12', -66], ['room-1:2027-01', -180]]);
  });

  it('refuses to switch on without enough credits, and stores nothing', async () => {
    grant('ann', 10);
    expect(await enableCloudProject(db, 'room-1', 'ann', 'edit', 2 * GB, at('2026-12-01T10:00:00Z'))).toMatchObject({ status: 'insufficient', credits: 120, balance: 10 });
    expect(await readCloudProject(db, 'room-1')).toBeNull();
    expect(spent('ann')).toEqual([]);
  });

  it('marks a month it cannot charge as unpaid, never silently, and charges it once credits are back', async () => {
    grant('ann', 150);
    await enableCloudProject(db, 'room-1', 'ann', 'edit', 2 * GB, at('2026-12-01T10:00:00Z'));
    expect(await runCloudStorageBilling(env(), at('2027-01-01T03:00:00Z'))).toMatchObject({ results: [{ status: 'insufficient', credits: 120, balance: 30 }] });
    expect(await readCloudProject(db, 'room-1')).toMatchObject({ paid_through: '2026-12', unpaid_since: '2027-01-01T03:00:00.000Z' });
    // The day after it is still unpaid since the first failure.
    await runCloudStorageBilling(env(), at('2027-01-02T03:00:00Z'));
    expect((await readCloudProject(db, 'room-1'))?.unpaid_since).toBe('2027-01-01T03:00:00.000Z');

    grant('ann', 500);
    expect(await runCloudStorageBilling(env(), at('2027-01-03T03:00:00Z'))).toMatchObject({ results: [{ status: 'charged', credits: 120 }] });
    expect(await readCloudProject(db, 'room-1')).toMatchObject({ paid_through: '2027-01', unpaid_since: null });
  });

  it('lets the new managing person pay from the next month on; the month paid stays with the one before', async () => {
    grant('ann', 1000); grant('bob', 1000);
    await enableCloudProject(db, 'room-1', 'ann', 'edit', 1 * GB, at('2026-12-01T10:00:00Z'));
    expect(await transferCloudProjectPayer(db, 'room-1', 'bob', at('2026-12-10T10:00:00Z'))).toBe(true);
    expect(await runCloudStorageBilling(env(), at('2026-12-20T03:00:00Z'))).toMatchObject({ results: [] });
    await runCloudStorageBilling(env(), at('2027-01-01T03:00:00Z'));
    expect(spent('ann')).toEqual([['room-1:2026-12', -60]]);
    expect(spent('bob')).toEqual([['room-1:2027-01', -60]]);
  });

  it('charges and measures nothing once switched off, and nothing at all while the switch is off', async () => {
    grant('ann', 1000);
    await enableCloudProject(db, 'room-1', 'ann', 'edit', 1 * GB, at('2026-12-01T10:00:00Z'));
    expect(await runCloudStorageBilling({ DB: db }, at('2027-01-01T03:00:00Z'))).toEqual({ skipped: 'disabled' });
    expect(await runCloudStorageBilling({ COLLAB_FEATURES: 'review', DB: db }, at('2027-01-01T03:00:00Z'))).toEqual({ skipped: 'disabled' });
    await disableCloudProject(db, 'room-1', at('2026-12-20T10:00:00Z'));
    expect(await recordCloudProjectSize(db, 'room-1', 5 * GB, at('2026-12-21T10:00:00Z'))).toBe(false);
    expect(await runCloudStorageBilling(env(), at('2027-01-01T03:00:00Z'))).toEqual({ month: '2027-01', results: [] });
    expect(await recordCloudProjectSize(db, 'unknown-room', GB, at('2026-12-21T10:00:00Z'))).toBe(false);
    expect(spent('ann')).toEqual([['room-1:2026-12', -60]]);
  });

  it('does not charge a month twice when switched off and on again in it', async () => {
    grant('ann', 1000);
    await enableCloudProject(db, 'room-1', 'ann', 'edit', 1 * GB, at('2026-12-01T10:00:00Z'));
    await disableCloudProject(db, 'room-1', at('2026-12-05T10:00:00Z'));
    expect(await enableCloudProject(db, 'room-1', 'ann', 'edit', 1 * GB, at('2026-12-06T10:00:00Z'))).toMatchObject({ status: 'already-charged' });
    expect(spent('ann')).toEqual([['room-1:2026-12', -60]]);
  });

  it('measures every room daily and charges after it; a room that cannot answer keeps its size and is named', async () => {
    grant('ann', 1000);
    await enableCloudProject(db, 'room-1', 'ann', 'edit', 1 * GB, at('2026-12-01T10:00:00Z'));
    await enableCloudProject(db, 'room-2', 'ann', 'edit', 1 * GB, at('2026-12-01T10:00:00Z'));
    const sizes: Record<string, number | 'down'> = { 'room-1': 3 * GB, 'room-2': 'down' };
    const COLLAB_ROOM = {
      idFromName: (name: string) => name,
      get: (name: string) => ({ fetch: async (request: Request) => {
        expect(request.headers.get('X-Collab-Internal')).toBe('size');
        const size = sizes[name];
        return size === 'down' ? new Response('down', { status: 503 }) : Response.json({ bytes: size });
      } }),
    };
    const day = await runCloudStorageDay({ COLLAB_FEATURES: 'review,cloud', COLLAB_ROOM: COLLAB_ROOM as never, DB: db }, at('2027-01-01T03:00:00Z'));
    expect(day).toMatchObject({ measured: 1, unmeasured: ['room-2'], billing: { month: '2027-01', results: [
      { roomId: 'room-1', status: 'charged', credits: 180 }, { roomId: 'room-2', status: 'charged', credits: 60 }] } });
    expect(await runCloudStorageDay({ COLLAB_ROOM: COLLAB_ROOM as never, DB: db }, at('2027-01-02T03:00:00Z'))).toEqual({ skipped: 'disabled' });
  });

  it('tells the operator before a deletion is due and holds every room the operator was not told about', async () => {
    grant('ann', 150);
    await enableCloudProject(db, 'room-1', 'ann', 'edit', 2 * GB, at('2026-12-01T10:00:00Z'));
    await runCloudStorageBilling(env(), at('2027-01-01T00:00:00Z'));
    // Unpaid since 1 January: 30 days grace and 60 read-only make 1 April; the operator hears of it from 2 March on.
    expect(await operatorDeletionReport(db, at('2027-02-15T00:00:00Z'))).toEqual({ upcoming: [], deletable: [], held: [] });
    const item = { roomId: 'room-1', bytes: 2 * GB, unpaidSince: '2027-01-01T00:00:00.000Z', deleteOn: '2027-04-01T00:00:00.000Z' };
    expect(await operatorDeletionReport(db, at('2027-03-10T00:00:00Z'))).toEqual({ upcoming: [{ ...item, daysLeft: 22, operatorNotified: false }], deletable: [], held: [] });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await operatorDeletionReport(db, at('2027-04-02T00:00:00Z'))).toEqual({ upcoming: [], deletable: [], held: [{ ...item, daysLeft: 0, operatorNotified: false }] });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('kept until the operator was told'), ['room-1']);
    warn.mockRestore();
    await recordOperatorNotified(db, 'room-1', at('2027-03-31T00:00:00Z'));
    expect((await operatorDeletionReport(db, at('2027-04-02T00:00:00Z'))).deletable).toEqual([{ ...item, daysLeft: 0, operatorNotified: true }]);
    // Paid again: nothing is due, and an old operator message does not count for a later failure.
    grant('ann', 500);
    await runCloudStorageBilling(env(), at('2027-04-03T00:00:00Z'));
    expect(await readCloudProject(db, 'room-1')).toMatchObject({ unpaid_since: null, operator_notified_at: null });
    expect(await operatorDeletionReport(db, at('2027-04-03T00:00:00Z'))).toEqual({ upcoming: [], deletable: [], held: [] });
  });

  it('runs from the room worker\'s daily trigger at the scheduled time, and says so when it has no database', async () => {
    grant('ann', 1000);
    await enableCloudProject(db, 'room-1', 'ann', 'edit', 1 * GB, at('2026-12-01T10:00:00Z'));
    const COLLAB_ROOM = { idFromName: (name: string) => name, get: () => ({ fetch: async () => Response.json({ bytes: 2 * GB }) }) };
    const logs: unknown[][] = [], errors: unknown[][] = [];
    const log = vi.spyOn(console, 'log').mockImplementation((...args) => { logs.push(args); });
    const error = vi.spyOn(console, 'error').mockImplementation((...args) => { errors.push(args); });
    await worker.scheduled({ scheduledTime: Date.parse('2027-01-01T03:00:00Z') }, { COLLAB_FEATURES: 'review,cloud', COLLAB_ROOM: COLLAB_ROOM as never, DB: db });
    expect(spent('ann')).toEqual([['room-1:2026-12', -60], ['room-1:2027-01', -120]]);
    expect(logs.find(line => String(line[0]).startsWith('Cloud storage (production): daily run'))?.[1])
      .toMatchObject({ month: '2027-01', measured: 1, charged: 1, unpaid: [], deletionUpcoming: 0, deletable: 0, held: 0 });
    // The preview part is off here: said in the log, its database untouched.
    expect(logs.some(line => String(line[0]).startsWith('Cloud storage (preview): off'))).toBe(true);
    await worker.scheduled({ scheduledTime: Date.parse('2027-01-02T03:00:00Z') }, { COLLAB_FEATURES: 'review,cloud' });
    expect(errors.at(-1)?.[0]).toMatch(/\(production\): the daily run has no DB binding/);
    log.mockRestore(); error.mockRestore();
  });

  it('runs the preview database from the same worker with its own switch, and leaves production alone while its part is off', async () => {
    grant('ann', 1000);
    await enableCloudProject(db, 'room-1', 'ann', 'edit', 1 * GB, at('2026-12-01T10:00:00Z'));
    const production = d1(), touched: string[] = [];
    const spy = (target: AppD1Database, name: string) => ({ prepare: (query: string) => { touched.push(name); return target.prepare(query); } }) as AppD1Database;
    const COLLAB_ROOM = { idFromName: (name: string) => name, get: () => ({ fetch: async () => Response.json({ bytes: 1 * GB }) }) };
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const result = await runCloudStorageCron(Date.parse('2027-01-01T03:17:00Z'), {
      COLLAB_ROOM: COLLAB_ROOM as never, COLLAB_FEATURES: 'review,guests', DB: spy(production.db, 'production'),
      PREVIEW_COLLAB_FEATURES: 'review,cloud', PREVIEW_DB: spy(db, 'preview'),
    });
    expect(result.production).toEqual({ skipped: 'disabled' });
    expect(result.preview).toMatchObject({ measured: 1, billing: { month: '2027-01', results: [{ roomId: 'room-1', status: 'charged', credits: 60 }] } });
    expect(touched.every(name => name === 'preview')).toBe(true);
    expect(spent('ann')).toEqual([['room-1:2026-12', -60], ['room-1:2027-01', -60]]);
    // Both off (a worker deploy without the part): nothing is read anywhere.
    touched.length = 0;
    expect(await runCloudStorageCron(Date.parse('2027-01-02T03:17:00Z'), { COLLAB_ROOM: COLLAB_ROOM as never, DB: spy(production.db, 'production'), PREVIEW_DB: spy(db, 'preview') }))
      .toEqual({ production: { skipped: 'disabled' }, preview: { skipped: 'disabled' } });
    expect(touched).toEqual([]);
    log.mockRestore();
  });

  it('still runs the other database when one fails, and reports the failure to the trigger', async () => {
    grant('ann', 1000);
    await enableCloudProject(db, 'room-1', 'ann', 'edit', 1 * GB, at('2026-12-01T10:00:00Z'));
    const broken = { prepare: () => { throw new Error('D1 down'); } } as unknown as AppD1Database;
    const COLLAB_ROOM = { idFromName: (name: string) => name, get: () => ({ fetch: async () => Response.json({ bytes: 1 * GB }) }) };
    const log = vi.spyOn(console, 'log').mockImplementation(() => {}), error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(runCloudStorageCron(Date.parse('2027-01-01T03:17:00Z'), { COLLAB_ROOM: COLLAB_ROOM as never, COLLAB_FEATURES: 'cloud', DB: broken, PREVIEW_COLLAB_FEATURES: 'cloud', PREVIEW_DB: db }))
      .rejects.toThrow('D1 down');
    expect(error).toHaveBeenCalledWith('Cloud storage (production): the daily run failed', expect.any(Error));
    expect(spent('ann')).toEqual([['room-1:2026-12', -60], ['room-1:2027-01', -60]]);
    log.mockRestore(); error.mockRestore();
  });

  it('charges the rest of a paid month when the room grows, once a day, and treats a growth it cannot charge as unpaid', async () => {
    grant('ann', 100);
    expect(await enableCloudProject(db, 'room-g', 'ann', 'originals', 0.5 * GB, at('2026-12-01T10:00:00Z'))).toMatchObject({ status: 'charged', credits: 30 });
    expect(await readCloudProject(db, 'room-g')).toMatchObject({ paid_bytes: 0.5 * GB });
    // 10 December: 50 GB of originals came in; 22 of 31 days are left.
    await recordCloudProjectSize(db, 'room-g', 50 * GB, at('2026-12-10T03:17:00Z'));
    const owed = Math.ceil((3000 * 22) / 31) - Math.ceil((30 * 22) / 31);
    expect(await topUpCloudProject(db, 'room-g', at('2026-12-10T03:17:00Z'))).toMatchObject({ status: 'insufficient', credits: owed });
    expect(await readCloudProject(db, 'room-g')).toMatchObject({ unpaid_since: '2026-12-10T03:17:00.000Z', paid_bytes: 0.5 * GB });
    grant('ann', 2500);
    expect(await chargeCloudProjectNow(db, 'room-g', at('2026-12-10T12:00:00Z'))).toMatchObject({ status: 'charged', credits: owed });
    expect(await readCloudProject(db, 'room-g')).toMatchObject({ unpaid_since: null, paid_bytes: 50 * GB });
    // Once paid for the new size, nothing more is due that day or the next.
    expect(await topUpCloudProject(db, 'room-g', at('2026-12-10T20:00:00Z'))).toBeNull();
    await recordCloudProjectSize(db, 'room-g', 50 * GB, at('2026-12-11T03:17:00Z'));
    expect(await topUpCloudProject(db, 'room-g', at('2026-12-11T03:17:00Z'))).toBeNull();
    // The daily run charges growth after the monthly charges.
    await recordCloudProjectSize(db, 'room-g', 60 * GB, at('2026-12-20T03:17:00Z'));
    const day = await runCloudStorageDay(env(), at('2026-12-20T03:17:00Z'));
    expect(day).toMatchObject({ grown: [{ roomId: 'room-g', status: 'charged', credits: Math.ceil((3600 * 12) / 31) - Math.ceil((3000 * 12) / 31) }] });
    expect(spent('ann').map(([source]) => source)).toEqual(['room-g:2026-12', 'room-g:2026-12:grew:2026-12-10', 'room-g:2026-12:grew:2026-12-20']);

    // A month charged by an older version of the Pages code (3.7.7) does not note its size: it is never charged twice.
    sqlite.prepare("UPDATE cloud_projects SET paid_through = '2027-01' WHERE room_id = 'room-g'").run();
    await recordCloudProjectSize(db, 'room-g', 80 * GB, at('2027-01-10T03:17:00Z'));
    expect(await topUpCloudProject(db, 'room-g', at('2027-01-10T03:17:00Z'))).toBeNull();
    expect(await readCloudProject(db, 'room-g')).toMatchObject({ paid_bytes: 80 * GB, paid_bytes_month: '2027-01' });
    expect(spent('ann')).toHaveLength(3);
  });

  it.each([
    [['0030_cloud_projects'], ['migration 0032', 'migration 0033']],
    [['0030_cloud_projects', '0033_cloud_media'], ['migration 0032']],
    [['0030_cloud_projects', '0032_cloud_enforcement'], ['migration 0033']],
  ])('measures and charges a database with only %j, says what is missing, and does not fail', async (cloud, missing) => {
    ({ db, sqlite } = d1(cloud));
    sqlite.prepare('INSERT INTO users (id, email) VALUES (?, ?)').run('ann', 'ann@test.invalid');
    grant('ann', 1000);
    const errors: string[] = [], logs: unknown[][] = [];
    vi.spyOn(console, 'error').mockImplementation((...args) => { errors.push(args.map(String).join(' ')); });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation((...args) => { logs.push(args); });
    expect(await enableCloudProject(db, 'room-1', 'ann', 'edit', 1 * GB, at('2026-12-01T10:00:00Z'))).toMatchObject({ status: 'charged' });
    const COLLAB_ROOM = { idFromName: (name: string) => name, get: () => ({ fetch: async () => Response.json({ bytes: 2 * GB }) }) };
    const result = await runCloudStorageCron(Date.parse('2027-01-01T03:17:00Z'), {
      COLLAB_ROOM: COLLAB_ROOM as never, COLLAB_FEATURES: 'cloud', CLOUD_ENFORCE: 'lock,notify,delete,mail', DB: db,
    });
    expect(result.production).toMatchObject({ measured: 1, billing: { results: [{ roomId: 'room-1', status: 'charged', credits: 120 }] }, grown: [] });
    expect(spent('ann')).toEqual([['room-1:2026-12', -60], ['room-1:2027-01', -120]]);
    expect(await readCloudProject(db, 'room-1')).toMatchObject({ day_max_bytes: 2 * GB, paid_through: '2027-01' });
    // It says what is missing instead of failing.
    for (const migration of ['migration 0032', 'migration 0033']) {
      expect(errors.some(line => line.includes(migration))).toBe(missing.includes(migration));
    }
  });
});

