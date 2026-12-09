import { getCreditBalance } from './credits';
import {
  CLOUD_STORAGE_TERMS,
  GB,
  chargedBytes,
  cloudStorageStanding,
  deletionDate,
  monthKey,
  monthlyCredits,
  operatorDeletionReport,
  recordOperatorNotified,
  type CloudProjectRow,
  type CloudStorageTerms,
  type OperatorDeletionItem,
} from './cloudStorage';
import { cloudMailText, operatorText, type CloudMailFacts, type CloudMailKind } from './cloudStorageMailTexts';
import type { CloudMediaBucket } from './cloudMedia';
import { mediaHoldsRoomDeletion, runMediaEnforcement } from './cloudMediaEnforcement';
import type { AppD1Database } from './env';

/**
 * Enforcing the cloud storage deadlines (decision Roman, 2026-12-09), each step behind its own switch, all off by default:
 * the parts `lock`, `notify`, `delete` and `mail` of CLOUD_ENFORCE (per database, see workers/collab-room/wrangler.toml).
 * - lock: after the grace period the room is read-only (it serves its state, takes nothing new); a payment lifts it.
 * - notify: the operator hears of every room before its deletion; only a confirmed message counts.
 * - delete: only rooms the operator was told about, at least 24 h after that, not held, at most 20 per run.
 * - mail: the paying person gets each notice once; the texts are in cloudStorageMailTexts.ts.
 */
export type EnforcementPart = 'lock' | 'notify' | 'delete' | 'mail';
const PARTS: readonly EnforcementPart[] = ['lock', 'notify', 'delete', 'mail'];
export const readEnforcement = (value: unknown): Set<EnforcementPart> =>
  new Set(typeof value === 'string' ? PARTS.filter(part => value.split(',').map(item => item.trim()).includes(part)) : []);

export const ENFORCEMENT_LIMITS = { deletionsPerRun: 20, hoursAfterNotice: 24, sendTimeoutMs: 10_000 } as const;
const HOUR = 60 * 60 * 1000, DAY = 24 * HOUR;

/** Sends one message; true only when the other side confirmed it. Never throws. */
export interface Channel<T> { send(message: T): Promise<boolean> }
export interface OperatorSecrets { OPERATOR_TELEGRAM_TOKEN?: string; OPERATOR_TELEGRAM_CHAT_ID?: string }
export interface MailSecrets { RESEND_API_KEY?: string; AUTH_EMAIL_FROM?: string }

/** Telegram to the operator. Confirmed means HTTP 200 with `ok: true` and a message id; the token never reaches a log. */
export function telegramChannel(env: OperatorSecrets, fetcher: typeof fetch = fetch): Channel<string> | null {
  const token = env.OPERATOR_TELEGRAM_TOKEN?.trim(), chat = env.OPERATOR_TELEGRAM_CHAT_ID?.trim();
  if (!token || !chat) return null;
  return {
    async send(text) {
      try {
        const response = await fetcher(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text }),
          signal: AbortSignal.timeout(ENFORCEMENT_LIMITS.sendTimeoutMs),
        });
        const body = await response.json().catch(() => null) as { ok?: unknown; result?: { message_id?: unknown } } | null;
        const confirmed = response.status === 200 && body?.ok === true && typeof body.result?.message_id === 'number';
        if (!confirmed) console.error('Cloud storage: the operator message was not confirmed', response.status);
        return confirmed;
      } catch (error) {
        console.error('Cloud storage: the operator message failed', error instanceof Error ? error.name : 'error');
        return false;
      }
    },
  };
}

/** Mail through Resend, like the sign-in mails. Confirmed means a 2xx answer with an id. */
export function resendChannel(env: MailSecrets, fetcher: typeof fetch = fetch): Channel<{ to: string; subject: string; text: string }> | null {
  const key = env.RESEND_API_KEY?.trim(), from = env.AUTH_EMAIL_FROM?.trim();
  if (!key || !from) return null;
  return {
    async send({ to, subject, text }) {
      try {
        const response = await fetcher('https://api.resend.com/emails', {
          method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ from, to: [to], subject, text }), signal: AbortSignal.timeout(ENFORCEMENT_LIMITS.sendTimeoutMs),
        });
        const body = await response.json().catch(() => null) as { id?: unknown } | null;
        const confirmed = response.ok && typeof body?.id === 'string';
        if (!confirmed) console.error('Cloud storage: a mail was not accepted', response.status);
        return confirmed;
      } catch (error) {
        console.error('Cloud storage: a mail failed', error instanceof Error ? error.name : 'error');
        return false;
      }
    },
  };
}

