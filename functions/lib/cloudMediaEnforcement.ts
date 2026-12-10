import { deleteCloudMedia, type CloudMediaBucket } from './cloudMedia';
import { CLOUD_STORAGE_TERMS, GB, deletionDate, dayKey, type CloudProjectRow, type CloudStorageTerms } from './cloudStorage';
import type { Channel, EnforcementPart, EnforcementRun } from './cloudEnforcement';
import type { AppD1Database } from './env';

/**
 * Removing the media of a project from the cloud (decision Roman, 2026-12-09): the originals first, the rest at least
 * `MEDIA_REST_DAYS` later; never without a confirmed message to the operator, 24 h before, and never while the operator
 * holds the room. Behind the same parts of CLOUD_ENFORCE as the rooms: `notify` for the messages, `delete` to delete.
 *
 * - Originals go when the room is due for deletion (unpaid), when the managing people switched originals off, or when
 *   the project left the cloud.
 * - The rest (previews, pictures, analyses, file infos) goes once no original is left, `MEDIA_REST_DAYS` after the
 *   originals went, and only after the room itself was removed or left the cloud. An unpaid room waits for its media:
 *   it is deleted only `MEDIA_REST_DAYS` after its originals (`mediaHoldsRoomDeletion`).
 */
export const MEDIA_REST_DAYS = 30;
const HOUR = 60 * 60 * 1000,
  DAY = 24 * HOUR,
  NOTICE_HOURS = 24,
  /** The room's own deletion notice comes again this many days after the originals went, so it is told shortly before. */
  ROOM_NOTICE_AGAIN_DAYS = MEDIA_REST_DAYS - 1;

export interface MediaEnforcementContext {
  db: AppD1Database;
  parts: Set<EnforcementPart>;
  operator: Channel<string> | null;
  /** The media bucket of this database; null when the worker has no binding for it. */
  bucket: CloudMediaBucket | null;
  target: string;
  /** At most this many deletions in one run, rooms and media together. */
  limit: number;
}
type MediaRow = CloudProjectRow & {
  operator_hold: number;
  deleted_at: string | null;
  left_content_at: string | null;
  originals_off_at: string | null;
  originals_deleted_at: string | null;
};
type Step = 'originals' | 'rest';

async function bytesOf(db: AppD1Database, roomId: string, originals: boolean): Promise<number> {
  const row = await db
    .prepare(`SELECT COALESCE(SUM(bytes), 0) AS bytes FROM cloud_media_objects WHERE room_id = ? AND kind ${originals ? '=' : '!='} 'original'`)
    .bind(roomId)
    .first<{ bytes: number }>();
  const open = originals
    ? await db.prepare('SELECT COALESCE(SUM(bytes), 0) AS bytes FROM cloud_media_parts WHERE room_id = ?').bind(roomId).first<{ bytes: number }>()
    : null;
  return (row?.bytes ?? 0) + (open?.bytes ?? 0);
}
async function hasOriginals(db: AppD1Database, roomId: string): Promise<boolean> {
  return !!(await db.prepare("SELECT 1 AS found FROM cloud_media_objects WHERE room_id = ? AND kind = 'original' LIMIT 1").bind(roomId).first());
}

/** Why an unpaid room may not be deleted yet because of its media, or null. Asked by the room deletion step. */
export async function mediaHoldsRoomDeletion(db: AppD1Database, row: Pick<MediaRow, 'room_id' | 'originals_deleted_at'>, now: Date): Promise<string | null> {
  if (await hasOriginals(db, row.room_id).catch(() => false)) return 'its originals in the cloud go first';
  if (row.originals_deleted_at && now.getTime() - Date.parse(row.originals_deleted_at) < MEDIA_REST_DAYS * DAY) {
    return `the rest goes ${MEDIA_REST_DAYS} days after the originals`;
  }
  return null;
}

const sizeText = (bytes: number): string => (bytes >= GB ? `${(bytes / GB).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`);
const hold = (room: string): string => `To keep it: POST /api/admin/cloud-storage {"action":"hold","roomId":"${room}"}.`;
/** What the operator hears: room id, size and the step, never names or content. */
export function operatorMediaText(kind: `${Step}${'' | '-deleted'}`, facts: { target: string; room: string; size: string }): string {
  const where = facts.target === 'production' ? '' : ` (${facts.target})`;
  switch (kind) {
    case 'originals':
      return `Cloud storage${where}: the original media of room ${facts.room} (${facts.size}) are removed in 24 hours or later. ${hold(facts.room)}`;
    case 'originals-deleted':
      return `Cloud storage${where}: the original media of room ${facts.room} (${facts.size}) were removed.`;
    case 'rest':
      return `Cloud storage${where}: the remaining media of room ${facts.room} (${facts.size}: previews, pictures, analyses) are removed in 24 hours or later. ${hold(facts.room)}`;
    default:
      return `Cloud storage${where}: the remaining media of room ${facts.room} (${facts.size}) were removed.`;
  }
}

