/**
 * Making, wrapping and using the account key, with WebCrypto only (docs/Features/Project-Overview.md, Account key).
 *
 * The passphrase lock derives its key with PBKDF2-SHA-256. Argon2id would resist guessing on graphics cards better, but
 * needs a WebAssembly module from outside the browser; PBKDF2 is built into every browser and Worker. The count of
 * rounds is stored with each lock, so it can rise (or another derivation be added) without touching older locks.
 */
import type { AccountKeyDerivation, AccountKeyLock, SealedRecord } from '../../collab/accountKeyFormat';
import { msg } from '../../i18n/mark';

/** A lock made by a newer editor (another derivation): it is skipped, not counted as a wrong passphrase. */
export class UnknownLockError extends Error {}

/** OWASP's 2023 recommendation for PBKDF2-HMAC-SHA-256. */
export const PASSPHRASE_ROUNDS = 600_000;
export const PASSPHRASE_MIN_CHARS = 10;

const encoder = new TextEncoder(), decoder = new TextDecoder();
const toBase64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const fromBase64 = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
const randomBytes = (count: number): Uint8Array<ArrayBuffer> => crypto.getRandomValues(new Uint8Array(count));
const hex = (bytes: Uint8Array): string => [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
const lockData = (kid: string, lockId: string) => encoder.encode(`masterselects-account-key:${kid}:${lockId}`);
const roomData = (roomId: string) => encoder.encode(`masterselects-account-room:${roomId}`);

/** A new account key, as bytes for its locks; it is used as a key that cannot be read out (`importAccountKey`). */
export async function createAccountKey(): Promise<{ kid: string; raw: Uint8Array<ArrayBuffer> }> {
  return { kid: hex(randomBytes(16)), raw: randomBytes(32) };
}

/** The key a device keeps: it can seal and open, and cannot be read out of the browser. */
export function importAccountKey(raw: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function passphraseKey(passphrase: string, derivation: AccountKeyDerivation): Promise<CryptoKey> {
  if (derivation.name !== 'PBKDF2' || derivation.hash !== 'SHA-256' || typeof derivation.iterations !== 'number' || typeof derivation.salt !== 'string')
    throw new UnknownLockError(msg('This lock is made in a way this editor does not know.'));
  const material = await crypto.subtle.importKey('raw', encoder.encode(passphrase.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', iterations: derivation.iterations, salt: fromBase64(derivation.salt) },
    material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** The passphrase lock of an account key. `rounds` only lower in tests. */
export async function lockWithPassphrase(kid: string, raw: Uint8Array<ArrayBuffer>, passphrase: string, rounds = PASSPHRASE_ROUNDS): Promise<AccountKeyLock> {
  const lockId = hex(randomBytes(16)), iv = randomBytes(12);
  const derivation = { name: 'PBKDF2', hash: 'SHA-256', iterations: rounds, salt: toBase64(randomBytes(16)) } as const;
  const wrapped = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: lockData(kid, lockId) }, await passphraseKey(passphrase, derivation), raw));
  return { lockId, kind: 'passphrase', kid, derivation, iv: toBase64(iv), wrapped: toBase64(wrapped), createdAt: new Date().toISOString() };
}

/** Opens a passphrase lock to the account key's bytes; null when the passphrase is wrong (the server never learns whether it was). */
export async function openPassphraseLock(lock: AccountKeyLock, passphrase: string): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(lock.iv), additionalData: lockData(lock.kid, lock.lockId) },
      await passphraseKey(passphrase, lock.derivation), fromBase64(lock.wrapped)));
  } catch (error) {
    if (error instanceof UnknownLockError) throw error;
    return null;
  }
}

/**
 * How a device keeps the account key: wrapped under a key of this device that cannot be read out of the browser.
 * Opened into memory when used, so the same account key can be locked anew (a new passphrase) without changing it.
 */
export interface DeviceWrappedKey { kid: string; deviceKey: CryptoKey; iv: Uint8Array<ArrayBuffer>; wrapped: Uint8Array<ArrayBuffer> }
const deviceData = (kid: string) => encoder.encode(`masterselects-account-device:${kid}`);

export async function wrapForDevice(kid: string, raw: Uint8Array<ArrayBuffer>): Promise<DeviceWrappedKey> {
  const deviceKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']), iv = randomBytes(12);
  const wrapped = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: deviceData(kid) }, deviceKey, raw));
  return { kid, deviceKey, iv, wrapped };
}

/** The account key's bytes from what the device keeps; null when it was changed. */
export async function unwrapForDevice(kept: DeviceWrappedKey): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: kept.iv, additionalData: deviceData(kept.kid) }, kept.deviceKey, kept.wrapped));
  } catch { return null; }
}

/** Seals `value` for one room under the account key. */
export async function sealForRoom(key: CryptoKey, kid: string, roomId: string, value: unknown): Promise<SealedRecord> {
  const iv = randomBytes(12);
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: roomData(roomId) }, key, encoder.encode(JSON.stringify(value))));
  return { v: 1, kid, iv: toBase64(iv), data: toBase64(data) };
}

/** Opens what `sealForRoom` sealed; null when it is not for this key or room, or was changed. */
export async function openForRoom<T>(key: CryptoKey, roomId: string, record: SealedRecord): Promise<T | null> {
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(record.iv), additionalData: roomData(roomId) }, key, fromBase64(record.data));
    return JSON.parse(decoder.decode(plain)) as T;
  } catch { return null; }
}
