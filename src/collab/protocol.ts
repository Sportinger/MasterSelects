/**
 * Shared-project protocol: operations, sequencing and presence. Pure types, no runtime objects.
 * The contract is documented in docs/Features/Collaboration-Protocol.md and is only ever extended.
 */
import type { BlobReference, EntityKey, JsonValue } from '../services/project/repository/contracts';

export const COLLAB_PROTOCOL_VERSION = 1;
/** Version of the deterministic rules in `operations/`. Every replica of a room must run the same one. */
export const COLLAB_RULES_VERSION = 1;
/**
 * Rules 1 plus `text` steps: several people type in the same text (Yjs). A room keeps the rules it was shared with;
 * only rooms shared while the `text` part is on use these. See docs/Features/Collaboration-Protocol.md, "Shared text".
 */
export const COLLAB_TEXT_RULES_VERSION = 2;
/** Rule versions this build can run. A room runs exactly one of them. */
export const COLLAB_SUPPORTED_RULES: readonly number[] = [COLLAB_RULES_VERSION, COLLAB_TEXT_RULES_VERSION];

/** A field name, or the item with this id inside an identified list. */
export type PathSegment = string | { id: string };
export type OperationPath = PathSegment[];
/** Value an author saw before the change: inline when small, otherwise its fingerprint. Absent: no value. */
export interface SeenValue { value?: JsonValue; print?: string }

export interface ClipTiming { trackId: string; startTime: number; duration: number; inPoint?: number; outPoint?: number }
/** A neighbour at the place a clip was put, with the edge that faced it when the author looked. */
export interface PlacementWitness { clip: EntityKey; edge: 'start' | 'end'; time: number }

interface StepBase {
  entity: EntityKey;
  /** Undo/redo: apply only while the current value is still the one the author saw. */
  guard?: true;
}
export type OperationStep =
  | StepBase & { kind: 'set'; path: OperationPath; seen: SeenValue; value?: JsonValue }
  | StepBase & { kind: 'insert'; path: OperationPath; id: string; after: string | null; before: string | null; value: JsonValue }
  | StepBase & { kind: 'remove'; path: OperationPath; id: string; seen: SeenValue }
  | StepBase & { kind: 'move'; path: OperationPath; id: string; after: string | null; before: string | null }
  | StepBase & { kind: 'create'; type: string; value: JsonValue; blobs?: BlobReference[];
    /** Objects the author built on (a clip's media, a nested composition). Gone: the operation is rejected. */ requires?: EntityKey[] }
  | StepBase & { kind: 'delete'; seen: SeenValue }
  | StepBase & { kind: 'blobs'; blobs: BlobReference[] }
  /** Clip position and trim. Times are resolved against the neighbours, never taken as absolute. */
  | StepBase & { kind: 'place'; /** null: the clip is new. */ seen: ClipTiming | null; value: ClipTiming; witnesses: PlacementWitness[];
    /** The second half of a split follows the first half, wherever that is now. */ follows?: EntityKey }
  /**
   * Ripple on one track of the composition `entity`: everything from the first surviving clip of `clips` onwards
   * moves by `delta`. `exact` lists [clip, seen start, new start] where adding delta is off by float rounding.
   */
  | StepBase & { kind: 'ripple'; trackId: string; clips: EntityKey[]; delta: number; exact?: [EntityKey, number, number][];
    /** Deleted clips and durations whose gap this ripple closes. */ closes?: [EntityKey, number][] }
  /**
   * Typing in a shared text field (rules 2): a Yjs update (base64) for the text at `path`, made against `epoch`.
   * Updates of one epoch merge in any order; an update of another epoch is lost, see collab/text/applyTextStep.ts.
   */
  | StepBase & { kind: 'text'; path: OperationPath; epoch: string; update: string };
export type PlaceStep = Extract<OperationStep, { kind: 'place' }>;
export type RippleStep = Extract<OperationStep, { kind: 'ripple' }>;
export type TextStep = Extract<OperationStep, { kind: 'text' }>;

export interface OperationBody {
  rules: number; label: string; source: string; createdAt: number; steps: OperationStep[];
  /** Clip pairs whose overlap the author made on purpose. Any other new overlap rejects the operation. */
  overlaps?: [EntityKey, EntityKey][];
  /** The operation this one takes back (undo) or restores (redo). */
  undoes?: string;
}

