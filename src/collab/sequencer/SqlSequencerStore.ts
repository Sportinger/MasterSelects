import type { CollabInvite, CollabMember, SequencedOperation, SnapshotChunk } from '../protocol';
import type { DeviceState, RoomState, SequencerStore } from './Sequencer';

/** The part of a SQLite database this store needs; a Durable Object provides it. */
export interface SqlDatabase {
  exec(query: string, ...values: (string | number)[]): Record<string, unknown>[];
  transact<T>(action: () => T): T;
}
/** SQLite rows hold at most 2 MB, so long payloads are stored in parts. */
const PART_CHARS = 500_000;

/** Room data in SQLite, for a room that is always reachable. */
export class SqlSequencerStore implements SequencerStore {
  private readonly db: SqlDatabase;
  constructor(db: SqlDatabase) {
    this.db = db;
    db.exec('CREATE TABLE IF NOT EXISTS room (id INTEGER PRIMARY KEY, value TEXT NOT NULL)');
    db.exec('CREATE TABLE IF NOT EXISTS device (id TEXT PRIMARY KEY, value TEXT NOT NULL)');
    db.exec('CREATE TABLE IF NOT EXISTS member (id TEXT PRIMARY KEY, value TEXT NOT NULL)');
    db.exec('CREATE TABLE IF NOT EXISTS invite (id TEXT PRIMARY KEY, value TEXT NOT NULL)');
    db.exec(
      'CREATE TABLE IF NOT EXISTS operation (sequence INTEGER, part INTEGER, length INTEGER NOT NULL, meta TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY (sequence, part))',
    );
    db.exec('CREATE TABLE IF NOT EXISTS snapshot (id TEXT, idx INTEGER, value TEXT NOT NULL, PRIMARY KEY (id, idx))');
  }
  transact<T>(action: () => T): T {
    return this.db.transact(action);
  }
  private one<T>(query: string, ...values: (string | number)[]): T | null {
    const [row] = this.db.exec(query, ...values);
    return row ? (JSON.parse(row.value as string) as T) : null;
  }
  private all<T>(query: string): T[] {
    return this.db.exec(query).map(row => JSON.parse(row.value as string) as T);
  }
  room(): RoomState | null {
    return this.one('SELECT value FROM room WHERE id = 1');
  }
  saveRoom(room: RoomState): void {
    this.db.exec('INSERT OR REPLACE INTO room VALUES (1, ?)', JSON.stringify(room));
  }
  device(deviceId: string): DeviceState | null {
    return this.one('SELECT value FROM device WHERE id = ?', deviceId);
  }
  saveDevice(deviceId: string, device: DeviceState): void {
    this.db.exec('INSERT OR REPLACE INTO device VALUES (?, ?)', deviceId, JSON.stringify(device));
  }
  append({ payload, ...meta }: SequencedOperation): void {
    for (let part = 0; part === 0 || part * PART_CHARS < payload.length; part++) {
      this.db.exec(
        'INSERT INTO operation VALUES (?, ?, ?, ?, ?)',
        meta.sequence,
        part,
        payload.length,
        part ? '' : JSON.stringify(meta),
        payload.slice(part * PART_CHARS, (part + 1) * PART_CHARS),
      );
    }
  }
  operations(since: number, maxChars: number): SequencedOperation[] {
    const result: SequencedOperation[] = [];
    let chars = 0;
    for (const row of this.db.exec(
      'SELECT sequence, length FROM operation WHERE sequence > ? AND part = 0 ORDER BY sequence LIMIT 1000',
      since,
    )) {
      if (result.length && chars + (row.length as number) > maxChars) break;
      const parts = this.db.exec(
        'SELECT meta, payload FROM operation WHERE sequence = ? ORDER BY part',
        row.sequence as number,
      );
      result.push({
        ...(JSON.parse(parts[0]!.meta as string) as Omit<SequencedOperation, 'payload'>),
        payload: parts.map(part => part.payload as string).join(''),
      });
      chars += row.length as number;
    }
    return result;
  }
  dropThrough(sequence: number): void {
    this.db.exec('DELETE FROM operation WHERE sequence <= ?', sequence);
  }
  members(): CollabMember[] {
    return this.all('SELECT value FROM member ORDER BY rowid');
  }
  saveMember(member: CollabMember): void {
    this.db.exec(
      'INSERT INTO member VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET value = excluded.value',
      member.memberId,
      JSON.stringify(member),
    );
  }
  removeMember(memberId: string): void {
    this.db.exec('DELETE FROM member WHERE id = ?', memberId);
  }
  invites(): CollabInvite[] {
    return this.all('SELECT value FROM invite ORDER BY rowid');
  }
  saveInvite(invite: CollabInvite): void {
    this.db.exec(
      'INSERT INTO invite VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET value = excluded.value',
      invite.inviteId,
      JSON.stringify(invite),
    );
  }
  removeInvite(inviteId: string): void {
    this.db.exec('DELETE FROM invite WHERE id = ?', inviteId);
  }
  saveSnapshotChunk(chunk: SnapshotChunk): void {
    this.db.exec(
      'INSERT OR REPLACE INTO snapshot VALUES (?, ?, ?)',
      chunk.snapshotId,
      chunk.index,
      JSON.stringify(chunk),
    );
  }
  snapshotChunk(snapshotId: string, index: number): SnapshotChunk | null {
    return this.one('SELECT value FROM snapshot WHERE id = ? AND idx = ?', snapshotId, index);
  }
  snapshotChunkCount(snapshotId: string): number {
    return this.db.exec('SELECT COUNT(*) AS count FROM snapshot WHERE id = ?', snapshotId)[0]!.count as number;
  }
  dropSnapshotsExcept(snapshotIds: readonly string[]): void {
    this.db.exec(
      `DELETE FROM snapshot WHERE id NOT IN (${snapshotIds.map(() => '?').join(', ') || "''"})`,
      ...snapshotIds,
    );
  }
}
