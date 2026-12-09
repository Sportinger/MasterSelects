import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import type { JsonValue } from '../../services/project/repository/contracts';
import { BLOCK, SEAL_BYTES } from './cloudFormat';

const NONCE = 24,
  encoder = new TextEncoder(),
  decoder = new TextDecoder();
const toBase64 = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
const fromBase64 = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));

/** What the cloud keeps about one file, sealed with the room key: how to read the rest. */
export interface CloudInfo {
  /** The offer a device would give for the file (src/services/collab/media/mediaOffer.ts). */
  offer: JsonValue;
  /** Seals the pieces and the original of this file. With a new room key only this info is sealed again. */
  fileKey: string;
  /** Preview pieces of the file: 2-s pieces of a video or sound, one picture of an image, none otherwise. */
  pieces: number;
  /** The original, once all of it is in the cloud (only where originals are switched on). `size`: of the file itself. */
  original?: { name: string; size: number };
}

/**
 * Seals what goes into the cloud (src/collab/media/cloudFormat.ts). Names are HMACs under a key derived from the room
 * key, so the server cannot tell which file an object belongs to. Every object is bound to its name and place:
 * the server cannot pass one off as another.
 */
export class CloudSeal {
  private readonly roomKey: Uint8Array<ArrayBuffer>;
  private readonly naming: CryptoKey;
  private readonly deriving: CryptoKey;
  private constructor(roomKey: Uint8Array<ArrayBuffer>, naming: CryptoKey, deriving: CryptoKey) {
    this.roomKey = roomKey;
    this.naming = naming;
    this.deriving = deriving;
  }
  static async create(roomKey: string): Promise<CloudSeal> {
    const raw = fromBase64(roomKey);
    const base = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const derive = async (purpose: string): Promise<CryptoKey> =>
      crypto.subtle.importKey(
        'raw',
        await crypto.subtle.sign('HMAC', base, encoder.encode(purpose)),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign'],
      );
    return new CloudSeal(raw, await derive('masterselects-cloud-names'), await derive('masterselects-cloud-files'));
  }

  /** 43 characters, the same for the same purpose on every device of the room. */
  async name(purpose: string): Promise<string> {
    return toBase64(new Uint8Array(await crypto.subtle.sign('HMAC', this.naming, encoder.encode(purpose))));
  }
  infoName = (media: string): Promise<string> => this.name(`info:${media}`);
  pieceName = (version: string, index: number): Promise<string> => this.name(`piece:${version}:${index}`);
  originalName = (version: string): Promise<string> => this.name(`original:${version}`);
  artifactName = (id: string): Promise<string> => this.name(`artifact:${id}`);

  /** The same on every device, so two devices uploading one file at once seal it alike. */
  async fileKey(version: string): Promise<string> {
    return toBase64(new Uint8Array(await crypto.subtle.sign('HMAC', this.deriving, encoder.encode(`file:${version}`))));
  }

  sealInfo(name: string, info: CloudInfo): Uint8Array<ArrayBuffer> {
    return close(this.roomKey, `info:${name}`, encoder.encode(JSON.stringify(info)));
  }
  openInfo(name: string, sealed: Uint8Array): CloudInfo | null {
    const bytes = open(this.roomKey, `info:${name}`, sealed);
    if (!bytes) return null;
    try {
      const info = JSON.parse(decoder.decode(bytes)) as CloudInfo;
      return typeof info.fileKey === 'string' && Number.isInteger(info.pieces) ? info : null;
    } catch {
      return null;
    }
  }
  sealArtifact(name: string, manifest: JsonValue, bytes: Uint8Array): Uint8Array<ArrayBuffer> {
    const head = encoder.encode(JSON.stringify(manifest)),
      plain = new Uint8Array(4 + head.length + bytes.length);
    new DataView(plain.buffer).setUint32(0, head.length);
    plain.set(head, 4);
    plain.set(bytes, 4 + head.length);
    return close(this.roomKey, `artifact:${name}`, plain);
  }
  openArtifact(name: string, sealed: Uint8Array): { manifest: JsonValue; bytes: Uint8Array<ArrayBuffer> } | null {
    const plain = open(this.roomKey, `artifact:${name}`, sealed);
    if (!plain || plain.length < 4) return null;
    const length = new DataView(plain.buffer, plain.byteOffset).getUint32(0);
    try {
      return { manifest: JSON.parse(decoder.decode(plain.subarray(4, 4 + length))) as JsonValue, bytes: plain.slice(4 + length) };
    } catch {
      return null;
    }
  }
}

/** A piece of a preview, sealed with the key of its file. */
export const sealPiece = (fileKey: string, name: string, bytes: Uint8Array): Uint8Array<ArrayBuffer> =>
  close(fromBase64(fileKey), `piece:${name}`, bytes);
export const openPiece = (fileKey: string, name: string, sealed: Uint8Array): Uint8Array<ArrayBuffer> | null =>
  open(fromBase64(fileKey), `piece:${name}`, sealed);

/** Block `index` of an original: `BLOCK` bytes (the last one fewer), each readable on its own. */
export function sealBlock(fileKey: string, name: string, index: number, bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  if (bytes.length > BLOCK) throw new Error('A block of an original is too large');
  return close(fromBase64(fileKey), `block:${name}:${index}`, bytes);
}
export const openBlock = (fileKey: string, name: string, index: number, sealed: Uint8Array): Uint8Array<ArrayBuffer> | null =>
  sealed.length > SEAL_BYTES ? open(fromBase64(fileKey), `block:${name}:${index}`, sealed) : null;

function close(key: Uint8Array, purpose: string, plain: Uint8Array): Uint8Array<ArrayBuffer> {
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE)),
    sealed = xchacha20poly1305(key, nonce, encoder.encode(purpose)).encrypt(plain);
  const bytes = new Uint8Array(NONCE + sealed.length);
  bytes.set(nonce);
  bytes.set(sealed, NONCE);
  return bytes;
}
function open(key: Uint8Array, purpose: string, sealed: Uint8Array): Uint8Array<ArrayBuffer> | null {
  try {
    const plain = xchacha20poly1305(key, sealed.subarray(0, NONCE), encoder.encode(purpose)).decrypt(sealed.subarray(NONCE));
    return new Uint8Array(plain);
  } catch {
    return null;
  }
}
