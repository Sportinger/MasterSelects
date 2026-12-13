import { readCollabFeatures } from '../../src/collab/features';
import {
  partCount,
  partSize,
  type CloudMediaKind,
  type CloudMediaObject,
  type CloudMediaRefusal,
} from '../../src/collab/media/cloudFormat';
import { hasCloudPlan, planNeeded } from './cloudPlan';
import { chargedBytes, GB, monthlyCredits, readCloudProject, storedMediaBytes, type CloudProjectRow } from './cloudStorage';

export { storedMediaBytes };
import { getCreditBalance } from './credits';
import type { AppD1Database, Env } from './env';

/**
 * Media of shared projects in the cloud: the book of the sealed objects in R2 (migration 0033), what may go up, and
 * how it is removed. Switched on per deployment by the part `cloud-media` of COLLAB_FEATURES, beside `cloud`.
 * Prices are those of cloud storage (functions/lib/cloudStorage.ts): the bytes here are added to the room's own.
 */

/** The parts of the R2 binding this uses. */
export interface CloudMediaBucket {
  put(key: string, value: ReadableStream | ArrayBuffer | Uint8Array, options?: object): Promise<unknown>;
  get(key: string, options?: { range?: { offset: number; length?: number } }): Promise<CloudMediaBody | null>;
  delete(keys: string | string[]): Promise<void>;
  createMultipartUpload(key: string): Promise<{ uploadId: string }>;
  resumeMultipartUpload(key: string, uploadId: string): CloudMultipartUpload;
}
export interface CloudMediaBody {
  body: ReadableStream;
  size: number;
}
export interface CloudMultipartUpload {
  uploadPart(partNumber: number, value: ReadableStream | ArrayBuffer | Uint8Array): Promise<{ partNumber: number; etag: string }>;
  complete(parts: { partNumber: number; etag: string }[]): Promise<unknown>;
  abort(): Promise<void>;
}
export interface CloudMediaEnv {
  COLLAB_FEATURES?: string;
  /**
   * While media in the cloud are tried out: comma-separated account ids (a secret, never in wrangler.toml). Only rooms
   * paid by one of them use media in the cloud; for every other room everything behaves as if the part were off.
   * Unset or empty: every room.
   */
  CLOUD_MEDIA_ACCOUNTS?: string;
  /** Upper limit per room in GB (default 1000), so one project cannot fill the bucket by mistake. */
  CLOUD_MEDIA_MAX_GB?: string;
}

const KIND_FOLDER: Record<CloudMediaKind, string> = { original: 'o', preview: 'p', artifact: 'a', info: 'i' };
export const cloudMediaKey = (roomId: string, kind: CloudMediaKind, name: string): string =>
  `${roomId}/${KIND_FOLDER[kind]}/${name}`;

/** The switch: `cloud-media` beside `cloud` in COLLAB_FEATURES. */
export function isCloudMediaEnabled(env: Pick<Env, 'COLLAB_FEATURES'>): boolean {
  const features = readCollabFeatures(env.COLLAB_FEATURES);
  return features.includes('cloud') && features.includes('cloud-media');
}
/** The accounts of CLOUD_MEDIA_ACCOUNTS, or null when every room may use media in the cloud. */
export function cloudMediaAccounts(env: Pick<CloudMediaEnv, 'CLOUD_MEDIA_ACCOUNTS'>): Set<string> | null {
  const ids = (env.CLOUD_MEDIA_ACCOUNTS ?? '').split(',').map(id => id.trim()).filter(Boolean);
  return ids.length ? new Set(ids) : null;
}
/**
 * Whether this room uses media in the cloud: the part is on and, with CLOUD_MEDIA_ACCOUNTS set, the room is paid by an
 * account on it. A room not kept in the cloud yet asks for `userId`, the person who would pay when switching it on.
 */
export async function cloudMediaFor(
  env: Pick<Env, 'COLLAB_FEATURES'> & Pick<CloudMediaEnv, 'CLOUD_MEDIA_ACCOUNTS'>,
  db: AppD1Database,
  roomId: string,
  userId?: string,
): Promise<boolean> {
  if (!isCloudMediaEnabled(env)) return false;
  const accounts = cloudMediaAccounts(env);
  if (!accounts) return true;
  const row = await readCloudProject(db, roomId);
  return row ? accounts.has(row.payer_user_id) : userId !== undefined && accounts.has(userId);
}
export function maxRoomBytes(env: CloudMediaEnv): number {
  const gb = Number(env.CLOUD_MEDIA_MAX_GB);
  return (Number.isFinite(gb) && gb > 0 ? gb : 1000) * GB;
}