/** Which step of the media is due in this room now, with the day it became due (one notice per room, step and day). */
function dueStep(row: MediaRow, originals: boolean, rest: boolean, now: Date, terms: CloudStorageTerms): { step: Step; since: string } | null {
  if (originals) {
    if (row.unpaid_since && now >= deletionDate(row.unpaid_since, terms)) return { step: 'originals', since: deletionDate(row.unpaid_since, terms).toISOString() };
    if (row.tier !== 'originals' && row.originals_off_at) return { step: 'originals', since: row.originals_off_at };
    if (row.tier === 'off') return { step: 'originals', since: row.left_content_at ?? row.deleted_at ?? row.updated_at };
    return null;
  }
  const restWaits = row.originals_deleted_at && now.getTime() - Date.parse(row.originals_deleted_at) < MEDIA_REST_DAYS * DAY;
  const roomGone = row.deleted_at !== null || (row.tier === 'off' && row.left_content_at === null);
  return rest && !restWaits && roomGone ? { step: 'rest', since: row.deleted_at ?? row.originals_deleted_at ?? row.updated_at } : null;
}

/**
 * The media part of the daily enforcement (functions/lib/cloudEnforcement.ts calls it before the operator report).
 * Records into `run`: messages in `notified`, deletions in `deleted` as `<room>:originals` / `<room>:media`, and every
 * step it keeps, with the reason.
 */
export async function runMediaEnforcement(
  context: MediaEnforcementContext,
  run: EnforcementRun,
  now: Date,
  keep: (roomId: string, step: EnforcementPart, reason: string) => void,
  terms: CloudStorageTerms = CLOUD_STORAGE_TERMS,
): Promise<number> {
  const { db, parts } = context, stamp = now.toISOString();
  const rooms = await db
    .prepare('SELECT * FROM cloud_projects WHERE room_id IN (SELECT DISTINCT room_id FROM cloud_media_objects) ORDER BY room_id')
    .all<MediaRow>()
    .catch(error => {
      console.error(`Cloud storage (${context.target}): media could not be read (migration 0033?)`, error);
      return { results: [] as MediaRow[] };
    });
  let done = 0;
  for (const row of rooms.results ?? []) {
    // An unpaid room is told again shortly before the rest of it goes, not only before its originals went.
    const again = row.originals_deleted_at && Date.parse(row.originals_deleted_at) + ROOM_NOTICE_AGAIN_DAYS * DAY <= now.getTime();
    if (row.unpaid_since && again && row.operator_notified_at && row.operator_notified_at < row.originals_deleted_at!) {
      await db.prepare('UPDATE cloud_projects SET operator_notified_at = NULL WHERE room_id = ?').bind(row.room_id).run();
    }
    const originals = await hasOriginals(db, row.room_id);
    const rest = !originals && (await bytesOf(db, row.room_id, false)) > 0;
    const due = dueStep(row, originals, rest, now, terms);
    if (!due) continue;
    const kind = `operator-${due.step}`, dueOn = dayKey(new Date(due.since));
    const size = sizeText(await bytesOf(db, row.room_id, due.step === 'originals'));
    const facts = { target: context.target, room: row.room_id, size };
    const told = await db
      .prepare('SELECT sent_at FROM cloud_notices WHERE room_id = ? AND kind = ? AND due_on = ?')
      .bind(row.room_id, kind, dueOn)
      .first<{ sent_at: string }>();
    if (!told) {
      if (!parts.has('notify')) continue;
      if (!context.operator) {
        keep(row.room_id, 'notify', 'OPERATOR_TELEGRAM_TOKEN or OPERATOR_TELEGRAM_CHAT_ID is not set');
        continue;
      }
      if (await context.operator.send(operatorMediaText(due.step, facts))) {
        await db
          .prepare('INSERT OR IGNORE INTO cloud_notices (room_id, kind, due_on, sent_at) VALUES (?, ?, ?, ?)')
          .bind(row.room_id, kind, dueOn, stamp)
          .run();
        run.notified.push(`${row.room_id}:${due.step}`);
      } else keep(row.room_id, 'notify', 'the message about its media was not confirmed');
      continue;
    }
    if (!parts.has('delete')) continue;
    if (row.operator_hold) {
      keep(row.room_id, 'delete', 'held by the operator');
      continue;
    }
    if (now.getTime() - Date.parse(told.sent_at) < NOTICE_HOURS * HOUR) continue;
    if (done >= context.limit) {
      keep(row.room_id, 'delete', 'the limit of one run is reached');
      continue;
    }
    if (!context.bucket) {
      keep(row.room_id, 'delete', 'the worker has no binding to the media bucket');
      continue;
    }
    const kinds = due.step === 'originals' ? (['original'] as const) : (['preview', 'artifact', 'info', 'original'] as const);
    await deleteCloudMedia(db, context.bucket, row.room_id, kinds);
    if (due.step === 'originals') {
      await db
        .prepare(
          `UPDATE cloud_projects SET originals_deleted_at = ?, originals_off_at = NULL,
           tier = CASE tier WHEN 'originals' THEN 'edit' ELSE tier END, updated_at = ? WHERE room_id = ?`,
        )
        .bind(stamp, stamp, row.room_id)
        .run();
    }
    run.deleted.push(`${row.room_id}:${due.step === 'originals' ? 'originals' : 'media'}`);
    done++;
    if (!(await context.operator?.send(operatorMediaText(`${due.step}-deleted`, facts)))) {
      console.error(`Cloud storage (${context.target}): the operator was not told that media of ${row.room_id} were removed`);
    }
  }
  return done;
}
