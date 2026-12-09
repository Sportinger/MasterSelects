import type { JsonValue } from '../../services/project/repository/contracts';
import type { CollabClientMessage, CollabInvite, CollabMember, CollabRole, CollabServerMessage, OrderLineage, SnapshotChunk } from '../protocol';

/**
 * The largest project the always-on cloud room takes, in state parts of up to 256K characters (32 MB of project
 * text, about 14,000 clips with ten keyframes each). Measured 9.12.: the room stays far below the 128 MB a
 * Cloudflare Durable Object may use up to this size. The dialog checks it before anything is uploaded; the room
 * refuses larger states with `cloud-too-large`.
 */
export const CLOUD_ROOM_STATE_PARTS = 128;

/** Names the line to a room on the server. `2`: everything is sealed; the server turns away editors that would send readable edits. */
export const COLLAB_SUBPROTOCOL = 'masterselects-collab-2';
/** Instead of a device id: the room itself puts the operations in order. */
export const ROOM_HOST = 'room';
/** `device`: a participant's device orders the edits. `room`: the always reachable room does. */
export type RoomMode = 'device' | 'room';
/** How far a device is in the shared order, to choose who continues it. */
export interface OrderPosition { term: string | null; sequence: number }
export interface RoomPeer { deviceId: string; memberId: string }
export type ManageMessage = Extract<CollabClientMessage, { type: 'invite-create' | 'invite-revoke' | 'member-role' }>;

export interface IceServer { urls: string | string[]; username?: string; credential?: string }
/** `limit`: the room used up its relay traffic for this month. */
export type RelayState = 'available' | 'limit' | 'unavailable';

export type RoomClientMessage =
  | { type: 'join'; deviceId: string; position: OrderPosition; /** This device is still ordering under this term. */ hosting: string | null }
  | { type: 'position'; position: OrderPosition }
  /** This device took over the order and opened this term. */
  | { type: 'hosting'; term: string }
  /** WebRTC connection data for another device. */
  | { type: 'signal'; to: string; data: JsonValue }
  | { type: 'manage'; message: ManageMessage }
  | { type: 'mode'; mode: RoomMode }
  /** Someone looked at the project and did not join. Ends the membership if this connection's invitation created it. */
  | { type: 'withdraw' }
  /** The ordering device hands its state to the room. */
  | { type: 'state'; rules: number; lineage: OrderLineage; chunk: SnapshotChunk }
  | { type: 'order'; message: CollabClientMessage }
  /** The relay credentials ran out. */
  | { type: 'ice-renew' }
  /** Bytes this device sent and received through the relay since the last report. */
  | { type: 'relay-used'; bytes: number };
export type RoomServerMessage =
  | {
      type: 'room'; mode: RoomMode; host: string | null; member: CollabMember; members: CollabMember[]; peers: RoomPeer[];
      /** Read-only in the cloud because its storage is not paid: edits are refused with `locked`. */ locked?: true;
    }
  /** Nobody orders right now: answer with the own position. */
  | { type: 'position-wanted' }
  | { type: 'state-wanted' }
  | { type: 'signal'; from: string; memberId: string; data: JsonValue }
  | { type: 'invites'; invites: Omit<CollabInvite, 'secretHash'>[] }
  | { type: 'order'; message: CollabServerMessage }
  /** How to reach the other devices; the first message on a new connection. */
  | { type: 'ice'; iceServers: IceServer[]; relay: RelayState; expiresAt: number | null }
  | { type: 'refused'; code: 'membership' | 'device' | 'cloud' | 'cloud-too-large' };
/** Checked by whoever runs the room, before a connection reaches it. */
export interface RoomIdentity { memberId: string; name: string; kind: CollabMember['kind']; guest?: true; /** A guest who may edit, where the server allows it. */ edits?: true; /** The guest this account was in the same browser before signing in. */ formerly?: string; /** May move the order into the always reachable room. */ cloud?: true }
export const ROLE_RANK: Record<CollabRole, number> = { view: 0, comment: 1, edit: 2, manage: 3 };
