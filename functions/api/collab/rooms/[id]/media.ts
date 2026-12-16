import {
  isCloudMediaKind,
  isCloudObjectName,
  MAX_OBJECT_BYTES,
  partCount,
  type CloudMediaKind,
  type CloudMediaList,
} from '../../../../../src/collab/media/cloudFormat';
import { accountIdentity, guestIdentity, isRoomId } from '../../../../lib/collabIdentity';
import { readCloudProject } from '../../../../lib/cloudStorage';
import { countCloudTraffic } from '../../../../lib/cloudUsage';
import { isTransientR2Error } from '../../../../lib/r2Transient';
import {
  abortOriginal,
  cloudMediaKey,
  completeOriginal,
  cloudMediaFor,
  isCloudMediaEnabled,
  listCloudMedia,
  putOriginalPart,
  readObject,
  recordObject,
  startOriginal,
  uploadRefusal,
  type CloudMediaBucket,
} from '../../../../lib/cloudMedia';
import { getCurrentUser, json, methodNotAllowed } from '../../../../lib/db';
import type { AppContext, AppRouteHandler, Env } from '../../../../lib/env';

type Role = 'manage' | 'edit' | 'comment' | 'view';
type Body = { action?: unknown; name?: unknown; bytes?: unknown };
const UPLOADERS = new Set<Role>(['manage', 'edit']);
const NO_STORE = { 'Cache-Control': 'no-store' };

async function roleOf(env: Env, roomId: string, member: string): Promise<Role | null> {
  const headers = new Headers({ 'X-Collab-Internal': 'role', 'X-Collab-Member': member });
  const asked = await env.COLLAB_ROOM!.get(env.COLLAB_ROOM!.idFromName(roomId)).fetch(new Request('https://collab-room/', { headers }));
  return asked.ok ? ((await asked.json()) as { role?: Role | null }).role ?? null : null;
}

/** `bytes=a-b`, `bytes=a-` or none. Null when the range cannot be served. */
function readRange(header: string | null, size: number): { offset: number; length: number } | null | undefined {
  if (!header) return undefined;
  const match = /^bytes=(\d+)-(\d*)$/.exec(header.trim());
  if (!match) return null;
  const offset = Number(match[1]), end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return offset <= end ? { offset, length: end - offset + 1 } : null;
}

/**
 * Media of a shared project in the cloud (functions/lib/cloudMedia.ts). Every member reads, by account or as a guest
 * with the secret of their link (header `X-Collab-Guest`); members who edit, with an account, upload. The objects
 * are sealed by the devices; this route never sees what they hold. Only with the part `cloud-media` of COLLAB_FEATURES.
 *
 * - GET: the list of objects and whether this person may upload now (and why not).
 * - GET `?name=`: one object, with `Range`.
 * - PUT `?name=&kind=`: a preview piece, picture, analysis or file info in one request.
 * - POST `{ action: 'start', name, bytes }`, PUT `?name=&part=`, POST `complete` / `abort`: an original in parts.
 */
