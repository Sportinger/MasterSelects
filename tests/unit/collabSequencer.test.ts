// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { COLLAB_RULES_VERSION, type CollabServerMessage, type OperationBody } from '../../src/collab/protocol';
import { MemorySequencerStore } from '../../src/collab/sequencer/MemorySequencerStore';
import { Sequencer } from '../../src/collab/sequencer/Sequencer';
import { CollabCluster, contentHash } from '../helpers/collab/collabCluster';
import { SimulatedNetwork, seededRandom } from '../helpers/collab/simulatedNetwork';
import { Draft, clipKey, fieldOf, timelineProject } from '../helpers/collab/timelineFixture';

function setup() {
  const network = new SimulatedNetwork(seededRandom(3), { minDelay: 1, maxDelay: 1, reorder: false, duplicate: 0 });
  return { network, cluster: new CollabCluster(network, timelineProject([['b', 'v1', 0, 5]])) };
}
const paint = (entities: ReadonlyMap<string, never> | Parameters<typeof fieldOf>[0], color: string) => new Draft(entities as Parameters<typeof fieldOf>[0]).patch('b', { color }).changes;
const comment = (entity: string): OperationBody => ({ rules: COLLAB_RULES_VERSION, label: 'Comment', source: 'user', createdAt: 0, steps: [{ kind: 'create', entity, type: 'comment', value: { text: 'Hi' } }] });
const identity = (memberId: string) => ({ memberId, name: memberId, kind: 'person' as const });

describe('sequencer rights', () => {
  it('refuses edits of viewers and takes them back on their device', () => {
    const { network, cluster } = setup(), viewer = cluster.addDevice('vera', 'view'), editor = cluster.addDevice('ed'); network.settle();
    viewer.edit('paint', paint(viewer.entities, 'red')); expect(fieldOf(viewer.entities, 'b', 'color')).toBe('red');
    network.settle();
    expect(viewer.refused).toHaveLength(1); expect(fieldOf(viewer.entities, 'b', 'color')).toBe('none');
    expect(editor.confirmed).toHaveLength(0); expect(viewer.client.pending).toHaveLength(0);
  });
  it('lets the comment role write comments and nothing else, even when a client lies about the scope', () => {
    const { network, cluster } = setup(), reviewer = cluster.addDevice('rita', 'comment'), editor = cluster.addDevice('ed'); network.settle();
    reviewer.submit(comment('comments/project/1'), 'comment');
    reviewer.submit({ ...comment('x'), steps: [{ kind: 'set', entity: clipKey('b'), path: ['color'], seen: { value: 'none' }, value: 'red' }] }, 'comment');
    network.settle();
    expect(editor.confirmed.map(operation => operation.outcome.status)).toEqual(['applied', 'rejected']);
    expect(fieldOf(editor.entities, 'b', 'color')).toBe('none');
    expect(reviewer.client.replica.digest()).toBe(editor.client.replica.digest());
  });
  it('admits invited people once per use, only before expiry and with the invited role', () => {
    const { network, cluster } = setup(), owner = cluster.addDevice('owner'); network.settle();
    owner.client.manage({ type: 'invite-create', invite: { inviteId: 'i', secretHash: 'hash', role: 'edit', expiresAt: 1000, usesLeft: 1 } }); network.settle();
    expect(cluster.sequencer.redeem(identity('x'), 'wrong')).toBeNull();
    expect(cluster.sequencer.redeem(identity('x'), 'hash')).toMatchObject({ role: 'edit' });
    expect(cluster.sequencer.redeem(identity('y'), 'hash')).toBeNull();
    owner.client.manage({ type: 'invite-create', invite: { inviteId: 'j', secretHash: 'late', role: 'edit', expiresAt: 1000, usesLeft: 9 } }); network.settle(); network.advance(2000);
    expect(cluster.sequencer.redeem(identity('y'), 'late')).toBeNull();
  });
  it('lets only managers manage, removes members at once and keeps the last manager', () => {
    const { network, cluster } = setup(), owner = cluster.addDevice('owner'), ed = cluster.addDevice('ed'); network.settle();
    ed.client.manage({ type: 'member-role', memberId: 'ed', role: 'manage' }); network.settle();
    expect(cluster.sequencer.member('ed')?.role).toBe('edit');
    owner.client.manage({ type: 'member-role', memberId: 'owner', role: null });
    owner.client.manage({ type: 'member-role', memberId: 'ed', role: null }); network.settle();
    expect(cluster.sequencer.member('owner')?.role).toBe('manage'); expect(cluster.sequencer.member('ed')).toBeNull();
    expect(ed.online).toBe(false);
  });
  it('does not let one member act as the device of another', () => {
    const { network, cluster } = setup(), ed = cluster.addDevice('ed'); network.settle();
    cluster.store.saveMember({ ...identity('eve'), role: 'edit' });
    const seen: CollabServerMessage[] = [], link = { send: (message: CollabServerMessage) => { seen.push(message); }, close: () => {} };
    cluster.sequencer.connect(link, 'eve');
    cluster.sequencer.receive(link, { type: 'hello', protocol: 1, rules: COLLAB_RULES_VERSION, deviceId: ed.deviceId, since: 0, lineage: [] });
    expect(seen).toEqual([{ type: 'denied', code: 'device' }]);
  });
  it('turns away clients with other rules instead of letting them drift apart', () => {
    const { cluster } = setup(), seen: CollabServerMessage[] = [], link = { send: (message: CollabServerMessage) => { seen.push(message); }, close: () => {} };
    cluster.sequencer.connect(link, 'owner');
    cluster.sequencer.receive(link, { type: 'hello', protocol: 1, rules: COLLAB_RULES_VERSION + 1, deviceId: 'd', since: 0 });
    expect(seen).toEqual([{ type: 'denied', code: 'rules' }]);
  });
});

