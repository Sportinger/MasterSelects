/**
 * How media lie in the cloud (R2), shared by the editor and the server. Every object is sealed in the browser before
 * it goes up; the server sees only its kind, size and time, never names or content.
 *
 * Originals are cut into blocks of `BLOCK` bytes, each sealed on its own, so any range can be read without the rest.
 * They go up as a multipart upload in parts of `PART_BLOCKS` sealed blocks. R2 wants every part but the last of the
 * same size, and a part must fit through the Pages Function (100 MB on the Free and Pro plans): `PART_BYTES` is the
 * one place to change that.
 */
export const CLOUD_MEDIA_KINDS = ['original', 'preview', 'artifact', 'info'] as const;
export type CloudMediaKind = (typeof CLOUD_MEDIA_KINDS)[number];
export const isCloudMediaKind = (value: unknown): value is CloudMediaKind =>
  CLOUD_MEDIA_KINDS.includes(value as CloudMediaKind);

/** Nonce and tag of XChaCha20-Poly1305 around every sealed block or object. */
export const SEAL_BYTES = 24 + 16;
export const BLOCK = 1024 * 1024;
export const SEALED_BLOCK = BLOCK + SEAL_BYTES;
export const PART_BLOCKS = 64;
export const PART_BYTES = PART_BLOCKS * SEALED_BLOCK;
/** Previews, pictures, analyses and the info of a file go up in one request each. */
export const MAX_OBJECT_BYTES = 64 * 1024 * 1024;

/** Names are 43 characters of base64url: an HMAC of what the object is, under the room key. */
export const isCloudObjectName = (value: unknown): value is string =>
  typeof value === 'string' && /^[\w-]{43}$/.test(value);

/** Size in the cloud of an original of `size` bytes. */
export const sealedSize = (size: number): number => size + Math.ceil(size / BLOCK) * SEAL_BYTES;
/** Number of multipart parts of a sealed original. */
export const partCount = (sealed: number): number => Math.max(1, Math.ceil(sealed / PART_BYTES));
/** Bytes of part `number` (from 1) of a sealed original. */
export function partSize(sealed: number, number: number): number {
  const count = partCount(sealed);
  if (!Number.isInteger(number) || number < 1 || number > count) return 0;
  return number < count ? PART_BYTES : sealed - (count - 1) * PART_BYTES;
}

/** What a member may read and what is stored, as the server lists it. */
export interface CloudMediaObject {
  name: string;
  kind: CloudMediaKind;
  bytes: number;
  /** An original still going up: the parts that are there. */
  parts?: number[];
}
export interface CloudMediaList {
  objects: CloudMediaObject[];
  /** Whether this person may upload now, and what, with the reason when not. */
  /** `originals`: why originals cannot go up although the project keeps them (only `plan_required`). */
  upload: { kinds: CloudMediaKind[]; refused: CloudMediaRefusal | null; originals?: CloudMediaRefusal };
}
/** Why the cloud did not take a file. Every one of them is said in the dialog, never swallowed. */
export type CloudMediaRefusal =
  | 'not_in_cloud'
  | 'originals_off'
  | 'read_only'
  | 'room_full'
  | 'credits_short'
  | 'plan_required'
  | 'too_large'
  | 'role'
  | 'account_required';
