// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { COLLAB_RULES_VERSION, type CollabServerMessage, type OperationBody } from '../../src/collab/protocol';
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
    cluster.sequencer.receive(link, { type: 'hello', protocol: 1, rules: COLLAB_RULES_VERSION, deviceId: ed.deviceId, since: 0 });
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
