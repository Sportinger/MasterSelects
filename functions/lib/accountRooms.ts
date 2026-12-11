import { isSealedRecord, type SealedRecord } from '../../src/collab/accountKeyFormat';
import type { AccountProject, AccountProjectCloud } from '../../src/collab/accountProjects';
import type { CollabRole } from '../../src/collab/protocol';
import { accountIdentity } from './collabIdentity';
import { chargedBytes, cloudStorageStanding, type CloudProjectRow } from './cloudStorage';
import { getCreditBalance } from './credits';
import type { AppD1Database, Env } from './env';

/** Rooms listed at most; the overview shows the most recent first. */
export const ACCOUNT_ROOMS_LIMIT = 100;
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

/**
 * The shared projects of an account: rooms it came into (`account_rooms`) and rooms it pays cloud storage for. Each room
 * is asked whether the account still belongs to it; a room that says no drops out of the index. A room that does not
 * answer stays listed without a role.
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
  const balance = paid.length ? await getCreditBalance(db, userId) : 0;
  const listed = await Promise.all([...rooms.values()].slice(0, ACCOUNT_ROOMS_LIMIT).map(async (row): Promise<AccountProject | null> => {
    const { memberId } = await accountIdentity(env, row.room_id, { id: userId }, null);
    const [said, cloudRow] = await Promise.all([askMember(ask, row.room_id, memberId), db.prepare('SELECT * FROM cloud_projects WHERE room_id = ?').bind(row.room_id).first<CloudRow>()]);
    const payer = cloudRow?.payer_user_id === userId && cloudRow.tier !== 'off';
    if (said && !said.role && !payer) {
      await db.prepare('DELETE FROM account_rooms WHERE user_id = ? AND room_id = ?').bind(userId, row.room_id).run().catch(() => undefined);
      return null;
    }
    return { roomId: row.room_id, role: said?.role ?? null, created: row.created === 1, members: said?.members ?? null, lastSeenAt: row.last_seen_at,
      cloud: cloudRow && cloudRow.tier !== 'off' ? await cloudOf(db, cloudRow, payer, balance) : null, sealed: sealedOf(row.sealed) };
  }));
  return listed.filter((project): project is AccountProject => project !== null);
}

function sealedOf(text: string | null | undefined): SealedRecord | null {
  if (!text) return null;
  try { const record = JSON.parse(text) as unknown; return isSealedRecord(record) ? record : null; } catch { return null; }
}

async function cloudOf(db: AppD1Database, row: CloudRow, payer: boolean, balance: number): Promise<AccountProjectCloud> {
  const uploading = await db.prepare("SELECT COUNT(*) AS open FROM cloud_media_objects WHERE room_id = ? AND kind = 'original' AND upload_id IS NOT NULL")
    .bind(row.room_id).first<{ open: number }>().catch(() => null);
  return {
    tier: row.tier === 'originals' ? 'originals' : 'edit',
    payer: payer ? 'you' : 'someone',
    bytes: chargedBytes(row),
    // Only the payer's credits say whether money runs short; for others only an unpaid month counts.
    standing: cloudStorageStanding(row, payer ? balance : Number.MAX_SAFE_INTEGER, new Date()).state,
    uploading: uploading?.open ?? 0,
    locked: !!row.locked_at,
  };
}