export const onRequest: AppRouteHandler = async (context: AppContext): Promise<Response> => {
  const { request, env } = context, roomId = context.params.id, now = new Date();
  if (!['GET', 'PUT', 'POST'].includes(request.method)) return methodNotAllowed(['GET', 'PUT', 'POST']);
  if (!isRoomId(roomId)) return json({ error: 'invalid_room' }, { status: 400 });
  const bucket = env.COLLAB_MEDIA;
  if (!isCloudMediaEnabled(env) || !env.COLLAB_ROOM || !bucket) return json({ error: 'cloud_media_unavailable' }, { status: 404 });
  // While tried out, only rooms paid by an account of CLOUD_MEDIA_ACCOUNTS: for all others as if the part were off.
  if (!(await cloudMediaFor(env, env.DB, roomId))) return json({ error: 'cloud_media_unavailable' }, { status: 404 });
  if (request.method !== 'GET' && request.headers.get('Origin') !== new URL(request.url).origin) {
    return json({ error: 'forbidden_origin' }, { status: 403 });
  }
  const user = getCurrentUser(context);
  const identity = user
    ? await accountIdentity(env, roomId, user, null)
    : await guestIdentity(roomId, request.headers.get('X-Collab-Guest'), null);
  if (!identity) return json({ error: 'auth_required' }, { status: 401 });
  const role = await roleOf(env, roomId, identity.memberId);
  if (!role) return json({ error: 'not_a_member' }, { status: 403 });
  const url = new URL(request.url), name = url.searchParams.get('name');

  // Check once for the entire media API, including reads and multipart completion.
  // Older clients already treat cloud_media_unavailable as a reason to skip encoding.
  const projectOnly = (await readCloudProject(env.DB, roomId))?.tier === 'project';
  if (request.method === 'GET' && url.searchParams.has('policy')) return json({ projectOnly }, { headers: NO_STORE });
  if (projectOnly) return json({ error: 'cloud_media_unavailable' }, { status: 404, headers: NO_STORE });

  if (request.method === 'GET' && name === null) {
    const uploads = !!user && UPLOADERS.has(role);
    const refused = uploads ? await uploadRefusal(env.DB, env, roomId, 'preview', 0) : user ? 'role' : 'account_required';
    const originalsRefused = uploads && !refused ? await uploadRefusal(env.DB, env, roomId, 'original', 0) : null;
    const originals = uploads && !refused && !originalsRefused;
    const list: CloudMediaList = {
      objects: await listCloudMedia(env.DB, roomId),
      upload: {
        kinds: refused ? [] : ['preview', 'artifact', 'info', ...(originals ? (['original'] as const) : [])],
        refused,
        // Said by the uploader: originals are switched on but cannot go up (a plan is needed).
        ...(originalsRefused === 'plan_required' ? { originals: originalsRefused } : {}),
      },
    };
    return json(list, { headers: NO_STORE });
  }
  // Traffic per room and month, after the answer; a failed count never fails the request.
  const count = async (up: number, down: number): Promise<void> => {
    const counted = countCloudTraffic(env.DB, roomId, now, up, down);
    if (typeof context.waitUntil === 'function') context.waitUntil(counted);
    else await counted;
  };
  if (request.method === 'GET' && name !== null) {
    const answer = await read(env.DB, bucket, roomId, name, request.headers.get('Range'));
    if (answer.ok) await count(0, Number(answer.headers.get('Content-Length')) || 0);
    return answer;
  }

  if (!user || !UPLOADERS.has(role)) return json({ error: user ? 'role' : 'account_required' }, { status: 403 });
  if (request.method === 'PUT') {
    if (!isCloudObjectName(name)) return json({ error: 'invalid_name' }, { status: 400 });
    const bytes = Number(request.headers.get('Content-Length'));
    if (!request.body || !Number.isSafeInteger(bytes) || bytes <= 0) return json({ error: 'length_required' }, { status: 411 });
    const part = url.searchParams.get('part');
    if (part !== null) {
      const refused = await uploadRefusal(env.DB, env, roomId, 'original', 0);
      if (refused) return refusal(refused);
      const stored = await putOriginalPart(env.DB, bucket, roomId, name, Number(part), request.body, bytes);
      if (stored === 'stored') await count(bytes, 0);
      return stored === 'stored' ? json({ ok: true }) : json({ error: stored }, { status: stored === 'not_open' ? 409 : 400 });
    }
    const kind = url.searchParams.get('kind');
    if (!isCloudMediaKind(kind) || kind === 'original') return json({ error: 'invalid_kind' }, { status: 400 });
    if (bytes > MAX_OBJECT_BYTES) return json({ error: 'too_large' }, { status: 413 });
    const refused = await uploadRefusal(env.DB, env, roomId, kind, bytes);
    if (refused) return refusal(refused);
    try { await bucket.put(cloudMediaKey(roomId, kind, name), request.body); }
    catch (error) {
      if (!isTransientR2Error(error)) throw error;
      console.warn('[collab media] R2 asked to retry a write; the upload pass tries again', error instanceof Error ? error.message : error);
      return json({ error: 'failed' }, { status: 503 });
    }
    await recordObject(env.DB, roomId, { name, kind, bytes }, identity.memberId, now);
    await count(bytes, 0);
    return json({ ok: true });
  }

  const body = (await request.json().catch(() => ({}))) as Body;
  if (!isCloudObjectName(body.name)) return json({ error: 'invalid_name' }, { status: 400 });
  switch (body.action) {
    case 'start': {
      const bytes = Number(body.bytes);
      if (!Number.isSafeInteger(bytes) || bytes <= 0 || partCount(bytes) > 10_000) return json({ error: 'too_large' }, { status: 413 });
      const known = await readObject(env.DB, roomId, body.name);
      const refused = known?.completed_at ? null : await uploadRefusal(env.DB, env, roomId, 'original', bytes);
      if (refused) return refusal(refused);
      return json(await startOriginal(env.DB, bucket, roomId, body.name, bytes, identity.memberId, now));
    }
    case 'complete': {
      const done = await completeOriginal(env.DB, bucket, roomId, body.name, now);
      return done === 'complete' ? json({ ok: true }) : json({ error: done }, { status: 409 });
    }
    case 'abort': {
      const known = await readObject(env.DB, roomId, body.name);
      if (known && known.uploaded_by !== identity.memberId && role !== 'manage') return json({ error: 'role' }, { status: 403 });
      await abortOriginal(env.DB, bucket, roomId, body.name);
      return json({ ok: true });
    }
    default:
      return json({ error: 'unknown_action' }, { status: 400 });
  }
};

const REFUSAL_STATUS: Record<string, number> = { credits_short: 402, plan_required: 402, room_full: 413, too_large: 413 };
const refusal = (error: string): Response => json({ error }, { status: REFUSAL_STATUS[error] ?? 403 });

async function read(
  db: Env['DB'],
  bucket: CloudMediaBucket,
  roomId: string,
  name: string,
  rangeHeader: string | null,
): Promise<Response> {
  const row = isCloudObjectName(name) ? await readObject(db, roomId, name) : null;
  if (!row?.completed_at) return json({ error: 'not_found' }, { status: 404, headers: NO_STORE });
  const range = readRange(rangeHeader, row.bytes);
  if (range === null) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${row.bytes}` } });
  const object = await bucket.get(cloudMediaKey(roomId, row.kind as CloudMediaKind, name), range ? { range } : undefined);
  if (!object) {
    console.error('Cloud media: an object in the book is missing in the bucket', roomId, row.kind);
    return json({ error: 'not_found' }, { status: 404, headers: NO_STORE });
  }
  // Sealed and named by content: a copy never changes. Private, so no shared cache keeps it after access ends.
  const headers = new Headers({ 'Cache-Control': 'private, max-age=31536000, immutable', 'Accept-Ranges': 'bytes' });
  headers.set('Content-Length', String(range ? range.length : row.bytes));
  if (range) headers.set('Content-Range', `bytes ${range.offset}-${range.offset + range.length - 1}/${row.bytes}`);
  return new Response(object.body, { status: range ? 206 : 200, headers });
}