export interface EnforcementContext {
  db: AppD1Database;
  parts: Set<EnforcementPart>;
  /** Asks the room (its Durable Object): `cloud-lock`, `cloud-unlock`, `cloud-delete`. True when it did it. */
  room(roomId: string, question: 'cloud-lock' | 'cloud-unlock' | 'cloud-delete'): Promise<boolean>;
  /** Whether a switched-off room still keeps project content, and whether a device has all of it; null when it cannot say. */
  hasContent(roomId: string): Promise<{ content: boolean; synced: boolean } | null>;
  operator: Channel<string> | null;
  mail: Channel<{ to: string; subject: string; text: string }> | null;
  /** `production` or `preview`, named in the operator messages. */
  target: string;
  link?: string;
  /** The media bucket of this database (functions/lib/cloudMediaEnforcement.ts); null or absent without a binding. */
  media?: CloudMediaBucket | null;
}
export interface EnforcementRun {
  locked: string[]; unlocked: string[]; notified: string[]; deleted: string[];
  /** Not done, each with the reason: a room that did not answer, a message not confirmed, a missing secret. */
  kept: Array<{ roomId: string; step: EnforcementPart; reason: string }>;
  mailed: Array<{ roomId: string; kind: CloudMailKind }>;
}

const dateText = (iso: string | null) => iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : null;
const sizeText = (bytes: number) => bytes >= GB ? `${(bytes / GB).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`;
const rows = async (db: AppD1Database, where: string) => (await db.prepare(`SELECT * FROM cloud_projects WHERE ${where} ORDER BY room_id`).all<CloudProjectRow & EnforcementColumns>()).results ?? [];
interface EnforcementColumns {
  locked_at: string | null;
  operator_hold: number;
  deleted_at: string | null;
  left_content_at: string | null;
  /** Migration 0033; absent before it. */
  originals_deleted_at?: string | null;
}
/** Days a switched-off room may keep a project no device confirmed having, before it is removed (after the operator was told). */
export const LEFT_CONTENT_DAYS = 30;

/** The day the room becomes read-only: the end of the grace period after the first failed charge. */
export const readOnlyDate = (unpaidSince: string, terms: CloudStorageTerms = CLOUD_STORAGE_TERMS): Date => new Date(Date.parse(unpaidSince) + terms.graceDays * DAY);

/**
 * One run, after the daily measurement and charge (workers/collab-room/src/cloudStorageCron.ts). Says in the result
 * and the log what it did and what it kept, never silently. A lock is lifted whenever the room is paid or `lock` is off.
 */
