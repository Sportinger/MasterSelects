// @vitest-environment node
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readEnforcement, runCloudEnforcement, type EnforcementContext } from '../../functions/lib/cloudEnforcement';
import type { CloudMediaBucket } from '../../functions/lib/cloudMedia';
import { GB, enableCloudProject, readCloudProject, runCloudStorageBilling } from '../../functions/lib/cloudStorage';
import type { AppD1Database } from '../../functions/lib/env';
import { addUsers, d1, grantCredits } from './support/cloudStorageDb';

const at = (iso: string) => new Date(iso);
const MB = 1024 ** 2;
const ORIGINAL = 'o'.repeat(43), PREVIEW = 'p'.repeat(43);

describe('removing the media of a cloud project: originals first, the rest 30 days later', () => {
  let db: AppD1Database, sqlite: DatabaseSync, asked: string[], sent: string[], removed: string[], confirm: boolean;
  const bucket = { delete: async (keys: string | string[]) => { removed.push(...[keys].flat()); } } as unknown as CloudMediaBucket;
  const context = (parts: string, media: CloudMediaBucket | null = bucket): EnforcementContext => ({
    db, parts: readEnforcement(parts), target: 'production', media,
    room: async (roomId, question) => { asked.push(`${question} ${roomId}`); return true; },
    hasContent: async () => ({ content: false, synced: false }),
    operator: { send: async text => { sent.push(text); return confirm; } }, mail: null,
  });
  const store = (name: string, kind: string, bytes: number) => sqlite.prepare(
    "INSERT INTO cloud_media_objects (room_id, name, kind, bytes, uploaded_by, created_at, completed_at) VALUES ('room-1', ?, ?, ?, 'ann', ?, ?)",
  ).run(name, kind, bytes, '2026-12-02T00:00:00Z', '2026-12-02T00:00:00Z');
  const kinds = () => (sqlite.prepare("SELECT kind FROM cloud_media_objects WHERE room_id = 'room-1' ORDER BY kind").all() as Array<{ kind: string }>)
    .map(row => row.kind);
  const row = async () => await readCloudProject(db, 'room-1') as unknown as Record<string, unknown>;
  const enforce = (parts: string, iso: string, media?: CloudMediaBucket | null) => runCloudEnforcement(context(parts, media), at(iso));

  beforeEach(() => {
    ({ db, sqlite } = d1()); addUsers(sqlite, 'ann'); asked = []; sent = []; removed = []; confirm = true;
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    return () => vi.restoreAllMocks();
  });

  it('removes originals switched off only after a confirmed message, 24 hours later, and keeps the rest while the room lives', async () => {
    grantCredits(sqlite, 'ann', 1000);
    await enableCloudProject(db, 'room-1', 'ann', 'originals', 1 * GB, at('2026-12-01T10:00:00Z'));
    store(ORIGINAL, 'original', 500 * MB); store(PREVIEW, 'preview', 20 * MB);
    sqlite.prepare("UPDATE cloud_projects SET tier = 'edit', originals_off_at = '2026-12-10T12:00:00.000Z' WHERE room_id = 'room-1'").run();

    // Deleting alone does nothing without a message; an unconfirmed message is no message.
    expect((await enforce('delete', '2026-12-11T03:00:00Z')).deleted).toEqual([]);
    confirm = false;
    expect((await enforce('notify,delete', '2026-12-11T03:00:00Z')).kept).toContainEqual(
      { roomId: 'room-1', step: 'notify', reason: 'the message about its media was not confirmed' });
    confirm = true;
    expect((await enforce('notify,delete', '2026-12-11T04:00:00Z')).notified).toEqual(['room-1:originals']);
    expect(sent.at(-1)).toContain('the original media of room room-1 (500 MB) are removed in 24 hours or later');
    expect((await enforce('notify,delete', '2026-12-11T20:00:00Z')).deleted).toEqual([]);

    // Without the bucket binding it says why it keeps them.
    expect((await enforce('notify,delete', '2026-12-12T05:00:00Z', null)).kept).toContainEqual(
      { roomId: 'room-1', step: 'delete', reason: 'the worker has no binding to the media bucket' });
    expect((await enforce('notify,delete', '2026-12-12T05:00:00Z')).deleted).toEqual(['room-1:originals']);
    expect(removed).toEqual([`room-1/o/${ORIGINAL}`]);
    expect(sent.at(-1)).toContain('the original media of room room-1 (500 MB) were removed');
    expect(await row()).toMatchObject({ originals_deleted_at: '2026-12-12T05:00:00.000Z', originals_off_at: null, tier: 'edit' });
    expect(kinds()).toEqual(['preview']);

    // The room is still in the cloud: its previews stay.
    await enforce('notify,delete', '2027-02-01T05:00:00Z');
    expect(kinds()).toEqual(['preview']);
    expect(asked).toEqual([]);
  });

  it('deletes an unpaid room only after its originals, and the rest of its media 30 days after them', async () => {
    grantCredits(sqlite, 'ann', 120);
    await enableCloudProject(db, 'room-1', 'ann', 'originals', 2 * GB, at('2026-12-01T10:00:00Z'));
    await runCloudStorageBilling({ COLLAB_FEATURES: 'cloud', DB: db }, at('2027-01-01T03:00:00Z'));
    store(ORIGINAL, 'original', 3 * GB); store(PREVIEW, 'preview', 20 * MB); store('a'.repeat(43), 'artifact', 1 * MB);
    const parts = 'notify,delete';

    await enforce(parts, '2027-03-05T04:00:00Z');
    // Deletion is due on 1 April: the room waits for its originals, which are told first.
    const due = await enforce(parts, '2027-04-01T04:00:00Z');
    expect(due.notified).toEqual(['room-1:originals']);
    expect(due.kept).toContainEqual({ roomId: 'room-1', step: 'delete', reason: 'its originals in the cloud go first' });
    const originals = await enforce(parts, '2027-04-02T05:00:00Z');
    expect(originals.deleted).toEqual(['room-1:originals']);
    expect(originals.kept).toContainEqual({ roomId: 'room-1', step: 'delete', reason: 'the rest goes 30 days after the originals' });
    expect(kinds()).toEqual(['artifact', 'preview']);
    expect(asked).toEqual([]);

    // A day before the rest goes, the operator hears of the room again; then the room goes, then (told again) its media.
    expect((await enforce(parts, '2027-05-01T05:00:00Z')).notified).toEqual(['room-1']);
    expect((await enforce(parts, '2027-05-02T06:00:00Z')).deleted).toEqual(['room-1']);
    expect(asked).toEqual(['cloud-delete room-1']);
    expect((await enforce(parts, '2027-05-03T07:00:00Z')).notified).toEqual(['room-1:rest']);
    expect(sent.at(-1)).toContain('the remaining media of room room-1 (21 MB: previews, pictures, analyses) are removed');
    expect((await enforce(parts, '2027-05-04T08:00:00Z')).deleted).toEqual(['room-1:media']);
    expect(kinds()).toEqual([]);
    expect(removed).toEqual([`room-1/o/${ORIGINAL}`, `room-1/p/${PREVIEW}`, `room-1/a/${'a'.repeat(43)}`]);
    // Messages name the room and sizes, never file names.
    expect(sent.join('\n')).not.toMatch(/o{43}|p{43}/);
  });

  it('keeps media of a room the operator holds', async () => {
    grantCredits(sqlite, 'ann', 1000);
    await enableCloudProject(db, 'room-1', 'ann', 'originals', 1 * GB, at('2026-12-01T10:00:00Z'));
    store(ORIGINAL, 'original', 10 * MB);
    sqlite.prepare("UPDATE cloud_projects SET tier = 'edit', originals_off_at = '2026-12-10T12:00:00.000Z', operator_hold = 1 WHERE room_id = 'room-1'").run();
    await enforce('notify,delete', '2026-12-11T04:00:00Z');
    expect((await enforce('notify,delete', '2026-12-13T04:00:00Z')).kept).toContainEqual({ roomId: 'room-1', step: 'delete', reason: 'held by the operator' });
    expect(kinds()).toEqual(['original']);
  });
});
