import type { CollabInvite, CollabMember, SequencedOperation, SnapshotChunk } from '../protocol';
import type { DeviceState, RoomState, SequencerStore } from './Sequencer';

/** Room data in memory: for tests and for a room hosted by an open editor. */
export class MemorySequencerStore implements SequencerStore {
  private roomState: RoomState | null = null;
  private readonly devices = new Map<string, DeviceState>();
  private log: SequencedOperation[] = [];
  private readonly memberList = new Map<string, CollabMember>();
  private readonly inviteList = new Map<string, CollabInvite>();
  private readonly snapshots = new Map<string, Map<number, SnapshotChunk>>();
  /** Runs synchronously on validated input, so nothing can stop halfway. */
  transact<T>(action: () => T): T { return action(); }
  room(): RoomState | null { return this.roomState; }
  saveRoom(room: RoomState): void { this.roomState = room; }
  device(deviceId: string): DeviceState | null { return this.devices.get(deviceId) ?? null; }
  saveDevice(deviceId: string, device: DeviceState): void { this.devices.set(deviceId, device); }
  append(operation: SequencedOperation): void { this.log.push(operation); }
  operations(since: number, maxChars: number): SequencedOperation[] {
    const result: SequencedOperation[] = [];
    let chars = 0;
    for (let index = Math.max(0, since - (this.log[0]?.sequence ?? 1) + 1); index < this.log.length; index++) {
      const operation = this.log[index]!;
      if (result.length && chars + operation.payload.length > maxChars) break;
      result.push(operation); chars += operation.payload.length;
    }
    return result;
  }
  dropThrough(sequence: number): void { this.log = this.log.filter(operation => operation.sequence > sequence); }
  members(): CollabMember[] { return [...this.memberList.values()]; }
  saveMember(member: CollabMember): void { this.memberList.set(member.memberId, member); }
  removeMember(memberId: string): void { this.memberList.delete(memberId); }
  invites(): CollabInvite[] { return [...this.inviteList.values()]; }
  saveInvite(invite: CollabInvite): void { this.inviteList.set(invite.inviteId, invite); }
  removeInvite(inviteId: string): void { this.inviteList.delete(inviteId); }
  saveSnapshotChunk(chunk: SnapshotChunk): void {
    let chunks = this.snapshots.get(chunk.snapshotId); if (!chunks) { chunks = new Map(); this.snapshots.set(chunk.snapshotId, chunks); }
    chunks.set(chunk.index, chunk);
  }
  snapshotChunk(snapshotId: string, index: number): SnapshotChunk | null { return this.snapshots.get(snapshotId)?.get(index) ?? null; }
  snapshotChunkCount(snapshotId: string): number { return this.snapshots.get(snapshotId)?.size ?? 0; }
  dropSnapshotsExcept(snapshotIds: readonly string[]): void { for (const id of this.snapshots.keys()) if (!snapshotIds.includes(id)) this.snapshots.delete(id); }
}