export type CollabRole = 'view' | 'comment' | 'edit' | 'manage';
export interface CollabMember { memberId: string; name: string; kind: 'person' | 'agent'; role: CollabRole; color?: string; /** Joined by link without an account: never manages the room and never orders the edits. */ guest?: true }
export interface OperationAuthor { memberId: string; deviceId: string; kind: 'person' | 'agent'; name: string }

/** What a device sends. `deviceSequence` is gapless per device, which makes resending safe. */
export interface SubmittedOperation {
  operationId: string; deviceSequence: number;
  /** `comment` operations may only touch review comments; the sequencer admits them for the comment role. */
  scope: 'edit' | 'comment';
  /** JSON of an OperationBody, or ciphertext in an end-to-end encrypted room. The sequencer never reads it. */
  payload: string;
}
export interface SequencedOperation extends SubmittedOperation { sequence: number; acceptedAt: number; author: OperationAuthor }

/** `locked`: the cloud room is read-only because its cloud storage is not paid (functions/lib/cloudEnforcement.ts). */
export type SubmitRefusal = 'role' | 'size' | 'protocol' | 'locked';
/** The secret stays in the invitation link; the sequencer only stores its SHA-256 hash. */
export interface CollabInvite { inviteId: string; secretHash: string; role: CollabRole; expiresAt: number; usesLeft: number }
/** Part of the project state at `sequence`, so joining does not replay the whole history. */
export interface SnapshotChunk { snapshotId: string; sequence: number; digest: string; index: number; count: number; data: string }

/** One stretch of the shared order under one sequencer. It continues the previous stretch after operation `at`. */
export interface OrderTerm { term: string; at: number }
/** All stretches since the project was shared, oldest first. */
export type OrderLineage = readonly OrderTerm[];
/** Last operation two histories have in common; null when they never belonged to the same shared project. */
export function commonPosition(a: OrderLineage, b: OrderLineage): number | null {
  let shared = 0;
  while (shared < a.length && shared < b.length && a[shared]!.term === b[shared]!.term) shared++;
  return shared ? Math.min(a[shared]?.at ?? Infinity, b[shared]?.at ?? Infinity) : null;
}

export type CollabClientMessage =
  | { type: 'hello'; protocol: number; rules: number; deviceId: string; since: number;
      /** The order this device followed so far, empty before the first connection. */ lineage: OrderLineage }
  | { type: 'submit'; operations: SubmittedOperation[] }
  | { type: 'fetch'; since: number }
  | { type: 'presence'; state: JsonValue }
  | { type: 'snapshot-put'; chunk: SnapshotChunk }
  | { type: 'snapshot-get' }
  /**
   * Moves the room to newer rules (rules 1 -> 2 when someone with typing together opens it). Every connection is then
   * turned away with `rules`: editors that know the new rules connect again with them, older ones say they need an
   * update. Rules never go back down.
   */
  | { type: 'raise-rules'; rules: number }
  | { type: 'invite-create'; invite: CollabInvite }
  | { type: 'invite-revoke'; inviteId: string }
  | { type: 'member-role'; memberId: string; /** null removes the member. */ role: CollabRole | null };
export type CollabServerMessage =
  /**
   * `floor`: operations up to it are only available inside the snapshot. `snapshot`: its sequence, null before the first.
   * `lineage` gets another term when a device or the cloud takes over the order.
   * `fork`: the new order shares this device's history only up to here; null when it contains all of it.
   */
  | { type: 'welcome'; lineage: OrderLineage; fork: number | null; member: CollabMember; members: CollabMember[]; head: number; floor: number; snapshot: number | null; deviceSequence: number }
  | { type: 'operations'; operations: SequencedOperation[]; head: number }
  /** The sequencer is waiting for `deviceSequence`; the device resends from there. */
  | { type: 'resend'; deviceSequence: number }
  | { type: 'refused'; operationId: string; deviceSequence: number; code: SubmitRefusal }
  | { type: 'presence'; memberId: string; deviceId: string; /** null: the device left. */ state: JsonValue | null }
  | { type: 'snapshot'; chunk: SnapshotChunk }
  | { type: 'snapshot-wanted' }
  | { type: 'members'; members: CollabMember[] }
  | { type: 'invites'; invites: Omit<CollabInvite, 'secretHash'>[] }
  | { type: 'denied'; code: 'membership' | 'protocol' | 'rules' | 'device' | 'room' };
