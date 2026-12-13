import { isSealedRecord, type SealedRecord } from '../../src/collab/accountKeyFormat';
import type { AccountProject, AccountProjectCloud } from '../../src/collab/accountProjects';
import type { CollabRole } from '../../src/collab/protocol';
import { accountIdentity } from './collabIdentity';
import { chargedBytes, cloudStorageStanding, type CloudProjectRow } from './cloudStorage';
import { getCreditBalance } from './credits';
import type { AppD1Database, Env } from './env';

/** Rooms listed at most; the overview shows the most recent first. */
export const ACCOUNT_ROOMS_LIMIT = 100;
/**
 * Rooms asked for the account's role in one request, newest first. Each question is a Durable Object subrequest; the
 * rest are listed without a role (and not dropped), so a long list never runs into the subrequest limit.
 */
export const ACCOUNT_ROOMS_ASKED = 20;
/** Bound values per D1 statement stay below its limit of 100. */
const IN_CHUNK = 90;
const ROLES: readonly CollabRole[] = ['view', 'comment', 'edit', 'manage'];

/**
 * The door of a room notes that an account came in (docs/Features/Project-Overview.md). A refused connection is noted
 * too: the list asks the room before it shows anything. Fails quietly, so the door never depends on it.
 */
export async function noteAccountRoom(db: AppD1Database, userId: string, roomId: string, created: boolean, now = new Date()): Promise<void> {
  const at = now.toISOString();
  await db.prepare(`INSERT INTO account_rooms (user_id, room_id, created, first_seen_at, last_seen_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (user_id, room_id) DO UPDATE SET last_seen_at = excluded.last_seen_at, created = MAX(created, excluded.created)`)
    .bind(userId, roomId, created ? 1 : 0, at, at).run()
    .catch(error => console.error('Account rooms: not noted (migration 0035?)', error));
}

type RoomAsker = (roomId: string, question: string, member: string) => Promise<Response>;
interface IndexRow { room_id: string; created: number; last_seen_at: string | null; sealed?: string | null }
type CloudRow = CloudProjectRow & { locked_at?: string | null; deleted_at?: string | null };

/** What the room says about one account: its role and how many take part. Rooms from before `member` answer `role`. */
async function askMember(ask: RoomAsker, roomId: string, member: string): Promise<{ role: CollabRole | null; members: number | null } | null> {
  try {
    let answer = await ask(roomId, 'member', member);
    if (answer.status === 400) answer = await ask(roomId, 'role', member);
    if (!answer.ok) return null;
    const body = await answer.json() as { role?: unknown; members?: unknown };
    return { role: ROLES.includes(body.role as CollabRole) ? body.role as CollabRole : null, members: typeof body.members === 'number' ? body.members : null };
  } catch { return null; }
}

/** Rows of `sql` (with one `(?)` list of room ids) for every room, a few statements however long the list. */
async function inRooms<T>(db: AppD1Database, sql: string, roomIds: readonly string[], ...before: unknown[]): Promise<T[]> {
  const rows: T[] = [];
  for (let at = 0; at < roomIds.length; at += IN_CHUNK) {
    const chunk = roomIds.slice(at, at + IN_CHUNK);
    rows.push(...((await db.prepare(sql.replace('(?)', `(${chunk.map(() => '?').join(', ')})`)).bind(...before, ...chunk).all<T>()).results ?? []));
  }
  return rows;
}

/**
 * The shared projects of an account: rooms it came into (`account_rooms`) and rooms it pays cloud storage for. The
 * newest rooms are asked whether the account still belongs to them; a room that says no drops out of the index. A room
 * that does not answer, or was not asked in this request, stays listed without a role. Cloud storage and open uploads
 * come for all rooms in one query each.
 */