describe('a crash around an unconfirmed edit', () => {
  it('neither loses the next edit nor repeats one when the last outbox write never reached the disk', () => {
    const { network, cluster } = setup(), ed = cluster.addDevice('ed'); network.settle();
    const add = (id: string) => ed.edit('effect', new Draft(ed.entities).patch('b', { effects: [...fieldOf(ed.entities, 'b', 'effects') as never[], { id }] }).changes);
    add('sent'); network.advance(1.5); // reached the sequencer, the confirmation is still under way
    ed.crash(true); add('offline'); ed.connect(); network.settle();
    expect((fieldOf(ed.entities, 'b', 'effects') as { id: string }[]).map(effect => effect.id).toSorted()).toEqual(['offline', 'sent']);
    add('confirmed'); network.settle(); ed.crash(true); ed.connect(); network.settle(); // confirmed, but the outbox still lists it
    expect(cluster.store.room()!.head).toBe(3); expect(ed.client.pending).toHaveLength(0);
  });
});

describe('joining from a snapshot', () => {
  it('gives an empty device the project without replaying the log, and keeps what it typed meanwhile', async () => {
    const { network, cluster } = setup(), ed = cluster.addDevice('ed'); network.settle();
    for (let i = 0; i < 5; i++) ed.edit('paint', paint(ed.entities, `c${i}`));
    network.settle(); expect(ed.client.offerSnapshot()).toBe(true); network.settle();
    ed.edit('paint', paint(ed.entities, 'after')); network.settle();
    const room = cluster.store.room()!; cluster.store.saveRoom({ ...room, floor: 5 }); cluster.store.dropThrough(5);
    const late = cluster.addDevice('late', 'edit', new Map()); network.settle();
    expect(fieldOf(late.entities, 'b', 'color')).toBe('after'); expect(late.confirmed).toHaveLength(1);
    expect(await contentHash(late.entities)).toBe(await contentHash(ed.entities));
  });
});

