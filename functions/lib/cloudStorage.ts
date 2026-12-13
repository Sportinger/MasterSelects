import { readCollabFeatures } from '../../src/collab/features';
import { CLOUD_PLAN_NEEDED_FOR, hasCloudPlan } from './cloudPlan';
import { spendCredits } from './credits';
import type { AppD1Database, Env } from './env';

/**
 * Cloud storage of shared projects: daily size measurement and the monthly charge in credits.
 * Decisions (Roman, 2026-12-09, price raised 2026-12-10): 60 credits per GB and month, at least 20 per project and month,
 * charged in advance after the latest measured size; the managing person pays. Every function
 * takes the time as an argument, so tests run against a test clock.
 */

/** Prices are settings, not wired into the logic. */
export interface CloudStorageTerms {
  creditsPerGbMonth: number;
  minimumCreditsPerMonth: number;
  /**
   * What happens when the credits run out. A proposal for Roman (Kollaboration-Plan, "Wenn die Credits ausgehen"),
   * not decided: nothing deletes or locks anything yet, `cloudStorageStanding` only reports the state.
   */
  /** Warn the payer and all members once the balance lasts fewer days than this. */
  warnDaysBefore: number;
  /** Days after the first failed charge during which everything keeps working, with a daily notice. */
  graceDays: number;
  /** Days after the grace period during which project and media stay readable, without new uploads. */
  readOnlyDays: number;
  /** Notices before anything is deleted, in days before the deletion date (mail and editor notice). */
  deletionNoticeDays: readonly number[];
}
export const CLOUD_STORAGE_TERMS: CloudStorageTerms = {
  creditsPerGbMonth: 60, minimumCreditsPerMonth: 20,
  warnDaysBefore: 14, graceDays: 30, readOnlyDays: 60, deletionNoticeDays: [30, 7, 1],
};

/** Binary gigabyte: a project is charged for 1 GB per 2^30 bytes. */
export const GB = 1024 ** 3;
export const CLOUD_STORAGE_SOURCE = 'cloud-storage';

export type CloudTier = 'project' | 'edit' | 'originals' | 'off';
export interface CloudProjectRow {
  room_id: string;
  payer_user_id: string;
  tier: CloudTier;
  measured_day: string | null;
  day_max_bytes: number;
  previous_day_max_bytes: number;
  paid_through: string | null;
  unpaid_since: string | null;
  offered_to_member: string | null;
  operator_notified_at: string | null;
  enabled_at: string;
  updated_at: string;
  /** The size the month `paid_bytes_month` is paid for (migration 0033); null before. */
  paid_bytes?: number | null;
  paid_bytes_month?: string | null;
}

/** The switch: the part `cloud` of COLLAB_FEATURES of this deployment. */
export function isCloudStorageEnabled(env: Pick<Env, 'COLLAB_FEATURES'>): boolean {
  return readCollabFeatures(env.COLLAB_FEATURES).includes('cloud');
}

export const monthKey = (time: Date): string => time.toISOString().slice(0, 7);
export const dayKey = (time: Date): string => time.toISOString().slice(0, 10);
const daysInMonth = (time: Date): number => new Date(Date.UTC(time.getUTCFullYear(), time.getUTCMonth() + 1, 0)).getUTCDate();

/** Credits for a whole month at this size. */
export function monthlyCredits(bytes: number, terms: CloudStorageTerms = CLOUD_STORAGE_TERMS): number {
  return Math.max(terms.minimumCreditsPerMonth, Math.ceil((Math.max(0, bytes) / GB) * terms.creditsPerGbMonth));
}

/** Credits for the rest of the month, today included: switching on mid-month pays only the part used. */
export function remainingMonthCredits(bytes: number, time: Date, terms: CloudStorageTerms = CLOUD_STORAGE_TERMS): number {
  const days = daysInMonth(time), left = days - time.getUTCDate() + 1;
  return Math.ceil((monthlyCredits(bytes, terms) * left) / days);
}

/** The size a charge is based on: the highest level of the latest day, or of the day before when that was higher. */
export const chargedBytes = (row: Pick<CloudProjectRow, 'day_max_bytes' | 'previous_day_max_bytes'>): number =>
  Math.max(row.day_max_bytes, row.previous_day_max_bytes);

/** What the managing person sees before switching on or taking over: size, monthly cost, how long the credits last. */
export function estimateCloudCost(bytes: number, balance: number, terms: CloudStorageTerms = CLOUD_STORAGE_TERMS) {
  const perMonth = monthlyCredits(bytes, terms);
  return { bytes, creditsPerMonth: perMonth, balance, months: Math.floor(Math.max(0, balance) / perMonth) };
}

