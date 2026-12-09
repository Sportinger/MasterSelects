import type { EntityDTO, EntityKey, JsonValue, RecordReference } from '../../services/project/repository/contracts';
import type { ContainedOperations, OutboxEntry } from '../client/CollabClient';
import type { CollabMember, OrderLineage, SequencedOperation, SubmitRefusal } from '../protocol';

/**
 * Several tabs of one browser with the same project. One tab writes the files and speaks for the device; the
 * others mirror its replica, including the edits nobody outside confirmed yet, so this also works offline.
 */
export type TabEntry = Omit<OutboxEntry, 'body'>;
/** Where results are stored in the project files, which all tabs share. Other devices have their own. */
export type StoredReferences = [EntityKey, RecordReference[]][];
export interface TabState {
  /** Rules of the room (COLLAB_RULES_VERSION when absent). */ rules?: number;
  deviceId: string; member: CollabMember | null; lineage: OrderLineage; devices: ContainedOperations;
  sequence: number; /** Confirmed state at `sequence`. */ entities: [EntityKey, EntityDTO][];
  pending: TabEntry[]; nextOrdinal: number;
  /** Recent operations of other tabs that `entities` already contains. */ known: string[];
}
export type TabHubMessage =
  | { type: 'state'; state: TabState }
  /** An edit of any tab, in the order the device hands them on. */
  | { type: 'pending'; entry: TabEntry }
  | { type: 'operations'; operations: SequencedOperation[]; lineage: OrderLineage }
  | { type: 'refused'; operationId: string; code: SubmitRefusal }
  | { type: 'references'; references: StoredReferences }
  | { type: 'member'; member: CollabMember | null }
  /** From another tab or another device; `id` names the tab or device. */
  | { type: 'presence'; memberId: string; id: string; state: JsonValue | null };
export type TabMirrorMessage =
  /** Edits of this tab that may be unknown to the writing tab, which can have changed. */
  | { type: 'join'; entries: TabEntry[] }
  | { type: 'submit'; entry: TabEntry }
  | { type: 'references'; references: StoredReferences }
  | { type: 'presence'; state: JsonValue };
