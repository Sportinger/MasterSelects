import { spendCredits } from './credits';
import type { AppD1Database, Env } from './env';

/**
 * Cloud storage of shared projects: daily size measurement and the monthly charge in credits.
 * Decisions (Roman, 2026-12-09): 40 credits per GB and month, at least 20 per project and month,
 * charged in advance after the latest measured size; the managing person pays. Every function
 * takes the time as an argument, so tests run against a test clock.
 */

/** Prices are settings, not wired into the logic. */
export interface CloudStorageTerms {
  creditsPerGbMonth: number;
  minimumCreditsPerMonth: number;
}
export const CLOUD_STORAGE_TERMS: CloudStorageTerms = { creditsPerGbMonth: 40, minimumCreditsPerMonth: 20 };

/** Binary gigabyte: a project is charged for 1 GB per 2^30 bytes. */
export const GB = 1024 ** 3;
export const CLOUD_STORAGE_SOURCE = 'cloud-storage';

export type CloudTier = 'edit' | 'originals' | 'off';
export interface CloudProjectRow {
  room_id: string;
  payer_user_id: string;
  tier: CloudTier;
  measured_day: string | null;
  day_max_bytes: number;
  previous_day_max_bytes: number;
  paid_through: string | null;
  unpaid_since: string | null;
  enabled_at: string;
  updated_at: string;
}

/** The switch: off (absent) in production until the cloud storage is released. */
export function isCloudStorageEnabled(env: Pick<Env, 'COLLAB_CLOUD_STORAGE'>): boolean {
  return env.COLLAB_CLOUD_STORAGE === 'on';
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
  await db.prepare('UPDATE cloud_projects SET paid_through = ?, unpaid_since = NULL, updated_at = ? WHERE room_id = ?')
    .bind(month, now.toISOString(), row.room_id).run();
  return { status: spent.charged ? 'charged' : 'already-charged', credits: spent.entry ? -spent.entry.amount : credits, month, balance: spent.balance };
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
    : { room_id: roomId, payer_user_id: payerUserId, tier, measured_day: day, day_max_bytes: size, previous_day_max_bytes: 0, paid_through: existing?.paid_through ?? null, unpaid_since: null, enabled_at: stamp, updated_at: stamp };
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
      unpaid_since = NULL, enabled_at = excluded.enabled_at, updated_at = excluded.updated_at`)
    .bind(roomId, row.payer_user_id, tier, row.measured_day, row.day_max_bytes, row.previous_day_max_bytes, row.paid_through, row.enabled_at, stamp).run();
  return outcome;
}

/**
 * The managing person changed. The month already paid stays paid by the person before; the new one
 * pays from the next charge on (decision: "bis dahin zahlt die bisherige Person").
 */
export async function transferCloudProjectPayer(db: AppD1Database, roomId: string, payerUserId: string, now: Date): Promise<boolean> {
  const result = await db.prepare("UPDATE cloud_projects SET payer_user_id = ?, updated_at = ? WHERE room_id = ? AND tier != 'off'")
    .bind(payerUserId, now.toISOString(), roomId).run();
  return ((result as { meta?: { changes?: number } }).meta?.changes ?? 1) > 0;
}

/** Switches off. What was paid in advance for this month is not refunded. */
export async function disableCloudProject(db: AppD1Database, roomId: string, now: Date): Promise<void> {
  await db.prepare("UPDATE cloud_projects SET tier = 'off', updated_at = ? WHERE room_id = ?").bind(now.toISOString(), roomId).run();
}

export interface CloudBillingRun { month: string; results: Array<{ roomId: string; payerUserId: string } & CloudChargeResult> }

/**
 * The monthly run (a cron worker calls it daily; a month is charged once): every room in the cloud
 * whose current month is not paid yet is charged in advance after its latest measured size. A room
 * that cannot be paid keeps `unpaid_since` for the warnings and the grace period that follow.
 * Months a run missed are not charged afterwards.
 */
export async function runCloudStorageBilling(env: Pick<Env, 'COLLAB_CLOUD_STORAGE'> & { DB: AppD1Database }, now: Date,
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
  const response = await rooms.get(rooms.idFromName(roomId)).fetch(new Request('https://collab-room/', { headers: { 'X-Collab-Measure': 'size' } }));
  if (!response.ok) return null;
  const { bytes } = await response.json() as { bytes?: unknown };
  return typeof bytes === 'number' && Number.isFinite(bytes) ? bytes : null;
}

export interface CloudStorageDay { measured: number; unmeasured: string[]; billing: CloudBillingRun }

/**
 * The daily job: measure every room in the cloud, then charge the months that are due. A room that
 * cannot be measured keeps its last size and is named in the result, never skipped silently.
 */
export async function runCloudStorageDay(env: Pick<Env, 'COLLAB_CLOUD_STORAGE' | 'COLLAB_ROOM'> & { DB: AppD1Database }, now: Date,
  terms: CloudStorageTerms = CLOUD_STORAGE_TERMS): Promise<CloudStorageDay | { skipped: 'disabled' }> {
  if (!isCloudStorageEnabled(env)) return { skipped: 'disabled' };
  const rooms = await env.DB.prepare("SELECT room_id FROM cloud_projects WHERE tier != 'off' ORDER BY room_id").all<{ room_id: string }>();
  let measured = 0; const unmeasured: string[] = [];
  for (const { room_id: roomId } of rooms.results ?? []) {
    const bytes = await measureRoomBytes(env, roomId).catch(error => { console.error('Cloud storage: room could not be measured', roomId, error); return null; });
    if (bytes !== null && await recordCloudProjectSize(env.DB, roomId, bytes, now)) measured++;
    else unmeasured.push(roomId);
  }
  if (unmeasured.length) console.warn('Cloud storage: rooms keep their last size', unmeasured);
  const billing = await runCloudStorageBilling(env, now, terms) as CloudBillingRun;
  return { measured, unmeasured, billing };
}