export async function readCloudProject(db: AppD1Database, roomId: string): Promise<CloudProjectRow | null> {
  return db.prepare('SELECT * FROM cloud_projects WHERE room_id = ?').bind(roomId).first<CloudProjectRow>();
}

/**
 * Records a measured size (the room reports its stored bytes). Keeps the highest level per UTC day
 * and the one of the day before. Unknown rooms are not stored: they are not in the cloud.
 */
export async function recordCloudProjectSize(db: AppD1Database, roomId: string, bytes: number, now: Date): Promise<boolean> {
  const row = await readCloudProject(db, roomId);
  if (!row || row.tier === 'off' || !Number.isFinite(bytes) || bytes < 0) return false;
  const day = dayKey(now), size = Math.round(bytes);
  const [dayMax, previous] = row.measured_day === day
    ? [Math.max(row.day_max_bytes, size), row.previous_day_max_bytes]
    : [size, row.measured_day ? row.day_max_bytes : 0];
  await db.prepare('UPDATE cloud_projects SET measured_day = ?, day_max_bytes = ?, previous_day_max_bytes = ?, updated_at = ? WHERE room_id = ?')
    .bind(day, dayMax, previous, now.toISOString(), roomId).run();
  return true;
}

export type CloudChargeResult =
  | { status: 'charged' | 'already-charged'; credits: number; month: string; balance: number }
  | { status: 'insufficient'; credits: number; month: string; balance: number };

async function chargeMonth(db: AppD1Database, row: CloudProjectRow, credits: number, now: Date): Promise<CloudChargeResult> {
  const month = monthKey(now);
  const spent = await spendCredits(db, row.payer_user_id, credits, CLOUD_STORAGE_SOURCE, `${row.room_id}:${month}`,
    `Cloud storage ${month}`, { roomId: row.room_id, tier: row.tier, bytes: chargedBytes(row) });
  if (spent.insufficient) {
    await db.prepare('UPDATE cloud_projects SET unpaid_since = COALESCE(unpaid_since, ?), updated_at = ? WHERE room_id = ?')
      .bind(now.toISOString(), now.toISOString(), row.room_id).run();
    return { status: 'insufficient', credits, month, balance: spent.balance };
  }
  await db.prepare('UPDATE cloud_projects SET paid_through = ?, unpaid_since = NULL, operator_notified_at = NULL, updated_at = ? WHERE room_id = ?')
    .bind(month, now.toISOString(), row.room_id).run();
  await recordPaidBytes(db, row.room_id, chargedBytes(row), month);
  return { status: spent.charged ? 'charged' : 'already-charged', credits: spent.entry ? -spent.entry.amount : credits, month, balance: spent.balance };
}

/** Remembers the size this month is paid for. Without migration 0033 nothing grows mid-month, and the log says so. */
async function recordPaidBytes(db: AppD1Database, roomId: string, bytes: number, month: string): Promise<void> {
  await db.prepare('UPDATE cloud_projects SET paid_bytes = ?, paid_bytes_month = ? WHERE room_id = ?').bind(Math.max(0, Math.round(bytes)), month, roomId).run()
    .catch(error => console.error('Cloud storage: the paid size was not recorded (migration 0033?)', roomId, error));
}

/**
 * The room grew within a month already paid (originals coming in): charges the difference for the rest of the month,
 * prorated like switching on, once per room and day (its own source id). When the credits do not cover it, the room is
 * unpaid from now on, like a month that could not be paid. Null when nothing is due.
 */
