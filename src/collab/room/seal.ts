import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import type { JsonValue } from '../../services/project/repository/contracts';
import type { CollabClientMessage, CollabServerMessage, SnapshotChunk } from '../protocol';
import type { RoomClientMessage, RoomServerMessage } from './roomProtocol';

const NONCE = 24,
  PIECE = 0x8000,
  encoder = new TextEncoder(),
  decoder = new TextDecoder();
function toBase64(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let at = 0; at < bytes.length; at += PIECE) parts.push(String.fromCharCode(...bytes.subarray(at, at + PIECE)));
  return btoa(parts.join('')).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}
const fromBase64 = (text: string): Uint8Array =>
  Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
export const isRoomKey = (text: unknown): text is string => typeof text === 'string' && /^[\w-]{43}$/.test(text);
export const createRoomKey = (): string => toBase64(crypto.getRandomValues(new Uint8Array(32)));

/**
 * Encrypts everything that passes through a room on someone else's computer. Only members have the key: it is part of
 * the invitation link behind `#`. The room still sees who takes part and the order of the edits. Connection data is
 * sealed too, so the room cannot put itself between two devices.
 */
export class RoomSeal {
  private readonly key: Uint8Array;
  private readonly deviceId: string;
  constructor(key: string, deviceId: string) {
    this.key = fromBase64(key);
    this.deviceId = deviceId;
  }
  /** `purpose` ties the text to its place: the room cannot pass it off as something else. */
  private close(text: string, purpose: string): string {
    const nonce = crypto.getRandomValues(new Uint8Array(NONCE)),
      sealed = xchacha20poly1305(this.key, nonce, encoder.encode(purpose)).encrypt(encoder.encode(text));
    const bytes = new Uint8Array(NONCE + sealed.length);
    bytes.set(nonce);
    bytes.set(sealed, NONCE);
    return toBase64(bytes);
  }
  private open(sealed: unknown, purpose: string): string | null {
    try {
      const bytes = fromBase64(sealed as string);
      return decoder.decode(
        xchacha20poly1305(this.key, bytes.subarray(0, NONCE), encoder.encode(purpose)).decrypt(bytes.subarray(NONCE)),
      );
    } catch {
      return null;
    }
  }
  private closeChunk = (chunk: SnapshotChunk): SnapshotChunk => ({
    ...chunk,
    data: this.close(chunk.data, `snapshot:${chunk.snapshotId}:${chunk.sequence}:${chunk.index}:${chunk.count}`),
  });

  outgoing(message: RoomClientMessage): RoomClientMessage {
    switch (message.type) {
      case 'signal':
        return { ...message, data: this.close(JSON.stringify(message.data), `signal:${this.deviceId}:${message.to}`) };
      case 'state':
        return { ...message, chunk: this.closeChunk(message.chunk) };
      case 'order':
        return { ...message, message: this.outgoingOrder(message.message) };
      default:
        return message;
    }
  }
  private outgoingOrder(message: CollabClientMessage): CollabClientMessage {
    switch (message.type) {
      case 'submit':
        return {
          ...message,
          operations: message.operations.map(operation => ({
            ...operation,
            payload: this.close(
              operation.payload,
              `operation:${this.deviceId}:${operation.operationId}:${operation.scope}`,
            ),
          })),
        };
      case 'presence':
        return { ...message, state: this.close(JSON.stringify(message.state), `presence:${this.deviceId}`) };
      case 'snapshot-put':
        return { ...message, chunk: this.closeChunk(message.chunk) };
      default:
        return message;
    }
  }
  /** Null: not from a member, or changed on the way. */
  incoming(message: RoomServerMessage): RoomServerMessage | null {
    if (message.type === 'signal') {
      const data = this.open(message.data, `signal:${message.from}:${this.deviceId}`);
      return data === null ? null : { ...message, data: JSON.parse(data) as JsonValue };
    }
    if (message.type !== 'order') return message;
    const order = this.incomingOrder(message.message);
    return order && { ...message, message: order };
  }
  private incomingOrder(message: CollabServerMessage): CollabServerMessage | null {
    switch (message.type) {
      // An unreadable operation keeps its place: every member reads it as empty and rejects it alike.
      case 'operations':
        return {
          ...message,
          operations: message.operations.map(operation => ({
            ...operation,
            payload:
              this.open(
                operation.payload,
                `operation:${operation.author.deviceId}:${operation.operationId}:${operation.scope}`,
              ) ?? '',
          })),
        };
      case 'presence': {
        if (message.state === null) return message;
        const state = this.open(message.state, `presence:${message.deviceId}`);
        return state === null ? null : { ...message, state: JSON.parse(state) as JsonValue };
      }
      case 'snapshot': {
        const { chunk } = message,
          data = this.open(chunk.data, `snapshot:${chunk.snapshotId}:${chunk.sequence}:${chunk.index}:${chunk.count}`);
        return data === null ? null : { ...message, chunk: { ...chunk, data } };
      }
      default:
        return message;
    }
  }
}