describe('another device takes over the order', () => {
  it('keeps every edit, also those only the vanished device had confirmed', async () => {
    for (let seed = 1; seed <= 60; seed++) {
      const random = seededRandom(seed), network = new SimulatedNetwork(random, { minDelay: 5, maxDelay: 300, reorder: true, duplicate: 0.05 }), cluster = new CollabCluster(network, timelineProject([['a', 'v1', 0, 5], ['b', 'v1', 5, 5]]));
      const devices = ['ann', 'ben', 'cleo'].map(name => cluster.addDevice(name)); network.settle();
      const made: string[] = [];
      for (let round = 0; round < 60; round++) {
        const device = devices[Math.floor(random() * 3)]!, id = `fx${round}`, clip = random() < 0.5 ? 'a' : 'b';
        device.edit('effect', new Draft(device.entities).patch(clip, { effects: [...fieldOf(device.entities, clip, 'effects') as never[], { id }] }).changes); made.push(id);
        network.advance(random() * 150);
        const event = random();
        if (event < 0.08) cluster.takeOver(devices[Math.floor(random() * 3)]!); else if (event < 0.14) device.crash();
        for (const other of devices) if (random() < 0.5) other.connect();
      }
      cluster.settle();
      expect(new Set(await cluster.hashes()).size, `seed ${seed}`).toBe(1);
      const effects = ['a', 'b'].flatMap(clip => (fieldOf(devices[0]!.entities, clip, 'effects') as { id: string }[]).map(effect => effect.id));
      expect(effects.toSorted(), `seed ${seed}`).toEqual(made.toSorted());
    }
  });
});

it('does not repeat an edit whose confirmation was lost together with the ordering device', () => {
  const { network, cluster } = setup(), ann = cluster.addDevice('ann'), ben = cluster.addDevice('ben'); network.settle();
  ann.edit('Red', paint(ann.entities, 'red')); network.advance(1); // ordered, but Ann never hears it
  const operation = cluster.store.operations(0, 1e6)[0]!; ann.disconnect();
  ben.client.receive({ type: 'operations', operations: [operation], head: 1 });
  cluster.takeOver(ben); ben.connect(); network.settle();
  ben.edit('Blue', paint(ben.entities, 'blue')); cluster.settle();
  expect(ann.client.pending).toEqual([]); expect(fieldOf(ann.entities, 'b', 'color')).toBe('blue'); expect(fieldOf(ben.entities, 'b', 'color')).toBe('blue');
  expect(cluster.store.operations(0, 1e6)).toHaveLength(1);
});
it('refuses a device that belongs to another shared project', () => {
  const { network, cluster } = setup(), ann = cluster.addDevice('ann'); network.settle(); ann.disconnect();
  cluster.store = new MemorySequencerStore(); cluster.sequencer = new Sequencer(cluster.store); cluster.sequencer.create(identity('ann'), COLLAB_RULES_VERSION);
  const sent: CollabServerMessage[] = [], connection = { send: (message: CollabServerMessage) => { sent.push(message); }, close: () => {} };
  cluster.sequencer.connect(connection, 'ann'); ann.client.connect(message => cluster.sequencer.receive(connection, message));
  expect(sent).toEqual([{ type: 'denied', code: 'room' }]);
});

it('lets a guest without an account comment, but never edit', () => {
  const store = new MemorySequencerStore(), sequencer = new Sequencer(store, () => 0);
  sequencer.create({ memberId: 'owner', name: 'Owner', kind: 'person' }, 1);
  store.saveInvite({ inviteId: 'e', secretHash: 'edit', role: 'edit', expiresAt: 1, usesLeft: 5 }); store.saveInvite({ inviteId: 'c', secretHash: 'comment', role: 'comment', expiresAt: 1, usesLeft: 5 });
  const guest = { memberId: 'g', name: 'Guest', kind: 'person', guest: true } as const;
  expect(sequencer.redeem(guest, 'edit')).toBeNull(); expect(sequencer.redeem(guest, 'comment')?.role).toBe('comment');
});
