// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  createAccountKey, importAccountKey, lockWithPassphrase, openForRoom, openPassphraseLock, PASSPHRASE_ROUNDS, sealForRoom, unwrapForDevice, wrapForDevice,
} from '../../src/services/account/accountKeyCrypto';

const ROUNDS = 1000;

describe('account key: passphrase lock and sealed entries', () => {
  it('wraps the account key under a passphrase and opens it only with that passphrase', async () => {
    const { kid, raw } = await createAccountKey();
    const lock = await lockWithPassphrase(kid, raw, 'opera night in winter', ROUNDS);
    expect(lock).toMatchObject({ kind: 'passphrase', kid, derivation: { name: 'PBKDF2', hash: 'SHA-256', iterations: ROUNDS } });
    expect(JSON.stringify(lock)).not.toContain('opera');
    const opened = await openPassphraseLock(lock, 'opera night in winter');
    expect(opened).toEqual(raw);
    expect(await openPassphraseLock(lock, 'opera night in summer')).toBeNull();
    // What the opened key seals, the original key opens: it is the same key.
    const sealed = await sealForRoom(await importAccountKey(opened!), kid, 'room-1', { name: 'Frida' });
    expect(await openForRoom(await importAccountKey(raw), 'room-1', sealed)).toEqual({ name: 'Frida' });
  });

  it('binds a lock to its key id: a lock moved to another key does not open', async () => {
    const { kid, raw } = await createAccountKey();
    const lock = await lockWithPassphrase(kid, raw, 'opera night in winter', ROUNDS);
    expect(await openPassphraseLock({ ...lock, kid: 'f'.repeat(32) }, 'opera night in winter')).toBeNull();
  });

  it('binds a sealed entry to its room and hides its content', async () => {
    const { kid, raw } = await createAccountKey(), key = await importAccountKey(raw);
    const sealed = await sealForRoom(key, kid, 'room-1', { name: 'Hamlet', key: 'room-secret' });
    expect(sealed).toMatchObject({ v: 1, kid });
    expect(JSON.stringify(sealed)).not.toMatch(/Hamlet|room-secret/);
    expect(await openForRoom(key, 'room-2', sealed)).toBeNull();
    const other = await importAccountKey((await createAccountKey()).raw);
    expect(await openForRoom(other, 'room-1', sealed)).toBeNull();
  });

  it('keeps the key on a device wrapped under a device key that cannot be read out, and finds a changed wrap', async () => {
    const { kid, raw } = await createAccountKey();
    const kept = await wrapForDevice(kid, raw);
    expect(kept.deviceKey.extractable).toBe(false);
    expect(kept.wrapped).not.toEqual(raw);
    expect(await unwrapForDevice(kept)).toEqual(raw);
    expect(await unwrapForDevice({ ...kept, kid: 'e'.repeat(32) })).toBeNull();
    expect((await importAccountKey(raw)).extractable).toBe(false);
  });

  it('uses the recommended count of rounds by default', () => {
    expect(PASSPHRASE_ROUNDS).toBeGreaterThanOrEqual(600_000);
  });
});
