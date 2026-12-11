import {
  ACCOUNT_KEY_LOCK_MAX_CHARS, ACCOUNT_KEY_MAX_LOCKS, isAccountKeyLock, isKid, isSealedRecord, SEALED_RECORD_MAX_CHARS,
  type AccountKeyLock, type AccountKeyRecord, type SealedRecord,
} from '../../src/collab/accountKeyFormat';
import type { AppD1Database } from './env';

/**
 * The account key's locks and the sealed entries of an account (docs/Features/Project-Overview.md, Account key). The
 * server checks shapes and sizes and keeps what it gets; it cannot open any of it and never learns whether a passphrase
 * was right.
 */
export async function readAccountKey(db: AppD1Database, userId: string): Promise<AccountKeyRecord> {
  const rows = (await db.prepare('SELECT body FROM account_key_locks WHERE user_id = ? ORDER BY created_at').bind(userId).all<{ body: string }>()).results ?? [];
  const locks = rows.map(row => { try { return JSON.parse(row.body) as unknown; } catch { return null; } }).filter(isAccountKeyLock);
  return { kid: locks[0]?.kid ?? null, locks };
}

export type KeyChange =
  | { ok: true; record: AccountKeyRecord }
  | { ok: false; status: number; error: string };

/**
 * Replaces locks of the account key. For the same key only the kinds of lock sent are replaced (a new passphrase lock
 * leaves a passkey or device lock alone); sealed entries stay. A new key (`kid` changes) replaces every lock and every
 * sealed entry: the old ones are of no use without the old key. `previousKid` must name the key the browser started
 * from, so two devices do not replace each other's key unseen.
 */
export async function replaceAccountKey(db: AppD1Database, userId: string, body: { kid?: unknown; previousKid?: unknown; locks?: unknown; entries?: unknown }, now = new Date()): Promise<KeyChange> {
  const { kid, locks, entries } = body;
  if (!isKid(kid)) return { ok: false, status: 400, error: 'invalid_kid' };
  if (!Array.isArray(locks) || locks.length === 0 || locks.length > ACCOUNT_KEY_MAX_LOCKS) return { ok: false, status: 400, error: 'invalid_locks' };
  if (!locks.every(lock => isAccountKeyLock(lock) && lock.kid === kid && JSON.stringify(lock).length <= ACCOUNT_KEY_LOCK_MAX_CHARS)) return { ok: false, status: 400, error: 'invalid_locks' };
  const sealed = Array.isArray(entries) ? entries : [];
  if (!sealed.every(entry => typeof entry?.roomId === 'string' && isSealedRecord(entry.sealed) && entry.sealed.kid === kid && JSON.stringify(entry.sealed).length <= SEALED_RECORD_MAX_CHARS)) {
    return { ok: false, status: 400, error: 'invalid_entries' };
  }
  const current = await readAccountKey(db, userId);
  if (current.kid !== null && current.kid !== kid && body.previousKid !== current.kid) return { ok: false, status: 409, error: 'key_changed' };
  const sameKey = current.kid === kid, kinds = [...new Set((locks as AccountKeyLock[]).map(lock => lock.kind))];
  if (sameKey && current.locks.filter(lock => !kinds.includes(lock.kind)).length + locks.length > ACCOUNT_KEY_MAX_LOCKS) return { ok: false, status: 400, error: 'invalid_locks' };
  const at = now.toISOString();
  const statements = [
    sameKey
      ? db.prepare(`DELETE FROM account_key_locks WHERE user_id = ? AND kind IN (${kinds.map(() => '?').join(', ')})`).bind(userId, ...kinds)
      : db.prepare('DELETE FROM account_key_locks WHERE user_id = ?').bind(userId),
    ...(locks as AccountKeyLock[]).map(lock => db.prepare('INSERT INTO account_key_locks (user_id, lock_id, kind, kid, body, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(userId, lock.lockId, lock.kind, kid, JSON.stringify(lock), lock.createdAt || at)),
    ...(current.kid !== kid ? [db.prepare('UPDATE account_rooms SET sealed = NULL, sealed_kid = NULL, sealed_at = NULL WHERE user_id = ?').bind(userId)] : []),
    // Only rooms the account is already listed in; new ones come through the door or PUT /api/collab/projects/<room>.
    ...(sealed as { roomId: string; sealed: SealedRecord }[]).map(entry => db.prepare('UPDATE account_rooms SET sealed = ?, sealed_kid = ?, sealed_at = ? WHERE user_id = ? AND room_id = ?')
      .bind(JSON.stringify(entry.sealed), kid, at, userId, entry.roomId)),
  ];
  await db.batch(statements);
  return { ok: true, record: await readAccountKey(db, userId) };
}