export async function listAccountRooms(env: Env, db: AppD1Database, userId: string, ask: RoomAsker): Promise<AccountProject[]> {
  // Without migration 0036 there are no sealed entries yet.
  const index = (await db.prepare('SELECT room_id, created, last_seen_at, sealed FROM account_rooms WHERE user_id = ? ORDER BY last_seen_at DESC LIMIT ?')
    .bind(userId, ACCOUNT_ROOMS_LIMIT).all<IndexRow>()
    .catch(() => db.prepare('SELECT room_id, created, last_seen_at FROM account_rooms WHERE user_id = ? ORDER BY last_seen_at DESC LIMIT ?').bind(userId, ACCOUNT_ROOMS_LIMIT).all<IndexRow>())
    .catch(() => ({ results: [] as IndexRow[] }))).results ?? [];
  const paid = (await db.prepare("SELECT * FROM cloud_projects WHERE payer_user_id = ? AND tier != 'off' LIMIT ?")
    .bind(userId, ACCOUNT_ROOMS_LIMIT).all<CloudRow>()).results ?? [];
  const rooms = new Map<string, IndexRow>(index.map(row => [row.room_id, row]));
  for (const row of paid) if (!rooms.has(row.room_id)) rooms.set(row.room_id, { room_id: row.room_id, created: 0, last_seen_at: null });
  const listed = [...rooms.values()].slice(0, ACCOUNT_ROOMS_LIMIT), roomIds = listed.map(row => row.room_id);
  if (!roomIds.length) return [];
  const [cloudRows, uploads, balance] = await Promise.all([
    inRooms<CloudRow>(db, 'SELECT * FROM cloud_projects WHERE room_id IN (?)', roomIds),
    inRooms<{ room_id: string; open: number }>(db, "SELECT room_id, COUNT(*) AS open FROM cloud_media_objects WHERE kind = 'original' AND upload_id IS NOT NULL AND room_id IN (?) GROUP BY room_id", roomIds)
      .catch(() => []),
    paid.length ? getCreditBalance(db, userId) : 0,
  ]);
  const cloudByRoom = new Map(cloudRows.map(row => [row.room_id, row])), openByRoom = new Map(uploads.map(row => [row.room_id, row.open]));
  // Newest first: the index is ordered by last visit, paid rooms without a visit come after.
  const answers = new Map(await Promise.all(listed.slice(0, ACCOUNT_ROOMS_ASKED).map(async row => {
    const { memberId } = await accountIdentity(env, row.room_id, { id: userId }, null);
    return [row.room_id, await askMember(ask, row.room_id, memberId)] as const;
  })));
  const left: string[] = [];
  const projects = listed.flatMap((row): AccountProject[] => {
    const said = answers.get(row.room_id) ?? null, cloudRow = cloudByRoom.get(row.room_id);
    const payer = cloudRow?.payer_user_id === userId && cloudRow.tier !== 'off';
    if (said && !said.role && !payer) { left.push(row.room_id); return []; }
    return [{ roomId: row.room_id, role: said?.role ?? null, created: row.created === 1, members: said?.members ?? null, lastSeenAt: row.last_seen_at,
      cloud: cloudRow && cloudRow.tier !== 'off' ? cloudOf(cloudRow, payer, balance, openByRoom.get(row.room_id) ?? 0) : null, sealed: sealedOf(row.sealed) }];
  });
  if (left.length) await inRooms(db, 'DELETE FROM account_rooms WHERE user_id = ? AND room_id IN (?) RETURNING room_id', left, userId).catch(() => undefined);
  return projects;
}

function sealedOf(text: string | null | undefined): SealedRecord | null {
  if (!text) return null;
  try { const record = JSON.parse(text) as unknown; return isSealedRecord(record) ? record : null; } catch { return null; }
}

function cloudOf(row: CloudRow, payer: boolean, balance: number, uploading: number): AccountProjectCloud {
  return {
    tier: row.tier === 'project' || row.tier === 'originals' ? row.tier : 'edit',
    payer: payer ? 'you' : 'someone',
    bytes: chargedBytes(row),
    // Only the payer's credits say whether money runs short; for others only an unpaid month counts.
    standing: cloudStorageStanding(row, payer ? balance : Number.MAX_SAFE_INTEGER, new Date()).state,
    uploading,
    locked: !!row.locked_at,
  };
}
