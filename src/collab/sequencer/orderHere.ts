import type { CollabClient } from '../client/CollabClient';
import { COLLAB_RULES_VERSION, type CollabMember } from '../protocol';
import { MemorySequencerStore } from './MemorySequencerStore';
import { Sequencer, type SequencerConnection } from './Sequencer';

/** This device puts the edits in order from now on, starting from its own state, and is its own first member. */
export function orderHere(client: CollabClient, members: readonly CollabMember[], memberId: string): { sequencer: Sequencer; term: string; connect(): void } {
  const store = new MemorySequencerStore(), sequencer = new Sequencer(store);
  sequencer.takeOver(COLLAB_RULES_VERSION, client.order.lineage, members, client.createSnapshot());
  return { sequencer, term: store.room()!.lineage.at(-1)!.term, connect() {
    const connection: SequencerConnection = { send: message => client.receive(message), close: () => {} };
    sequencer.connect(connection, memberId); client.connect(message => sequencer.receive(connection, message));
  } };
}