interface ObjectRow {
  name: string;
  kind: CloudMediaKind;
  bytes: number;
  upload_id: string | null;
  uploaded_by: string;
  completed_at: string | null;
}

export async function listCloudMedia(db: AppD1Database, roomId: string): Promise<CloudMediaObject[]> {
  const rows = await db
    .prepare('SELECT name, kind, bytes, upload_id, completed_at FROM cloud_media_objects WHERE room_id = ? ORDER BY created_at, name')
    .bind(roomId)
    .all<ObjectRow>();
  const parts = await db
    .prepare('SELECT name, part_number FROM cloud_media_parts WHERE room_id = ? ORDER BY name, part_number')
    .bind(roomId)
    .all<{ name: string; part_number: number }>();
  const partsOf = new Map<string, number[]>();
  for (const { name, part_number: number } of parts.results ?? []) partsOf.set(name, [...(partsOf.get(name) ?? []), number]);
  return (rows.results ?? []).map(row => ({
    name: row.name,
    kind: row.kind,
    bytes: row.bytes,
    ...(row.completed_at ? {} : { parts: partsOf.get(row.name) ?? [] }),
  }));
}

/**
 * Whether `bytes` more of `kind` may go up now. Refused when the project is not in the cloud, originals are not
 * switched on, this kind needs a plan the payer does not have, the room is read-only for lack of payment, the room would pass its limit, or the payer's credits
 * would not carry one month at the new size.
 */
export async function uploadRefusal(
  db: AppD1Database,
  env: CloudMediaEnv,
  roomId: string,
  kind: CloudMediaKind,
  bytes: number,
): Promise<CloudMediaRefusal | null> {
  const row = (await readCloudProject(db, roomId)) as (CloudProjectRow & { locked_at?: string | null }) | null;
  if (!row || row.tier === 'off' || row.tier === 'project') return 'not_in_cloud';
  if (kind === 'original' && row.tier !== 'originals') return 'originals_off';
  if (planNeeded(kind) && !(await hasCloudPlan(db, row.payer_user_id, new Date()))) return 'plan_required';
  if (row.locked_at) return 'read_only';
  const media = await storedMediaBytes(db, roomId);
  const total = Math.max(chargedBytes(row), media) + bytes;
  if (media + bytes > maxRoomBytes(env)) return 'room_full';
  if (bytes > 0 && monthlyCredits(total) > (await getCreditBalance(db, row.payer_user_id))) return 'credits_short';
  return null;
}

/** Records an object that went up in one request. */
export async function recordObject(
  db: AppD1Database,
  roomId: string,
  object: { name: string; kind: CloudMediaKind; bytes: number },
  member: string,
  now: Date,
): Promise<void> {
  const stamp = now.toISOString();
  await db
    .prepare(
      `INSERT INTO cloud_media_objects (room_id, name, kind, bytes, upload_id, uploaded_by, created_at, completed_at)
       VALUES (?, ?, ?, ?, NULL, ?, ?, ?)
       ON CONFLICT (room_id, name) DO UPDATE SET kind = excluded.kind, bytes = excluded.bytes, completed_at = excluded.completed_at`,
    )
    .bind(roomId, object.name, object.kind, object.bytes, member, stamp, stamp)
    .run();
}

export async function readObject(db: AppD1Database, roomId: string, name: string): Promise<ObjectRow | null> {
  return db
    .prepare('SELECT name, kind, bytes, upload_id, uploaded_by, completed_at FROM cloud_media_objects WHERE room_id = ? AND name = ?')
    .bind(roomId, name)
    .first<ObjectRow>();
}

/** Opens the multipart upload of a sealed original of `bytes`, or returns the one already open for it. */
export async function startOriginal(
  db: AppD1Database,
  bucket: CloudMediaBucket,
  roomId: string,
  name: string,
  bytes: number,
  member: string,
  now: Date,
): Promise<{ uploadId: string; parts: number; done: boolean }> {
  const known = await readObject(db, roomId, name);
  if (known?.completed_at) return { uploadId: '', parts: partCount(known.bytes), done: true };
  if (known?.upload_id && known.bytes === bytes) return { uploadId: known.upload_id, parts: partCount(bytes), done: false };
  if (known?.upload_id) await abortOriginal(db, bucket, roomId, name);
  const { uploadId } = await bucket.createMultipartUpload(cloudMediaKey(roomId, 'original', name));
  await db
    .prepare(
      `INSERT INTO cloud_media_objects (room_id, name, kind, bytes, upload_id, uploaded_by, created_at, completed_at)
       VALUES (?, ?, 'original', ?, ?, ?, ?, NULL)`,
    )
    .bind(roomId, name, bytes, uploadId, member, now.toISOString())
    .run();
  return { uploadId, parts: partCount(bytes), done: false };
}

