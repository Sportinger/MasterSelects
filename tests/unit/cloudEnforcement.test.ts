// @vitest-environment node
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readEnforcement, runCloudEnforcement, telegramChannel, type EnforcementContext } from '../../functions/lib/cloudEnforcement';
import { GB, chargeCloudProjectNow, enableCloudProject, readCloudProject, runCloudStorageBilling } from '../../functions/lib/cloudStorage';
import type { AppD1Database } from '../../functions/lib/env';
import { addUsers, d1, grantCredits } from './support/cloudStorageDb';

const at = (iso: string) => new Date(iso);
type Row = { locked_at: string | null; deleted_at: string | null; operator_notified_at: string | null; tier: string; left_content_at: string | null };

describe('enforcing the cloud storage deadlines', () => {
  let db: AppD1Database, sqlite: DatabaseSync, asked: string[], sent: string[], confirm: boolean, content: boolean, synced: boolean;
  const context = (parts: string, more: Partial<EnforcementContext> = {}): EnforcementContext => ({
    db, parts: readEnforcement(parts), target: 'production',
    room: async (roomId, question) => { asked.push(`${question} ${roomId}`); return true; },
    hasContent: async () => ({ content, synced }),
    operator: { send: async text => { sent.push(text); return confirm; } }, mail: null, ...more,
  });
  const row = async () => await readCloudProject(db, 'room-1') as unknown as Row;
  /** Unpaid since 1 January: read-only from 31 January, deletion due on 1 April. */
  const unpaid = async () => {
    grantCredits(sqlite, 'ann', 120); await enableCloudProject(db, 'room-1', 'ann', 'edit', 2 * GB, at('2026-12-01T10:00:00Z'));
    await runCloudStorageBilling({ COLLAB_FEATURES: 'cloud', DB: db }, at('2027-01-01T03:00:00Z'));
  };
  beforeEach(() => {
    ({ db, sqlite } = d1()); addUsers(sqlite, 'ann'); asked = []; sent = []; confirm = true; content = true; synced = false;
    vi.spyOn(console, 'log').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.spyOn(console, 'error').mockImplementation(() => {});
    return () => vi.restoreAllMocks();
  });

  it('does nothing at all while every part is off', async () => {
    await unpaid();
    const run = await runCloudEnforcement(context(''), at('2027-05-01T03:00:00Z'));
    expect(run).toMatchObject({ locked: [], notified: [], deleted: [] }); expect(asked).toEqual([]); expect(sent).toEqual([]);
  });

  it('makes the room read-only after the grace period and lifts it as soon as it is paid', async () => {
    await unpaid();
    await runCloudEnforcement(context('lock'), at('2027-01-30T03:00:00Z')); expect(asked).toEqual([]);
    expect((await runCloudEnforcement(context('lock'), at('2027-01-31T03:00:00Z'))).locked).toEqual(['room-1']);
    expect(asked).toEqual(['cloud-lock room-1']); expect((await row()).locked_at).toBe('2027-01-31T03:00:00.000Z');
    grantCredits(sqlite, 'ann', 500);
    expect(await chargeCloudProjectNow(db, 'room-1', at('2027-02-02T10:00:00Z'))).toMatchObject({ status: 'charged', month: '2027-02', credits: 120 });
    expect((await runCloudEnforcement(context('lock'), at('2027-02-03T03:00:00Z'))).unlocked).toEqual(['room-1']);
    expect((await row()).locked_at).toBeNull();
  });

  it('deletes only after a confirmed message to the operator, 24 hours later, and tells him afterwards', async () => {
    await unpaid();
    confirm = false;
    let run = await runCloudEnforcement(context('notify,delete'), at('2027-04-02T03:00:00Z'));
    expect(run.deleted).toEqual([]); expect(run.kept).toEqual([{ roomId: 'room-1', step: 'notify', reason: 'the message was not confirmed' }]);
    expect(asked).toEqual([]); expect((await row()).operator_notified_at).toBeNull();
    // Without the secrets nothing is sent and nothing deleted either.
    run = await runCloudEnforcement(context('notify,delete', { operator: telegramChannel({}) }), at('2027-04-02T04:00:00Z'));
    expect(run.kept[0]?.reason).toMatch(/OPERATOR_TELEGRAM_TOKEN/); expect(asked).toEqual([]);
    confirm = true;
    run = await runCloudEnforcement(context('notify,delete'), at('2027-04-02T05:00:00Z'));
    expect(run.notified).toEqual(['room-1']); expect(run.deleted).toEqual([]); expect(sent.at(-1)).toMatch(/room room-1 .* deletion on 1 April 2027/);
    run = await runCloudEnforcement(context('notify,delete'), at('2027-04-03T06:00:00Z'));
    expect(run.deleted).toEqual(['room-1']); expect(asked).toEqual(['cloud-delete room-1']); expect(sent.at(-1)).toMatch(/was deleted/);
    expect(await row()).toMatchObject({ tier: 'off', deleted_at: '2027-04-03T06:00:00.000Z' });
  });

  it('keeps a room the operator holds', async () => {
    await unpaid();
    await runCloudEnforcement(context('notify,delete'), at('2027-04-02T05:00:00Z'));
    sqlite.prepare("UPDATE cloud_projects SET operator_hold = 1 WHERE room_id = 'room-1'").run();
    expect((await runCloudEnforcement(context('notify,delete'), at('2027-04-05T05:00:00Z'))).deleted).toEqual([]);
    expect(asked).toEqual([]);
  });

  it('removes a project left in a switched-off room only after a confirmed message, and forgets it when the room dropped it', async () => {
    grantCredits(sqlite, 'ann', 100); await enableCloudProject(db, 'room-1', 'ann', 'edit', 1 * GB, at('2026-12-01T10:00:00Z'));
    sqlite.prepare("UPDATE cloud_projects SET tier = 'off', left_content_at = '2026-12-05T10:00:00.000Z' WHERE room_id = 'room-1'").run();
    await runCloudEnforcement(context('notify,delete'), at('2027-01-03T03:00:00Z')); expect(sent).toEqual([]);
    await runCloudEnforcement(context('notify,delete'), at('2027-01-05T03:00:00Z')); expect(sent.at(-1)).toMatch(/switched off/); expect(asked).toEqual([]);
    expect((await runCloudEnforcement(context('notify,delete'), at('2027-01-06T04:00:00Z'))).deleted).toEqual(['room-1']);
    expect(asked).toEqual(['cloud-delete room-1']); expect((await row()).left_content_at).toBeNull();
    sqlite.prepare("UPDATE cloud_projects SET left_content_at = '2026-12-05T10:00:00.000Z', operator_notified_at = NULL WHERE room_id = 'room-1'").run();
    content = false; sent.length = 0;
    await runCloudEnforcement(context('notify,delete'), at('2027-02-05T03:00:00Z'));
    expect(sent).toEqual([]); expect((await row()).left_content_at).toBeNull();
    // A device has everything: removed sooner, but still only after a confirmed message.
    sqlite.prepare("UPDATE cloud_projects SET left_content_at = '2027-02-10T10:00:00.000Z', operator_notified_at = NULL WHERE room_id = 'room-1'").run();
    content = true; synced = true; asked.length = 0;
    await runCloudEnforcement(context('notify,delete'), at('2027-02-11T03:00:00Z')); expect(sent.at(-1)).toMatch(/switched off/); expect(asked).toEqual([]);
    expect((await runCloudEnforcement(context('notify,delete'), at('2027-02-12T04:00:00Z'))).deleted).toEqual(['room-1']);
  });

  it('mails the paying person once per notice, only while mail is on', async () => {
    await unpaid();
    const mails: { to: string; subject: string; text: string }[] = [];
    const mail = { send: async (message: { to: string; subject: string; text: string }) => { mails.push(message); return true; } };
    await runCloudEnforcement(context('', { mail }), at('2027-01-02T03:00:00Z')); expect(mails).toEqual([]);
    await runCloudEnforcement(context('mail', { mail }), at('2027-01-02T03:00:00Z'));
    await runCloudEnforcement(context('mail', { mail }), at('2027-01-03T03:00:00Z'));
    expect(mails).toHaveLength(1); expect(mails[0]).toMatchObject({ to: 'ann@test.invalid', subject: expect.stringMatching(/could not charge/) });
    // Without `lock` the mail does not threaten read-only.
    expect(mails[0]!.text).not.toMatch(/read-only/); expect(mails[0]!.text).toMatch(/unpaid are not charged afterwards/);
  });

  it('counts a Telegram message as sent only with ok and a message id', async () => {
    const answers = [{ status: 200, body: { ok: true, result: { message_id: 7 } } }, { status: 200, body: { ok: false } }, { status: 500, body: {} }];
    const fetcher = vi.fn(async () => { const next = answers.shift()!; return new Response(JSON.stringify(next.body), { status: next.status }); });
    const channel = telegramChannel({ OPERATOR_TELEGRAM_TOKEN: 'secret-token', OPERATOR_TELEGRAM_CHAT_ID: '1' }, fetcher as never)!;
    expect([await channel.send('a'), await channel.send('b'), await channel.send('c')]).toEqual([true, false, false]);
    expect(JSON.stringify((console.error as unknown as { mock: { calls: unknown[] } }).mock.calls)).not.toContain('secret-token');
  });
});
