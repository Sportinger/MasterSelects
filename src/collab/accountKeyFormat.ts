/**
 * The account key and what it seals (docs/Features/Project-Overview.md, Account key). Shared between the server routes,
 * which only store these records, and the browser, which alone can open them.
 */

/** One way to open the account key. More kinds (`passkey` through WebAuthn PRF, `device` for linking a device) can be added later. */
export type AccountKeyLockKind = 'passphrase' | 'passkey' | 'device';
export const ACCOUNT_KEY_LOCK_KINDS: readonly AccountKeyLockKind[] = ['passphrase', 'passkey', 'device'];

/** How the key of a lock is made. Kept with the lock, so the parameters can grow without changing older locks. */
export type AccountKeyDerivation =
  | { name: 'PBKDF2'; hash: 'SHA-256'; iterations: number; salt: string }
  | { name: string; [parameter: string]: unknown };

/** The account key, wrapped (AES-GCM) under the key of one lock. The server keeps it and can open none of it. */
export interface AccountKeyLock {
  lockId: string;
  kind: AccountKeyLockKind;
  /** Which account key this lock opens. */
  kid: string;
  derivation: AccountKeyDerivation;
  iv: string;
  wrapped: string;
  createdAt: string;
}

/** What the server answers about the account key: its id and its locks; nothing while none was set. */
export interface AccountKeyRecord { kid: string | null; locks: AccountKeyLock[] }

/** A record sealed under the account key (AES-GCM), bound to its room. */
export interface SealedRecord { v: 1; kid: string; iv: string; data: string }

/** What the overview keeps about a shared project in the account, sealed. */
export interface SealedRoomEntry {
  name: string;
  /** The key of the room: with it another device of this account can open the project. */
  key?: string;
  sharedByMe: boolean;
  /** Where the copy that wrote this entry lives. */
  place?: 'folder' | 'browser';
  updatedAt: number;
}

export const isKid = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
/** Bounds for what the server accepts. */
export const SEALED_RECORD_MAX_CHARS = 8 * 1024;
export const ACCOUNT_KEY_LOCK_MAX_CHARS = 4 * 1024;
export const ACCOUNT_KEY_MAX_LOCKS = 8;

export function isSealedRecord(value: unknown): value is SealedRecord {
  const record = value as Partial<SealedRecord> | null;
  return !!record && record.v === 1 && isKid(record.kid) && typeof record.iv === 'string' && typeof record.data === 'string';
}

export function isAccountKeyLock(value: unknown): value is AccountKeyLock {
  const lock = value as Partial<AccountKeyLock> | null;
  return !!lock && typeof lock.lockId === 'string' && /^[a-f0-9]{16,64}$/.test(lock.lockId)
    && ACCOUNT_KEY_LOCK_KINDS.includes(lock.kind as AccountKeyLockKind) && isKid(lock.kid)
    && !!lock.derivation && typeof lock.derivation === 'object' && typeof (lock.derivation as { name?: unknown }).name === 'string'
    && typeof lock.iv === 'string' && typeof lock.wrapped === 'string' && typeof lock.createdAt === 'string';
}