/** Stores one part. Its size must be the one the format gives this part, so R2 can complete the upload. */
export async function putOriginalPart(
  db: AppD1Database,
  bucket: CloudMediaBucket,
  roomId: string,
  name: string,
  number: number,
  body: ReadableStream | ArrayBuffer | Uint8Array,
  bytes: number,
): Promise<'stored' | 'not_open' | 'wrong_size'> {
  const row = await readObject(db, roomId, name);
  if (!row?.upload_id) return 'not_open';
  if (bytes !== partSize(row.bytes, number)) return 'wrong_size';
  const upload = bucket.resumeMultipartUpload(cloudMediaKey(roomId, 'original', name), row.upload_id);
  const { etag } = await upload.uploadPart(number, body);
  await db
    .prepare(
      `INSERT INTO cloud_media_parts (room_id, name, part_number, bytes, etag) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (room_id, name, part_number) DO UPDATE SET bytes = excluded.bytes, etag = excluded.etag`,
    )
    .bind(roomId, name, number, bytes, etag)
    .run();
  return 'stored';
}

/** Completes an original once every part is there. */
export async function completeOriginal(
  db: AppD1Database,
  bucket: CloudMediaBucket,
  roomId: string,
  name: string,
  now: Date,
): Promise<'complete' | 'not_open' | 'parts_missing'> {
  const row = await readObject(db, roomId, name);
  if (row?.completed_at) return 'complete';
  if (!row?.upload_id) return 'not_open';
  const parts = await db
    .prepare('SELECT part_number, etag FROM cloud_media_parts WHERE room_id = ? AND name = ? ORDER BY part_number')
    .bind(roomId, name)
    .all<{ part_number: number; etag: string }>();
  const list = (parts.results ?? []).map(part => ({ partNumber: part.part_number, etag: part.etag }));
  if (list.length !== partCount(row.bytes)) return 'parts_missing';
  await bucket.resumeMultipartUpload(cloudMediaKey(roomId, 'original', name), row.upload_id).complete(list);
  await db
    .prepare('UPDATE cloud_media_objects SET upload_id = NULL, completed_at = ? WHERE room_id = ? AND name = ?')
    .bind(now.toISOString(), roomId, name)
    .run();
  await db.prepare('DELETE FROM cloud_media_parts WHERE room_id = ? AND name = ?').bind(roomId, name).run();
  return 'complete';
}

export async function abortOriginal(db: AppD1Database, bucket: CloudMediaBucket, roomId: string, name: string): Promise<void> {
  const row = await readObject(db, roomId, name);
  if (row?.upload_id) {
    await bucket
      .resumeMultipartUpload(cloudMediaKey(roomId, 'original', name), row.upload_id)
      .abort()
      .catch(error => console.error('Cloud media: an upload could not be aborted; R2 drops it after 7 days', roomId, error));
  }
  await db.prepare('DELETE FROM cloud_media_parts WHERE room_id = ? AND name = ?').bind(roomId, name).run();
  await db.prepare('DELETE FROM cloud_media_objects WHERE room_id = ? AND name = ? AND completed_at IS NULL').bind(roomId, name).run();
}

const DELETE_BATCH = 1000;
/**
 * Removes this room's objects of the given kinds from the bucket and the book. Only the deletion steps of the daily
 * run call it, after the operator was told (functions/lib/cloudEnforcement.ts). Returns the bytes removed.
 */
export async function deleteCloudMedia(
  db: AppD1Database,
  bucket: CloudMediaBucket,
  roomId: string,
  kinds: readonly CloudMediaKind[],
): Promise<number> {
  let removed = 0;
  for (const kind of kinds) {
    const rows = await db
      .prepare('SELECT name, kind, bytes, upload_id, uploaded_by, completed_at FROM cloud_media_objects WHERE room_id = ? AND kind = ?')
      .bind(roomId, kind)
      .all<ObjectRow>();
    const all = rows.results ?? [];
    for (const row of all.filter(item => item.upload_id)) await abortOriginal(db, bucket, roomId, row.name);
    const done = all.filter(item => item.completed_at);
    for (let at = 0; at < done.length; at += DELETE_BATCH) {
      const batch = done.slice(at, at + DELETE_BATCH);
      await bucket.delete(batch.map(row => cloudMediaKey(roomId, kind, row.name)));
      for (const row of batch) {
        await db.prepare('DELETE FROM cloud_media_objects WHERE room_id = ? AND name = ?').bind(roomId, row.name).run();
        removed += row.bytes;
      }
    }
  }
  return removed;
}
