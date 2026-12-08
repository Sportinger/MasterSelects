// @vitest-environment node
import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { SqlSequencerStore, type SqlDatabase } from '../../src/collab/sequencer/SqlSequencerStore';
import { CollabCluster } from '../helpers/collab/collabCluster';
import { SimulatedNetwork, seededRandom } from '../helpers/collab/simulatedNetwork';
import { Draft, fieldOf, timelineProject } from '../helpers/collab/timelineFixture';

function database(): SqlDatabase {
  const db = new DatabaseSync(':memory:');
  return { exec: (query, ...values) => db.prepare(query).all(...values) as Record<string, unknown>[],
    transact: action => { db.exec('BEGIN'); try { const value = action(); db.exec('COMMIT'); return value; } catch (error) { db.exec('ROLLBACK'); throw error; } } };
}
it('orders edits in SQLite, over a restart of the room and with payloads larger than a row', async () => {
  const network = new SimulatedNetwork(seededRandom(1), { minDelay: 1, maxDelay: 20, reorder: true, duplicate: 0.1 }), db = database();
  const cluster = new CollabCluster(network, timelineProject([['a', 'v1', 0, 5]]), new SqlSequencerStore(db));
  const [ann, ben] = [cluster.addDevice('ann'), cluster.addDevice('ben')]; network.settle();
  const long = 'x'.repeat(1_200_000);
  ann!.edit('Name', new Draft(ann!.entities).patch('a', { name: long }).changes); ben!.edit('Colour', new Draft(ben!.entities).patch('a', { color: 'red' }).changes); network.settle();
  cluster.store = new SqlSequencerStore(db); cluster.restartSequencer(); cluster.settle();
  cluster.addDevice('late'); network.settle();
  expect(new Set(await cluster.hashes()).size).toBe(1); expect(fieldOf(cluster.devices[2]!.entities, 'a', 'name')).toBe(long); expect(fieldOf(cluster.devices[2]!.entities, 'a', 'color')).toBe('red');
});