export async function topUpCloudProject(db: AppD1Database, roomId: string, now: Date, terms: CloudStorageTerms = CLOUD_STORAGE_TERMS,
): Promise<CloudChargeResult | null> {
  const row = await readCloudProject(db, roomId), month = monthKey(now);
  // Tried again every day while it stays unpaid, like a month that could not be paid.
  if (!row || row.tier === 'off' || row.paid_through !== month) return null;
  const size = chargedBytes(row);
  if (row.paid_bytes === null || row.paid_bytes === undefined || row.paid_bytes_month !== month) {
    // This month was paid without its size being noted (before migration 0033, or by an older version of the Pages
    // code that charges without noting it): the size now counts as paid, and from now on growth is charged.
    await recordPaidBytes(db, roomId, size, month);
    return null;
  }
  const credits = remainingMonthCredits(size, now, terms) - remainingMonthCredits(row.paid_bytes, now, terms);
  if (credits <= 0) {
    // Nothing owed any more (the room shrank again): an open growth charge is settled.
    if (row.unpaid_since) await db.prepare('UPDATE cloud_projects SET unpaid_since = NULL, updated_at = ? WHERE room_id = ?').bind(now.toISOString(), roomId).run();
    return null;
  }
  const day = dayKey(now);
  const spent = await spendCredits(db, row.payer_user_id, credits, CLOUD_STORAGE_SOURCE, `${roomId}:${month}:grew:${day}`,
    `Cloud storage ${month}, grown (from ${day})`, { roomId, tier: row.tier, bytes: size, paidBytes: row.paid_bytes, prorated: true });
  if (spent.insufficient) {
    await db.prepare('UPDATE cloud_projects SET unpaid_since = COALESCE(unpaid_since, ?), updated_at = ? WHERE room_id = ?')
      .bind(now.toISOString(), now.toISOString(), roomId).run();
    return { status: 'insufficient', credits, month, balance: spent.balance };
  }
  await db.prepare('UPDATE cloud_projects SET unpaid_since = NULL, operator_notified_at = NULL, updated_at = ? WHERE room_id = ?')
    .bind(now.toISOString(), roomId).run();
  await recordPaidBytes(db, roomId, size, month);
  return { status: spent.charged ? 'charged' : 'already-charged', credits: spent.entry ? -spent.entry.amount : credits, month, balance: spent.balance };
}

/**
 * "Pay now" of the paying person while a month is unpaid: charges this month at once (months that stayed unpaid are
 * not charged afterwards). Null when the room is not in the cloud or this month is paid already.
 */
export async function chargeCloudProjectNow(db: AppD1Database, roomId: string, now: Date, terms: CloudStorageTerms = CLOUD_STORAGE_TERMS): Promise<CloudChargeResult | null> {
  const row = await readCloudProject(db, roomId);
  if (!row || row.tier === 'off' || !row.unpaid_since) return null;
  // This month is paid, but not for the size it grew to: what is open is the growth.
  if (row.paid_through === monthKey(now)) return topUpCloudProject(db, roomId, now, terms);
  return chargeMonth(db, row, monthlyCredits(chargedBytes(row), terms), now);
}

/**
 * Switches a room's cloud storage on, paid by `payerUserId`, and charges the rest of this month in
 * advance. Refused (nothing stored) when the credits do not cover it, so nobody is in the cloud unpaid.
 */
export async function enableCloudProject(db: AppD1Database, roomId: string, payerUserId: string, tier: Exclude<CloudTier, 'off'>, bytes: number, now: Date,
  terms: CloudStorageTerms = CLOUD_STORAGE_TERMS): Promise<CloudChargeResult> {
  const stamp = now.toISOString(), day = dayKey(now), size = Math.max(0, Math.round(bytes));
  const existing = await readCloudProject(db, roomId);
  const row: CloudProjectRow = existing && existing.tier !== 'off'
    ? { ...existing, tier }
    : {
      room_id: roomId, payer_user_id: payerUserId, tier, measured_day: day, day_max_bytes: size, previous_day_max_bytes: 0,
      paid_through: existing?.paid_through ?? null, unpaid_since: null, offered_to_member: null, operator_notified_at: null,
      enabled_at: stamp, updated_at: stamp,
    };
  const month = monthKey(now);
  let outcome: CloudChargeResult = { status: 'already-charged', credits: 0, month, balance: 0 };
  if (row.paid_through !== month) {
    const credits = remainingMonthCredits(chargedBytes(row), now, terms);
    const spent = await spendCredits(db, row.payer_user_id, credits, CLOUD_STORAGE_SOURCE, `${roomId}:${month}`, `Cloud storage ${month} (from ${day})`,
      { roomId, tier, bytes: chargedBytes(row), prorated: true });
    if (spent.insufficient) return { status: 'insufficient', credits, month, balance: spent.balance };
    row.paid_through = month;
    outcome = { status: spent.charged ? 'charged' : 'already-charged', credits: spent.entry ? -spent.entry.amount : credits, month, balance: spent.balance };
  }
  await db.prepare(`INSERT INTO cloud_projects (room_id, payer_user_id, tier, measured_day, day_max_bytes, previous_day_max_bytes, paid_through, unpaid_since, enabled_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
    ON CONFLICT(room_id) DO UPDATE SET tier = excluded.tier, payer_user_id = excluded.payer_user_id, measured_day = excluded.measured_day,
      day_max_bytes = excluded.day_max_bytes, previous_day_max_bytes = excluded.previous_day_max_bytes, paid_through = excluded.paid_through,
      unpaid_since = NULL, operator_notified_at = NULL, enabled_at = excluded.enabled_at, updated_at = excluded.updated_at`)
    .bind(roomId, row.payer_user_id, tier, row.measured_day, row.day_max_bytes, row.previous_day_max_bytes, row.paid_through, row.enabled_at, stamp).run();
  if (outcome.status === 'charged') await recordPaidBytes(db, roomId, chargedBytes(row), monthKey(now));
  return outcome;
}