export async function runCloudEnforcement(context: EnforcementContext, now: Date, terms: CloudStorageTerms = CLOUD_STORAGE_TERMS): Promise<EnforcementRun> {
  const { db, parts } = context, stamp = now.toISOString();
  const run: EnforcementRun = { locked: [], unlocked: [], notified: [], deleted: [], kept: [], mailed: [] };
  const keepHere = (roomId: string, step: EnforcementPart, reason: string) => keep(run, context, roomId, step, reason);
  // A database without migration 0032 has nothing to enforce yet; measuring and charging ran before and stay valid.
  if (!(await hasEnforcementColumns(db))) {
    console.error(`Cloud storage (${context.target}): enforcement skipped, the database lacks migration 0032`);
    return run;
  }

  // 1. Read-only after the grace period; lifted by a payment, or when the switch is off.
  for (const row of await rows(db, "tier != 'off'")) {
    const due = parts.has('lock') && row.unpaid_since !== null && now >= readOnlyDate(row.unpaid_since, terms);
    if (due && !row.locked_at) {
      if (await context.room(row.room_id, 'cloud-lock').catch(() => false)) {
        await db.prepare('UPDATE cloud_projects SET locked_at = ?, updated_at = ? WHERE room_id = ?').bind(stamp, stamp, row.room_id).run();
        run.locked.push(row.room_id);
      } else keepHere(row.room_id, 'lock', 'the room did not answer');
    } else if (!due && row.locked_at) {
      if (await context.room(row.room_id, 'cloud-unlock').catch(() => false)) {
        await db.prepare('UPDATE cloud_projects SET locked_at = NULL, updated_at = ? WHERE room_id = ?').bind(stamp, row.room_id).run();
        run.unlocked.push(row.room_id);
      } else keepHere(row.room_id, 'lock', 'the room did not answer to the unlock');
    }
  }

  // 1b. Media: the originals first, the rest at least 30 days later, each after a confirmed message to the operator.
  await runMediaEnforcement(
    { db, parts, operator: context.operator, bucket: context.media ?? null, target: context.target, limit: ENFORCEMENT_LIMITS.deletionsPerRun },
    run,
    now,
    keepHere,
    terms,
  );

  // 2. The operator hears of every room before its deletion. Only a confirmed message is recorded.
  const report = await operatorDeletionReport(db, now, terms);
  const facts = (item: OperatorDeletionItem) => ({ target: context.target, room: item.roomId, size: sizeText(item.bytes),
    unpaidSince: dateText(item.unpaidSince)!, deleteOn: dateText(item.deleteOn)!, daysLeft: item.daysLeft });
  if (parts.has('notify')) {
    for (const item of [...report.upcoming, ...report.held].filter(entry => !entry.operatorNotified)) {
      if (!context.operator) { keepHere(item.roomId, 'notify', 'OPERATOR_TELEGRAM_TOKEN or OPERATOR_TELEGRAM_CHAT_ID is not set'); continue; }
      if (await context.operator.send(operatorText('upcoming', facts(item)))) { await recordOperatorNotified(db, item.roomId, now); run.notified.push(item.roomId); }
      else keepHere(item.roomId, 'notify', 'the message was not confirmed');
    }
  }

  // 3. Deletion: told at least 24 h ago, not held, at most 20 per run.
  const deletedRows: Array<CloudProjectRow & EnforcementColumns> = [];
  if (parts.has('delete') && report.deletable.length) {
    const candidates = (await rows(db, "tier != 'off' AND unpaid_since IS NOT NULL AND operator_notified_at IS NOT NULL"))
      .filter(row => report.deletable.some(item => item.roomId === row.room_id));
    let done = 0, limitTold = false;
    for (const row of candidates) {
      if (row.operator_hold) { keepHere(row.room_id, 'delete', 'held by the operator'); continue; }
      const media = await mediaHoldsRoomDeletion(db, { room_id: row.room_id, originals_deleted_at: row.originals_deleted_at ?? null }, now);
      if (media) { keepHere(row.room_id, 'delete', media); continue; }
      if (now.getTime() - Date.parse(row.operator_notified_at!) < ENFORCEMENT_LIMITS.hoursAfterNotice * HOUR) { keepHere(row.room_id, 'delete', 'told less than 24 h ago'); continue; }
      if (done >= ENFORCEMENT_LIMITS.deletionsPerRun) {
        keepHere(row.room_id, 'delete', 'the limit of one run is reached');
        if (!limitTold) { limitTold = true; await context.operator?.send(operatorText('limit', facts(report.deletable[0]!))); }
        continue;
      }
      if (!await context.room(row.room_id, 'cloud-delete').catch(() => false)) { keepHere(row.room_id, 'delete', 'the room did not answer'); continue; }
      await db.prepare("UPDATE cloud_projects SET tier = 'off', deleted_at = ?, locked_at = NULL, offered_to_member = NULL, updated_at = ? WHERE room_id = ?").bind(stamp, stamp, row.room_id).run();
      run.deleted.push(row.room_id); deletedRows.push(row); done++;
      const item = report.deletable.find(entry => entry.roomId === row.room_id)!;
      if (!await context.operator?.send(operatorText('deleted', facts(item)))) console.error(`Cloud storage (${context.target}): the operator was not told that ${row.room_id} was deleted`);
    }
  } else if (report.deletable.length) console.log(`Cloud storage (${context.target}): ${report.deletable.length} rooms are due for deletion, deleting is off`);

  await removeLeftContent(context, run, now);

  // 4. Mails to the paying person, each once.
  if (parts.has('mail')) await sendMails(context, run, now, terms, deletedRows);
  console.log(`Cloud storage (${context.target}): enforcement`, { parts: [...parts], locked: run.locked.length, unlocked: run.unlocked.length,
    notified: run.notified.length, deleted: run.deleted.length, kept: run.kept.length, mailed: run.mailed.length });
  return run;
}

