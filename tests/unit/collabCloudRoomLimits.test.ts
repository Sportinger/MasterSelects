// @vitest-environment node
import { expect, it } from 'vitest';
import type { CollabServerMessage, SnapshotChunk } from '../../src/collab/protocol';
import { MemorySequencerStore } from '../../src/collab/sequencer/MemorySequencerStore';
import { Sequencer } from '../../src/collab/sequencer/Sequencer';

const parts = (snapshotId: string, count: number, sequence = 0): SnapshotChunk[] =>
  Array.from({ length: count }, (_, index) => ({ snapshotId, sequence, digest: 'd', index, count, data: `part ${index}` }));
function room(pace?: (next: () => void) => void) {
  const store = new MemorySequencerStore(), sequencer = new Sequencer(store, () => 0, pace);
  sequencer.create({ memberId: 'owner', name: 'Owner', kind: 'person' }, 1);
  return { store, sequencer };
}

it('stores a state it takes over part by part and adopts it only once every part is there', () => {
  const { store, sequencer } = room(), before = store.room()!.snapshot;
  const [first, second, third] = parts('big', 3);
  sequencer.storeIncomingChunk(first!); sequencer.storeIncomingChunk(second!);
  expect(sequencer.adoptSnapshot(1, [], sequencer.members(), first!)).toBe(false);
  expect(store.room()!.snapshot).toEqual(before);
  sequencer.storeIncomingChunk(third!);
  expect(sequencer.adoptSnapshot(1, [], sequencer.members(), first!)).toBe(true);
  expect(store.room()!.snapshot).toEqual({ snapshotId: 'big', sequence: 0 });
  expect(store.snapshotChunkCount('big')).toBe(3);
});

it('sends a large state a few parts at a time when paced, and stops for a device that left or a newer state', () => {
  const waiting: (() => void)[] = [], { sequencer } = room(next => { waiting.push(next); });
  sequencer.takeOver(1, [], sequencer.members(), parts('s', 10));
  const got: number[] = [], connection = { send: (message: CollabServerMessage) => { if (message.type === 'snapshot') got.push(message.chunk.index); }, close: () => {} };
  sequencer.connect(connection, 'owner', 'D');
  sequencer.receive(connection, { type: 'snapshot-get' });
  expect(got).toEqual([0, 1, 2, 3]);
  waiting.shift()!(); expect(got).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  waiting.shift()!(); expect(got).toHaveLength(10); expect(waiting).toHaveLength(0);

  got.length = 0; sequencer.receive(connection, { type: 'snapshot-get' }); expect(got).toHaveLength(4);
  sequencer.takeOver(1, [], sequencer.members(), parts('newer', 2));
  waiting.shift()!(); expect(got).toHaveLength(4); // the newer state is asked for again
  got.length = 0; sequencer.receive(connection, { type: 'snapshot-get' }); expect(got).toEqual([0, 1]);

  sequencer.takeOver(1, [], sequencer.members(), parts('last', 9)); got.length = 0;
  sequencer.receive(connection, { type: 'snapshot-get' }); sequencer.disconnect(connection);
  waiting.shift()!(); expect(got).toHaveLength(4);
});

it('sends everything at once without pacing (devices that order the edits themselves)', () => {
  const { sequencer } = room(), got: number[] = [], connection = { send: (message: CollabServerMessage) => { if (message.type === 'snapshot') got.push(message.chunk.index); }, close: () => {} };
  sequencer.takeOver(1, [], sequencer.members(), parts('s', 10));
  sequencer.connect(connection, 'owner', 'D'); sequencer.receive(connection, { type: 'snapshot-get' });
  expect(got).toHaveLength(10);
});