/**
 * The managing person changed. The month already paid stays paid by the person before; the new one
 * pays from the next charge on (decision: "bis dahin zahlt die bisherige Person").
 */
export async function transferCloudProjectPayer(db: AppD1Database, roomId: string, payerUserId: string, now: Date): Promise<boolean> {
  const result = await db.prepare("UPDATE cloud_projects SET payer_user_id = ?, offered_to_member = NULL, updated_at = ? WHERE room_id = ? AND tier != 'off'")
    .bind(payerUserId, now.toISOString(), roomId).run();
  return ((result as { meta?: { changes?: number } }).meta?.changes ?? 1) > 0;
}

/** The payer offers the payment to another managing person, who accepts after seeing the costs (null withdraws). */
export async function offerCloudProjectPayment(db: AppD1Database, roomId: string, memberId: string | null, now: Date): Promise<void> {
  await db.prepare("UPDATE cloud_projects SET offered_to_member = ?, updated_at = ? WHERE room_id = ? AND tier != 'off'").bind(memberId, now.toISOString(), roomId).run();
}

/** Switches off. What was paid in advance for this month is not refunded. */
export async function disableCloudProject(db: AppD1Database, roomId: string, now: Date): Promise<void> {
  await db.prepare("UPDATE cloud_projects SET tier = 'off', offered_to_member = NULL, updated_at = ? WHERE room_id = ?").bind(now.toISOString(), roomId).run();
}

export interface CloudBillingRun { month: string; results: Array<{ roomId: string; payerUserId: string } & CloudChargeResult> }

/**
 * The monthly run (a cron worker calls it daily; a month is charged once): every room in the cloud
 * whose current month is not paid yet is charged in advance after its latest measured size. A room
 * that cannot be paid keeps `unpaid_since` for the warnings and the grace period that follow.
 * Months a run missed are not charged afterwards.
 */
export async function runCloudStorageBilling(env: Pick<Env, 'COLLAB_FEATURES'> & { DB: AppD1Database }, now: Date,
  terms: CloudStorageTerms = CLOUD_STORAGE_TERMS): Promise<CloudBillingRun | { skipped: 'disabled' }> {
  if (!isCloudStorageEnabled(env)) return { skipped: 'disabled' };
  const month = monthKey(now);
  const due = await env.DB.prepare("SELECT * FROM cloud_projects WHERE tier != 'off' AND (paid_through IS NULL OR paid_through < ?) ORDER BY room_id")
    .bind(month).all<CloudProjectRow>();
  const results: CloudBillingRun['results'] = [];
  for (const row of due.results ?? []) {
    results.push({ roomId: row.room_id, payerUserId: row.payer_user_id, ...await chargeMonth(env.DB, row, monthlyCredits(chargedBytes(row), terms), now) });
  }
  return { month, results };
}

/** Asks the room (its Durable Object) how many bytes it stores. Null when it cannot say. */
export async function measureRoomBytes(env: Pick<Env, 'COLLAB_ROOM'>, roomId: string): Promise<number | null> {
  const rooms = env.COLLAB_ROOM;
  if (!rooms) return null;
  const response = await rooms.get(rooms.idFromName(roomId)).fetch(new Request('https://collab-room/', { headers: { 'X-Collab-Internal': 'size' } }));
  if (!response.ok) return null;
  const { bytes } = await response.json() as { bytes?: unknown };
  return typeof bytes === 'number' && Number.isFinite(bytes) ? bytes : null;
}