/**
 * A switched-off room keeps the project; it only notes when a device has all of it (Room.discardIfSynced). It is
 * removed by the same rule as a deletion (operator told and confirmed, 24 h later, not held): from the next run once a
 * device has everything, otherwise LEFT_CONTENT_DAYS after switching off.
 */
async function removeLeftContent(context: EnforcementContext, run: EnforcementRun, now: Date): Promise<void> {
  const { db, parts } = context, stamp = now.toISOString(), due = new Date(now.getTime() - LEFT_CONTENT_DAYS * DAY).toISOString();
  let done = 0;
  for (const row of await rows(db, "tier = 'off' AND left_content_at IS NOT NULL")) {
    const state = await context.hasContent(row.room_id).catch(() => null);
    if (state && !state.content) { await db.prepare('UPDATE cloud_projects SET left_content_at = NULL, updated_at = ? WHERE room_id = ?').bind(stamp, row.room_id).run(); continue; }
    if (!state?.synced && row.left_content_at! > due) continue;
    const facts = { target: context.target, room: row.room_id, size: sizeText(chargedBytes(row)), unpaidSince: dateText(row.left_content_at)!,
      deleteOn: dateText(new Date(Math.max(now.getTime(), Date.parse(row.left_content_at!) + LEFT_CONTENT_DAYS * DAY) + ENFORCEMENT_LIMITS.hoursAfterNotice * HOUR).toISOString())!, daysLeft: 1 };
    if (!row.operator_notified_at) {
      if (!parts.has('notify')) continue;
      if (!context.operator) { keep(run, context, row.room_id, 'notify', 'OPERATOR_TELEGRAM_TOKEN or OPERATOR_TELEGRAM_CHAT_ID is not set'); continue; }
      if (await context.operator.send(operatorText('leftover', facts))) { await recordOperatorNotified(db, row.room_id, now); run.notified.push(row.room_id); }
      else keep(run, context, row.room_id, 'notify', 'the message was not confirmed');
      continue;
    }
    if (!parts.has('delete')) continue;
    if (row.operator_hold) { keep(run, context, row.room_id, 'delete', 'held by the operator'); continue; }
    if (now.getTime() - Date.parse(row.operator_notified_at) < ENFORCEMENT_LIMITS.hoursAfterNotice * HOUR) continue;
    if (done >= ENFORCEMENT_LIMITS.deletionsPerRun) { keep(run, context, row.room_id, 'delete', 'the limit of one run is reached'); continue; }
    if (!await context.room(row.room_id, 'cloud-delete').catch(() => false)) { keep(run, context, row.room_id, 'delete', 'the room did not answer'); continue; }
    await db.prepare('UPDATE cloud_projects SET left_content_at = NULL, deleted_at = ?, updated_at = ? WHERE room_id = ?').bind(stamp, stamp, row.room_id).run();
    run.deleted.push(row.room_id); done++;
    if (!await context.operator?.send(operatorText('leftover-deleted', facts))) console.error(`Cloud storage (${context.target}): the operator was not told that ${row.room_id} was cleared`);
  }
}

