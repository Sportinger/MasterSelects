import type { CloudMediaKind, CloudMediaList, CloudMediaRefusal } from '../../../collab/media/cloudFormat';
import { t } from '../../../i18n';

/** The editor's side of the media route (functions/api/collab/rooms/[id]/media.ts). */
export interface CloudRoom {
  roomId: string;
  /** Secret of a guest link: guests read with it, they never upload. */
  guest?: string;
}

/** Every refusal of the cloud, as the dialog says it. */
export const CLOUD_MEDIA_REFUSALS: Record<CloudMediaRefusal | 'failed', string> = {
  not_in_cloud: t('The project is not kept in the cloud.'),
  originals_off: t('Originals are not kept in the cloud for this project.'),
  read_only: t('The cloud copy is read-only until the storage is paid.'),
  room_full: t('The project reached the size limit of the cloud.'),
  credits_short: t('The credits of the paying person would not carry a month at the new size.'),
  // With CLOUD_PLAN_NEEDED_FOR 'media' (functions/lib/cloudPlan.ts) this sentence names all media.
  plan_required: t('Keeping the originals in the cloud needs a plan.'),
  too_large: t('This file is too large for the cloud.'),
  role: t('Only people who edit can upload media.'),
  account_required: t('Uploading media needs an account.'),
  failed: t('The cloud did not answer. It is tried again in a while.'),
};
export class CloudMediaError extends Error {
  readonly reason: CloudMediaRefusal | 'failed' | string;
  readonly status: number;
  constructor(reason: string, status: number) {
    super(CLOUD_MEDIA_REFUSALS[reason as CloudMediaRefusal] ?? t('The cloud refused the upload ({reason}).', { reason }));
    this.reason = reason;
    this.status = status;
  }
}

const base = ({ roomId }: CloudRoom): string => `/api/collab/rooms/${encodeURIComponent(roomId)}/media`;
const headersOf = (room: CloudRoom, extra: Record<string, string> = {}): Headers =>
  new Headers({ ...extra, ...(room.guest ? { 'X-Collab-Guest': room.guest } : {}) });

/** Read just the room policy, never a list of potentially thousands of preview pieces. */
export async function projectDataOnly(room: CloudRoom): Promise<boolean | null> {
  try {
    const response = await fetch(base(room) + '?policy', {
      credentials: 'same-origin', cache: 'no-store', headers: headersOf(room), signal: AbortSignal.timeout(5000),
    });
    if (response.status === 404) return false; // Media storage is not offered here.
    if (!response.ok) return null;
    const body = await response.json() as { projectOnly?: boolean };
    return body.projectOnly === true;
  } catch {
    return null;
  }
}

/** Share one decision per cloud session. With no answer, defer transfers and retry on the next request. */
export function peerMediaPolicy(room: CloudRoom) {
  let cloud = false;
  let pending: Promise<boolean | null> | null = null;
  return {
    setCloud(on: boolean) {
      if (on !== cloud) pending = null;
      cloud = on;
    },
    async allowed(): Promise<boolean> {
      if (!cloud) return true;
      const check = pending ??= projectDataOnly(room);
      const only = await check;
      if (pending !== check) return false;
      if (only === null) pending = null;
      return only === false;
    },
  };
}

async function failure(response: Response | null): Promise<CloudMediaError> {
  if (!response) return new CloudMediaError('failed', 0);
  const body = (await response.json().catch(() => ({}))) as { error?: string };
  return new CloudMediaError(body.error ?? 'failed', response.status);
}

/**
 * Rooms whose server keeps no media in the cloud (the part is off, or the room is not on the list of accounts that try
 * it out): asked again only after a while, so a project without them sends no request for every file it misses.
 */
const UNAVAILABLE_MS = 5 * 60_000;
const unavailable = new Map<string, number>();
const isUnavailable = ({ roomId }: CloudRoom): boolean => (unavailable.get(roomId) ?? 0) > Date.now();
async function noteUnavailable(room: CloudRoom, response: Response): Promise<boolean> {
  const body = (await response.clone().json().catch(() => ({}))) as { error?: string };
  if (body.error !== 'cloud_media_unavailable') return false;
  unavailable.set(room.roomId, Date.now() + UNAVAILABLE_MS);
  return true;
}
/** Asks the server again at once (the cloud or the originals were switched on here). */
export const forgetCloudMediaUnavailable = (roomId: string): boolean => unavailable.delete(roomId);

/** Null when this server keeps no media in the cloud, or this person is no member. */
export async function listCloudMedia(room: CloudRoom): Promise<CloudMediaList | null> {
  if (isUnavailable(room)) return null;
  const response = await fetch(base(room), { credentials: 'same-origin', cache: 'no-store', headers: headersOf(room) }).catch(() => null);
  if (response?.status === 404) await noteUnavailable(room, response);
  if (response?.status === 404 || response?.status === 403) return null;
  if (!response?.ok) throw await failure(response);
  return (await response.json()) as CloudMediaList;
}

/** One object, or the bytes `start` to `end` (exclusive) of it. Null when it is not in the cloud. */
export async function readCloudObject(room: CloudRoom, name: string, start?: number, end?: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (isUnavailable(room)) return null;
  const headers = headersOf(room, start === undefined ? {} : { Range: `bytes=${start}-${end === undefined ? '' : end - 1}` });
  const response = await fetch(`${base(room)}?name=${name}`, { credentials: 'same-origin', headers }).catch(() => null);
  if (response?.status === 404) {
    await noteUnavailable(room, response);
    return null;
  }
  if (!response?.ok) throw await failure(response);
  return new Uint8Array(await response.arrayBuffer());
}

export async function putCloudObject(room: CloudRoom, name: string, kind: Exclude<CloudMediaKind, 'original'>, bytes: Uint8Array<ArrayBuffer>): Promise<void> {
  const response = await fetch(`${base(room)}?name=${name}&kind=${kind}`, { method: 'PUT', credentials: 'same-origin', body: bytes }).catch(() => null);
  if (!response?.ok) throw await failure(response);
}

async function post<T>(room: CloudRoom, body: object): Promise<T> {
  const response = await fetch(base(room), {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => null);
  if (!response?.ok) throw await failure(response);
  return (await response.json()) as T;
}
/** Opens the upload of a sealed original, or finds the one already open. */
export const startCloudOriginal = (room: CloudRoom, name: string, bytes: number) =>
  post<{ uploadId: string; parts: number; done: boolean }>(room, { action: 'start', name, bytes });
export const completeCloudOriginal = (room: CloudRoom, name: string) => post<{ ok: true }>(room, { action: 'complete', name });
export const abortCloudOriginal = (room: CloudRoom, name: string) => post<{ ok: true }>(room, { action: 'abort', name });
/** The whole address of part `number`, also for a worker (whose own address is the script's). */
export const cloudPartUrl = (room: CloudRoom, name: string, number: number): string =>
  new URL(`${base(room)}?name=${name}&part=${number}`, globalThis.location?.href ?? 'http://localhost/').href;
export async function putCloudPart(room: CloudRoom, name: string, number: number, bytes: Uint8Array<ArrayBuffer>): Promise<void> {
  const response = await fetch(`${base(room)}?name=${name}&part=${number}`, { method: 'PUT', credentials: 'same-origin', body: bytes }).catch(() => null);
  if (!response?.ok) throw await failure(response);
}