/** Bytes this room keeps in the media bucket (functions/lib/cloudMedia.ts): complete objects and parts of open uploads. */
export async function storedMediaBytes(db: AppD1Database, roomId: string): Promise<number> {
  const done = await db
    .prepare('SELECT COALESCE(SUM(bytes), 0) AS bytes FROM cloud_media_objects WHERE room_id = ? AND completed_at IS NOT NULL')
    .bind(roomId)
    .first<{ bytes: number }>();
  const open = await db
    .prepare('SELECT COALESCE(SUM(bytes), 0) AS bytes FROM cloud_media_parts WHERE room_id = ?')
    .bind(roomId)
    .first<{ bytes: number }>();
  return (done?.bytes ?? 0) + (open?.bytes ?? 0);
}

/**
 * What a room in the cloud keeps: the project in its room, plus its media in the bucket. Null when the room cannot
 * say. Without migration 0033 the media count as none, and the log says so.
 */
export async function measureCloudBytes(env: Pick<Env, 'COLLAB_ROOM'>, db: AppD1Database, roomId: string): Promise<number | null> {
  const room = await measureRoomBytes(env, roomId);
  if (room === null) return null;
  const media = await storedMediaBytes(db, roomId).catch(error => {
    console.error('Cloud storage: media bytes could not be read (migration 0033?)', roomId, error);
    return 0;
  });
  return room + media;
}

export interface CloudStorageDay {
  measured: number;
  unmeasured: string[];
  billing: CloudBillingRun;
  /** Rooms that grew within a paid month: the rest of the month charged for the new size. */
  grown: Array<{ roomId: string } & CloudChargeResult>;
  /**
   * Rooms keeping originals whose payer has no plan any more: no new originals go up there, and nothing is removed;
   * the room's view says so (`planEndedNote`). Reported and logged every day, so the operator sees it.
   */
  originalsWithoutPlan: string[];
  operator: OperatorDeletionReport;
}

/**
 * The daily job: measure every room in the cloud, then charge the months that are due. A room that
 * cannot be measured keeps its last size and is named in the result, never skipped silently.
 */
export async function runCloudStorageDay(env: Pick<Env, 'COLLAB_FEATURES' | 'COLLAB_ROOM'> & { DB: AppD1Database }, now: Date,
  terms: CloudStorageTerms = CLOUD_STORAGE_TERMS): Promise<CloudStorageDay | { skipped: 'disabled' }> {
  if (!isCloudStorageEnabled(env)) return { skipped: 'disabled' };
  const rooms = await env.DB.prepare("SELECT room_id FROM cloud_projects WHERE tier != 'off' ORDER BY room_id").all<{ room_id: string }>();
  let measured = 0; const unmeasured: string[] = [];
  for (const { room_id: roomId } of rooms.results ?? []) {
    const bytes = await measureCloudBytes(env, env.DB, roomId).catch(error => { console.error('Cloud storage: room could not be measured', roomId, error); return null; });
    if (bytes !== null && await recordCloudProjectSize(env.DB, roomId, bytes, now)) measured++;
    else unmeasured.push(roomId);
  }
  if (unmeasured.length) console.warn('Cloud storage: rooms keep their last size', unmeasured);
  const billing = await runCloudStorageBilling(env, now, terms) as CloudBillingRun;
  const grown: CloudStorageDay['grown'] = [];
  for (const { room_id: roomId } of rooms.results ?? []) {
    const result = await topUpCloudProject(env.DB, roomId, now, terms);
    if (result) grown.push({ roomId, ...result });
  }
  const originalsWithoutPlan = await roomsWithoutPlan(env.DB, now);
  if (originalsWithoutPlan.length) console.warn('Cloud storage: originals kept without a plan; nothing new goes up there', originalsWithoutPlan);
  return { measured, unmeasured, billing, grown, originalsWithoutPlan, operator: await operatorDeletionReport(env.DB, now, terms) };
}

/** Rooms keeping originals whose payer has no running plan, while originals need one. */
async function roomsWithoutPlan(db: AppD1Database, now: Date): Promise<string[]> {
  if (!CLOUD_PLAN_NEEDED_FOR) return [];
  const tiers = CLOUD_PLAN_NEEDED_FOR === 'media' ? "tier != 'off'" : "tier = 'originals'";
  const rooms = await db.prepare(`SELECT room_id, payer_user_id FROM cloud_projects WHERE ${tiers} ORDER BY room_id`)
    .all<{ room_id: string; payer_user_id: string }>();
  const without: string[] = [];
  for (const row of rooms.results ?? []) if (!(await hasCloudPlan(db, row.payer_user_id, now))) without.push(row.room_id);
  return without;
}