async function sendMails(context: EnforcementContext, run: EnforcementRun, now: Date, terms: CloudStorageTerms, deletedRows: CloudProjectRow[]): Promise<void> {
  const { db, parts } = context, deleted = new Set(deletedRows.map(row => row.room_id));
  const all = [...await rows(db, "tier != 'off'"), ...deletedRows.map(row => ({ ...row, locked_at: null, operator_hold: 0, deleted_at: now.toISOString() }))];
  for (const row of all) {
    const balance = await getCreditBalance(db, row.payer_user_id), standing = cloudStorageStanding(row, balance, now, terms);
    const deleteOn = row.unpaid_since ? deletionDate(row.unpaid_since, terms).toISOString() : null;
    const daysToDeletion = deleteOn ? Math.max(0, Math.ceil((Date.parse(deleteOn) - now.getTime()) / DAY)) : 0;
    let notice: { kind: CloudMailKind; due: string } | null = null;
    if (deleted.has(row.room_id)) notice = { kind: 'deleted', due: deleteOn!.slice(0, 10) };
    else if (row.unpaid_since && parts.has('delete') && parts.has('notify') && daysToDeletion <= 30) {
      const step = ([1, 7, 30] as const).find(days => daysToDeletion <= days)!;
      notice = { kind: `deletion-${step}`, due: deleteOn!.slice(0, 10) };
    } else if (row.unpaid_since && 'locked_at' in row && row.locked_at) notice = { kind: 'read-only', due: row.unpaid_since.slice(0, 10) };
    else if (row.unpaid_since) notice = { kind: 'payment-failed', due: row.unpaid_since.slice(0, 10) };
    else if (standing.state === 'warning') notice = { kind: 'warning', due: monthKey(now) };
    if (!notice) continue;
    const sent = await db.prepare('SELECT sent_at FROM cloud_notices WHERE room_id = ? AND kind = ? AND due_on = ?').bind(row.room_id, notice.kind, notice.due).first();
    if (sent) continue;
    if (!context.mail) { keepMail(run, context, row.room_id, 'RESEND_API_KEY or AUTH_EMAIL_FROM is not set'); continue; }
    const payer = await db.prepare('SELECT email FROM users WHERE id = ?').bind(row.payer_user_id).first<{ email: string | null }>();
    if (!payer?.email) { keepMail(run, context, row.room_id, 'the paying account has no mail address'); continue; }
    const perMonth = monthlyCredits(chargedBytes(row), terms);
    const facts: CloudMailFacts = {
      project: `your shared project (room ${row.room_id.slice(0, 8)})`, creditsPerMonth: perMonth, balance,
      daysLeft: standing.state === 'paid' || standing.state === 'warning' ? standing.daysLeft : 0,
      unpaidSince: dateText(row.unpaid_since), readOnlyOn: row.unpaid_since ? dateText(readOnlyDate(row.unpaid_since, terms).toISOString()) : null,
      deleteOn: dateText(deleted.has(row.room_id) ? now.toISOString() : deleteOn), daysToDeletion, link: context.link ?? 'https://www.masterselects.com/editor',
      locks: parts.has('lock'), deletes: parts.has('delete') && parts.has('notify'),
    };
    if (await context.mail.send({ to: payer.email, ...cloudMailText(notice.kind, facts) })) {
      await db.prepare('INSERT OR IGNORE INTO cloud_notices (room_id, kind, due_on, sent_at) VALUES (?, ?, ?, ?)').bind(row.room_id, notice.kind, notice.due, now.toISOString()).run();
      run.mailed.push({ roomId: row.room_id, kind: notice.kind });
    } else keepMail(run, context, row.room_id, 'the mail was not accepted');
  }
}
function keep(run: EnforcementRun, context: EnforcementContext, roomId: string, step: EnforcementPart, reason: string): void {
  run.kept.push({ roomId, step, reason });
  console.warn(`Cloud storage (${context.target}): ${step} kept for ${roomId}: ${reason}`);
}
const keepMail = (run: EnforcementRun, context: EnforcementContext, roomId: string, reason: string) => keep(run, context, roomId, 'mail', reason);

async function hasEnforcementColumns(db: AppD1Database): Promise<boolean> {
  return db.prepare('SELECT locked_at, operator_hold, deleted_at, left_content_at FROM cloud_projects LIMIT 1').all()
    .then(() => db.prepare('SELECT 1 FROM cloud_notices LIMIT 1').all())
    .then(() => true, () => false);
}

/** The operator asks to keep a room (or lets it go again): it is never deleted while held. */
export async function holdCloudProject(db: AppD1Database, roomId: string, hold: boolean, now: Date): Promise<boolean> {
  const result = await db.prepare('UPDATE cloud_projects SET operator_hold = ?, updated_at = ? WHERE room_id = ?').bind(hold ? 1 : 0, now.toISOString(), roomId).run();
  return ((result as { meta?: { changes?: number } }).meta?.changes ?? 1) > 0;
}