const DAY = 24 * 60 * 60 * 1000;
export type CloudStanding =
  | { state: 'paid' | 'warning'; daysLeft: number }
  | { state: 'grace' | 'read-only'; until: string }
  | { state: 'deletion-due'; since: string };

/**
 * Where a room in the cloud stands, from its row and the payer's balance (proposal, see CloudStorageTerms):
 * paid, warned (the balance lasts fewer than `warnDaysBefore` days), in the grace period after a failed charge,
 * read-only after it, or due for deletion. Reports only; it changes nothing.
 */
export function cloudStorageStanding(row: Pick<CloudProjectRow, 'unpaid_since' | 'day_max_bytes' | 'previous_day_max_bytes'>, balance: number, now: Date,
  terms: CloudStorageTerms = CLOUD_STORAGE_TERMS): CloudStanding {
  if (row.unpaid_since) {
    const start = Date.parse(row.unpaid_since), graceEnd = start + terms.graceDays * DAY, readOnlyEnd = graceEnd + terms.readOnlyDays * DAY;
    if (now.getTime() < graceEnd) return { state: 'grace', until: new Date(graceEnd).toISOString() };
    if (now.getTime() < readOnlyEnd) return { state: 'read-only', until: new Date(readOnlyEnd).toISOString() };
    return { state: 'deletion-due', since: new Date(readOnlyEnd).toISOString() };
  }
  const perDay = monthlyCredits(chargedBytes(row), terms) / 30, daysLeft = Math.floor(Math.max(0, balance) / perDay);
  return { state: daysLeft < terms.warnDaysBefore ? 'warning' : 'paid', daysLeft };
}

/** The day an unpaid room is due for deletion: after the grace period and the read-only time. */
export const deletionDate = (unpaidSince: string, terms: CloudStorageTerms = CLOUD_STORAGE_TERMS): Date =>
  new Date(Date.parse(unpaidSince) + (terms.graceDays + terms.readOnlyDays) * DAY);

/** One room for the operator: no names, no content, only what decides about deletion. */
export interface OperatorDeletionItem { roomId: string; bytes: number; unpaidSince: string; deleteOn: string; daysLeft: number; operatorNotified: boolean }
export interface OperatorDeletionReport {
  /** Rooms whose deletion comes within the first notice period: the operator hears of each before. */
  upcoming: OperatorDeletionItem[];
  /** Due and the operator was told: the only rooms a deletion step may take. */
  deletable: OperatorDeletionItem[];
  /** Due, but the operator was not told successfully: kept. */
  held: OperatorDeletionItem[];
}

/**
 * The separate report for the operator (decision Roman, 9.12.: told before and after every deletion). It deletes
 * nothing; a deletion step may only take `deletable`, and only after `recordOperatorNotified` stored a successful message.
 */
export async function operatorDeletionReport(db: AppD1Database, now: Date, terms: CloudStorageTerms = CLOUD_STORAGE_TERMS): Promise<OperatorDeletionReport> {
  const rows = await db.prepare("SELECT * FROM cloud_projects WHERE tier != 'off' AND unpaid_since IS NOT NULL ORDER BY unpaid_since, room_id").all<CloudProjectRow>();
  const window = Math.max(0, ...terms.deletionNoticeDays) * DAY, report: OperatorDeletionReport = { upcoming: [], deletable: [], held: [] };
  for (const row of rows.results ?? []) {
    const deleteOn = deletionDate(row.unpaid_since!, terms), left = deleteOn.getTime() - now.getTime();
    const item: OperatorDeletionItem = { roomId: row.room_id, bytes: chargedBytes(row), unpaidSince: row.unpaid_since!, deleteOn: deleteOn.toISOString(),
      daysLeft: Math.max(0, Math.ceil(left / DAY)), operatorNotified: row.operator_notified_at !== null };
    if (left > window) continue;
    if (left > 0) report.upcoming.push(item);
    else (item.operatorNotified ? report.deletable : report.held).push(item);
  }
  if (report.held.length) console.warn('Cloud storage: rooms due for deletion are kept until the operator was told', report.held.map(item => item.roomId));
  return report;
}

/** The operator channel delivered the message about this room (called by the channel after a successful send). */
export async function recordOperatorNotified(db: AppD1Database, roomId: string, now: Date): Promise<void> {
  await db.prepare('UPDATE cloud_projects SET operator_notified_at = ?, updated_at = ? WHERE room_id = ?').bind(now.toISOString(), now.toISOString(), roomId).run();
}
