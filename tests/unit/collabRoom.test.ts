// @vitest-environment node
import { expect, it } from 'vitest';
import { CollabClient, type CollabClientEvents, type CollabClientState } from '../../src/collab/client/CollabClient';
import { aggregateWrites } from '../../src/collab/operations/aggregate';
import { deriveOperation } from '../../src/collab/operations/deriveOperation';
import { HOST_GRACE_MS, Room, type RoomConnection, type RoomRecord } from '../../src/collab/room/Room';
import { RoomClient, type PeerChannel, type PeerEvents } from '../../src/collab/room/RoomClient';
import { createRoomKey, RoomSeal } from '../../src/collab/room/seal';
import { ROOM_HOST, type RoomIdentity, type RoomServerMessage } from '../../src/collab/room/roomProtocol';
import { MemorySequencerStore } from '../../src/collab/sequencer/MemorySequencerStore';
import type { EntityDTO } from '../../src/services/project/repository/contracts';
import { contentHash } from '../helpers/collab/collabCluster';
import { Draft, fieldOf, timelineProject } from '../helpers/collab/timelineFixture';
import { encodeAggregate, entityKey } from '../../src/services/project/repository/domains/jsonBoundary';
import { CLOUD_ROOM_STATE_PARTS } from '../../src/collab/room/roomProtocol';
import { COLLAB_RULES_VERSION, COLLAB_TEXT_RULES_VERSION } from '../../src/collab/protocol';
import { joinWithRules } from '../../src/services/collab/text/collabText';

/** Devices around one room; messages are copied and delivered in order, outside the sender's call. */
class World {
  readonly key = createRoomKey();
  now = 0; readonly queue: (() => void)[] = []; wakeAt = Infinity; readonly timers: (() => void)[] = [];
  private record: RoomRecord | null = null;
  readonly store = new MemorySequencerStore();
  readonly room = new Room({ read: () => this.record, save: record => { this.record = record; } }, this.store, at => { this.wakeAt = at; }, () => this.now);
  readonly lines = new Map<string, PeerEvents>();
  readonly devices: Device[] = [];
  post(action: () => void): void { this.queue.push(action); }
  settle(): void { for (let next = this.queue.shift(); next; next = this.queue.shift()) next(); }
  wait(ms: number): void { this.settle(); this.now += ms; if (this.now >= this.wakeAt) { this.wakeAt = Infinity; this.room.elect(); } this.settle(); for (const timer of this.timers.splice(0)) timer(); this.settle(); }
}
class Device {
  readonly client: CollabClient; readonly room: RoomClient; readonly refused: string[] = [];
  private link: (RoomConnection & { open: boolean }) | null = null;
  readonly channels = new Set<{ open: boolean; ends: [PeerEvents, PeerChannel][] }>();
  private readonly world: World; readonly identity: RoomIdentity;
  constructor(world: World, id: string, identity: RoomIdentity, base: ReadonlyMap<string, EntityDTO>, stored: Partial<CollabClientState> = {}, events: CollabClientEvents = {}) {
    this.world = world; this.identity = identity;
    this.client = new CollabClient(id, { sequence: 0, entities: base, outbox: [], nextOrdinal: 1, lineage: base.size ? [{ term: 'origin', at: 0 }] : [], ...stored }, events);
    this.room = new RoomClient(this.client, events => { world.lines.set(id, events); return { signal: () => {}, close: () => {}, connect: other => world.post(() => this.dial(id, other)) }; }, { seal: new RoomSeal(world.key, id), refused: code => { this.refused.push(code); }, later: action => { world.timers.push(action); } });
    world.devices.push(this);
  }
  private dial(id: string, other: string): void {
    const mine = this.world.lines.get(id), theirs = this.world.lines.get(other);
    if (!mine || !theirs) return;
    const wire = { open: true, ends: [] as [PeerEvents, PeerChannel][] };
    const end = (index: 0 | 1, deviceId: string): PeerChannel => ({ deviceId,
      // Like a data channel, what was sent before closing still arrives.
      send: message => { if (!wire.open) return; const copy = structuredClone(message); this.world.post(() => { const [events, channel] = wire.ends[1 - index]!; events.message(channel, copy); }); },
      close: () => { if (wire.open) { wire.open = false; for (const [events, channel] of wire.ends) this.world.post(() => events.closed(channel)); } } });
    wire.ends = [[mine, end(0, other)], [theirs, end(1, id)]];
    this.channels.add(wire); this.world.devices.find(device => device.client.deviceId === other)!.channels.add(wire);
    theirs.opened(wire.ends[1]![1]); mine.opened(wire.ends[0]![1]);
  }
  join(secretHash: string | null = null): boolean {
    const link: RoomConnection & { open: boolean } = { open: true, close: () => { link.open = false; }, send: message => { const copy = structuredClone(message); this.world.post(() => this.room.receive(copy)); } };
    if (!this.world.room.connect(link, this.identity, secretHash)) return false;
    this.link = link; this.room.connected(message => { const copy = structuredClone(message); this.world.post(() => { if (link.open) this.world.room.receive(link, copy); }); });
    this.world.settle(); return true;
  }
  loseRoom(): void { const { link } = this; this.link = null; if (link) { link.open = false; this.world.room.disconnect(link); } this.room.disconnected(); this.world.settle(); }
  /** The computer is switched off. */
  vanish(): void { const id = this.client.deviceId; this.world.lines.delete(id); this.loseRoom(); for (const wire of this.channels) wire.ends.forEach(([, channel]) => channel.close()); this.world.settle(); }
  paint(color: string): void {
    const { entities } = this.client.replica, after = new Map(entities), writes = [...new Draft(entities).patch('a', { color }).changes].flatMap(([key, value]) => aggregateWrites(entities, key, value));
    for (const write of writes) if (write.after) after.set(write.entityKey, write.after); else after.delete(write.entityKey);
    this.client.submit(crypto.randomUUID(), deriveOperation(writes, after, { label: 'Colour', source: 'user', createdAt: 0 })!.body); this.world.settle();
  }
  get color(): unknown { return fieldOf(this.client.replica.entities, 'a', 'color'); }
}
const person = (memberId: string, more: Partial<RoomIdentity> = {}): RoomIdentity => ({ memberId, name: memberId, kind: 'person', ...more });
function share() {
  const world = new World(), ann = new Device(world, 'A', person('ann', { cloud: true }), timelineProject([['a', 'v1', 0, 5]]));
  world.room.create(ann.identity); ann.join();
  for (const [role, secretHash] of [['edit', 'edit'], ['comment', 'comment']] as const) ann.room.manage({ type: 'invite-create', invite: { inviteId: role, secretHash, role, expiresAt: 1e9, usesLeft: 9 } });
  world.settle();
  const add = (name: string, more?: Partial<RoomIdentity>) => new Device(world, name[0]!.toUpperCase(), person(name, more), new Map());
  return { world, ann, add };
}
const same = async (...devices: Device[]) => expect(new Set(await Promise.all(devices.map(device => contentHash(device.client.replica.entities)))).size).toBe(1);

it('shares a project from the own device: joining brings the state, edits go both ways', async () => {
  const { ann, add } = share(), ben = add('ben');
  expect(ben.join()).toBe(false); expect(ben.join('wrong')).toBe(false); ann.paint('red'); expect(ben.join('edit')).toBe(true);
  expect(ann.room.hosting).toBe(true); expect(ben.color).toBe('red'); ben.paint('blue'); expect(ann.color).toBe('blue'); await same(ann, ben);
});
it('lets another editor continue when the sharing device leaves, never a guest', async () => {
  const { world, ann, add } = share(), guest = add('gast', { guest: true }), ben = add('ben');
  expect(guest.join('edit')).toBe(false); guest.join('comment'); ben.join('edit'); ann.vanish(); ben.paint('green'); expect(ben.client.pending).toHaveLength(1);
  world.wait(HOST_GRACE_MS); expect(ben.room.hosting).toBe(true); expect(ben.client.pending).toHaveLength(0); expect(guest.color).toBe('green'); await same(ben, guest);
});
it('keeps people connected directly when only the room is gone, and one order when it returns', async () => {
  const { world, ann, add } = share(), ben = add('ben'); ben.join('edit'); ann.loseRoom(); ben.loseRoom();
  ben.paint('red'); expect(ann.color).toBe('red'); world.wait(HOST_GRACE_MS);
  ben.join(); ann.paint('offline'); ann.join(); world.wait(HOST_GRACE_MS);
  expect([ann.room.hosting, ben.room.hosting].filter(Boolean)).toHaveLength(1); await same(ann, ben); ben.paint('last'); expect(ann.color).toBe('last');
});
it('moves into the always reachable room and back without losing state or edits', async () => {
  const { world, ann, add } = share(), ben = add('ben'); ben.join('edit'); ben.room.setMode('room'); world.settle(); expect(ann.room.hosting).toBe(true); // Ben does not manage the room
  ann.paint('red'); ann.room.setMode('room'); world.settle(); expect(ann.room.getView().host).toBe(ROOM_HOST); expect(ann.room.hosting).toBe(false);
  ann.vanish(); ben.paint('blue'); expect(ben.client.pending).toHaveLength(0);
  const cleo = add('cleo'); cleo.join('edit'); expect(cleo.color).toBe('blue');
  world.room.create(cleo.identity); const manager = new Device(world, 'A2', ann.identity, new Map()); manager.join(); manager.room.setMode('device'); world.wait(HOST_GRACE_MS);
  cleo.paint('green'); expect(ben.color).toBe('green'); await same(ben, cleo, manager);
});
it('removes a person from every line at once', () => {
  const { world, ann, add } = share(), ben = add('ben'); ben.join('edit'); ann.room.manage({ type: 'member-role', memberId: 'ben', role: null }); world.settle();
  ann.paint('secret'); expect(ben.color).not.toBe('secret'); expect(ben.refused).toContain('membership'); expect(ben.join()).toBe(false);
});
it('forgets someone who looked and did not join, never a person who was a member before', () => {
  const { world, ann, add } = share(), ben = add('ben'), names = () => world.store.members().map(member => member.memberId); ben.join('edit'); ben.vanish();
  const back = add('ben'); back.join('edit'); back.room.withdraw(); world.settle(); expect(names()).toEqual(['ann', 'ben']);
  const cleo = add('cleo'), twice = new Device(world, 'C2', cleo.identity, new Map()); cleo.join('edit'); twice.join('edit'); cleo.room.withdraw(); world.settle(); expect(names()).toContain('cleo');
  const dora = add('dora'); dora.join('edit'); expect(ann.room.getView().members.map(member => member.memberId)).toContain('dora');
  dora.room.withdraw(); world.settle(); expect(ann.room.getView().members.map(member => member.memberId)).toEqual(['ann', 'ben', 'cleo']);
});
it('lets a guest edit where the server allows it, but never manage or order', async () => {
  const { world, ann, add } = share(), gast = add('gast', { guest: true, edits: true });
  ann.room.manage({ type: 'invite-create', invite: { inviteId: 'manage', secretHash: 'manage', role: 'manage', expiresAt: 1e9, usesLeft: 9 } }); world.settle();
  expect(gast.join('manage')).toBe(true); gast.paint('blue'); expect(ann.color).toBe('blue');
  ann.room.manage({ type: 'member-role', memberId: 'gast', role: 'manage' }); world.settle(); expect(world.store.members().find(member => member.guest)?.role).toBe('edit');
  ann.vanish(); world.wait(HOST_GRACE_MS); gast.paint('green'); expect([gast.room.hosting, gast.client.pending.length]).toEqual([false, 1]);
  const again = new Device(world, 'A', ann.identity, ann.client.replica.entities, { lineage: ann.client.order.lineage, sequence: ann.client.replica.sequence }); again.join(); world.wait(1000);
  expect(again.color).toBe('green'); await same(again, gast);
  gast.vanish(); expect(add('x', { memberId: 'gast', guest: true }).join()).toBe(false); // switched off again
});
it('leaves no open link to someone who was removed or may do less now', () => {
  const { world, ann, add } = share(), gast = add('gast', { guest: true, edits: true }); gast.join('edit');
  ann.room.manage({ type: 'member-role', memberId: 'gast', role: 'comment' }); world.settle();
  expect(gast.join('edit')).toBe(true); expect(world.store.members().find(member => member.guest)?.role).toBe('comment'); expect(add('other', { guest: true, edits: true }).join('comment')).toBe(true);
  ann.room.manage({ type: 'member-role', memberId: 'gast', role: null }); world.settle();
  expect(add('new', { guest: true, edits: true }).join('edit')).toBe(false); expect(add('new', { guest: true, edits: true }).join('comment')).toBe(false);
});
it('gives the place of a guest to the account after signing in', async () => {
  const { world, ann, add } = share(), gast = add('gast', { guest: true, edits: true }); gast.join('edit'); gast.paint('red'); const { lineage } = gast.client.order; gast.vanish();
  const account = new Device(world, 'G', person('account', { formerly: 'gast' }), gast.client.replica.entities, { lineage, sequence: gast.client.replica.sequence });
  expect(account.join()).toBe(true); account.paint('blue'); expect(ann.color).toBe('blue'); await same(ann, account);
  expect(world.store.members().map(member => [member.memberId, member.role, member.guest])).toEqual([['ann', 'manage', undefined], ['account', 'edit', undefined]]);
  expect(add('stranger', { formerly: 'ann' }).join()).toBe(false);
});
it('continues at once when the only ordering device reloads, but never from someone who is still joining', () => {
  const { world, ann, add } = share(), joining = add('joe');
  ann.paint('red'); const { lineage } = ann.client.order; ann.vanish();
  joining.join('edit'); world.wait(HOST_GRACE_MS); expect(joining.room.hosting).toBe(false); joining.vanish();
  const again = new Device(world, 'A', ann.identity, ann.client.replica.entities, { lineage, sequence: ann.client.replica.sequence }); again.join(); expect(again.room.hosting).toBe(true);
});
it('does not make the others wait when the ordering device reloads while they stay', async () => {
  const { world, ann, add } = share(), ben = add('ben'); ben.join('edit');
  ann.paint('red'); const { lineage } = ann.client.order, stored = { lineage, sequence: ann.client.replica.sequence };
  ann.vanish(); ben.paint('blue');
  const again = new Device(world, 'A', ann.identity, ann.client.replica.entities, stored); again.join();
  expect([again, ben].filter(device => device.room.hosting)).toHaveLength(1);
  world.wait(1000); expect(again.color).toBe('blue'); await same(again, ben);
});

it('lets the room order edits it cannot read', async () => {
  const { world, ann, add } = share(), bob = add('bob'); bob.join('edit');
  ann.room.setMode('room'); world.settle(); bob.paint('secret-colour'); ann.client.sendPresence({ place: 'secret-place' }); world.settle();
  expect(ann.color).toBe('secret-colour'); await same(ann, bob);
  const operations = world.store.operations(0, Infinity), snapshot = world.store.snapshotChunk(world.store.room()!.snapshot!.snapshotId, 0)!;
  expect(operations).toHaveLength(1);
  expect(JSON.stringify([operations, snapshot])).not.toMatch(/secret|color|clips?\//);
  // Someone who joins later reads the sealed state; a device with another key reads nothing.
  const cleo = add('cleo'); cleo.join('edit'); expect(cleo.color).toBe('secret-colour');
});

it('notices when the room changes or redirects something', () => {
  const key = createRoomKey(), ann = new RoomSeal(key, 'A'), bob = new RoomSeal(key, 'B');
  const sent = ann.outgoing({ type: 'signal', to: 'B', data: { offer: 'fingerprint' } }) as { data: string };
  const arrives = (from: string, data: string): RoomServerMessage => ({ type: 'signal', from, memberId: 'ann', data });
  expect(bob.incoming(arrives('A', sent.data))).toMatchObject({ data: { offer: 'fingerprint' } });
  expect(bob.incoming(arrives('C', sent.data))).toBeNull();
  expect(bob.incoming(arrives('A', `${sent.data.slice(0, 50)}${sent.data[50] === 'x' ? 'y' : 'x'}${sent.data.slice(51)}`))).toBeNull();
  expect(new RoomSeal(createRoomKey(), 'B').incoming(arrives('A', sent.data))).toBeNull();
});
it('moves into the cloud only for a managing person, and without the server flag only once the cloud storage is paid', async () => {
  const world = new World(), ann = new Device(world, 'A', person('ann'), timelineProject([['a', 'v1', 0, 5]]));
  world.room.create(ann.identity); ann.join(); world.settle();
  ann.room.setMode('room'); world.settle();
  expect(ann.refused).toContain('cloud'); expect(ann.room.getView().host).not.toBe(ROOM_HOST);
  expect(world.room.roleOf('ann')).toBe('manage'); expect(world.room.roleOf('nobody')).toBeNull();
  expect(world.room.setCloud(true)).toBe(true);
  ann.paint('red'); ann.room.setMode('room'); world.settle();
  expect(ann.room.getView().host).toBe(ROOM_HOST);
});
it('refuses a project too large for the cloud room before storing any of it, and the devices go on as before', () => {
  const base = timelineProject([['a', 'v1', 0, 5]]);
  // One part is 256K characters of project text.
  const big = 'x'.repeat((CLOUD_ROOM_STATE_PARTS + 1) * 256 * 1024);
  for (const [key, entity] of encodeAggregate(entityKey('media', 'project', 'big'), 'media-aggregate', { id: 'big', name: big })) base.set(key, entity);
  const world = new World(), ann = new Device(world, 'A', person('ann', { cloud: true }), base);
  world.room.create(ann.identity); ann.join(); world.settle();
  ann.room.setMode('room'); world.settle();
  expect(ann.refused).toContain('cloud-too-large');
  expect(ann.room.getView().host).not.toBe(ROOM_HOST); expect(ann.room.hosting).toBe(true);
  expect(world.store.room()?.snapshot ?? null).toBeNull();
  ann.paint('still here'); expect(ann.color).toBe('still here');
});
it('lets devices with and without typing together join rooms of either rules, and an old device loses nothing', async () => {
  class OtherRules extends Error {}
  const open = (rules: number) => {
    const world = new World(), ann = new Device(world, 'A', person('ann'), timelineProject([['a', 'v1', 0, 5]]), { rules });
    world.room.create(ann.identity); ann.join();
    ann.room.manage({ type: 'invite-create', invite: { inviteId: 'once', secretHash: 'once', role: 'edit', expiresAt: 1e9, usesLeft: 1 } });
    world.settle();
    return { world, ann };
  };
  /** One join of the editor: every attempt is a new connection of the same device with the same invitation. */
  const join = (world: World, name: string, preferred: number, known?: number[]) => joinWithRules(preferred, async rules => {
    let denied: string | null = null;
    const device = new Device(world, name[0]!.toUpperCase(), person(name), new Map(), { rules }, {
      status: status => { if (status.state === 'denied') denied ??= status.code; },
    });
    if (!device.join('once')) throw new Error('not let in');
    // Like the join dialog, the first refusal ends the attempt and its connection.
    if (denied) { device.vanish(); throw denied === 'rules' ? new OtherRules() : new Error(denied); }
    return { device };
  }, error => error instanceof OtherRules, known);
  for (const [room, preferred] of [[COLLAB_RULES_VERSION, COLLAB_TEXT_RULES_VERSION], [COLLAB_TEXT_RULES_VERSION, COLLAB_RULES_VERSION]]) {
    const { world, ann } = open(room), { device: ben, rules } = await join(world, 'ben', preferred);
    expect(rules).toBe(room); expect(ben.client.getStatus().state).toBe('live'); await same(ann, ben);
    ben.paint('blue'); expect(ann.color).toBe('blue');
    expect(world.store.invites()).toEqual([]); expect(world.store.members().map(member => member.memberId)).toEqual(['ann', 'ben']);
  }
  // A version from before typing together knows only rules 1: it is turned away and nothing changes on either side.
  const { world, ann } = open(COLLAB_TEXT_RULES_VERSION), before = await contentHash(ann.client.replica.entities);
  await expect(join(world, 'cleo', COLLAB_RULES_VERSION, [COLLAB_RULES_VERSION])).rejects.toBeInstanceOf(OtherRules);
  expect(await contentHash(ann.client.replica.entities)).toBe(before);
  ann.paint('red'); expect(ann.color).toBe('red'); expect(world.devices.at(-1)!.client.replica.entities.size).toBe(0);
});
it('is read-only while the cloud storage is unpaid: edits are refused, nothing is stored, the devices can take over again', async () => {
  const { world, ann, add } = share(), ben = add('ben'); ben.join('edit');
  ann.paint('red'); ann.room.setMode('room'); world.settle(); expect(ann.room.getView().host).toBe(ROOM_HOST);
  const head = world.store.room()!.head;
  expect(world.room.setLocked(true)).toBe(true); world.settle();
  expect(ann.room.getView().locked).toBe(true);
  ben.paint('blue'); world.settle();
  expect(world.store.room()!.head).toBe(head); expect(ben.client.pending).toHaveLength(0); expect(ann.color).toBe('red'); expect(ben.color).toBe('red');
  // Locked: it may not be moved into the cloud again, but back to the devices, where editing goes on.
  ann.room.setMode('device'); world.wait(HOST_GRACE_MS);
  expect(ann.room.getView().host).not.toBe(ROOM_HOST); ben.paint('green'); expect(ann.color).toBe('green');
  ann.room.setMode('room'); world.settle(); expect(ann.refused).toContain('cloud');
  // Paid again: unlocked, the cloud takes it again.
  world.room.setLocked(false); world.settle(); expect(ann.room.getView().locked).toBe(false);
  ann.room.setMode('room'); world.settle(); expect(ann.room.getView().host).toBe(ROOM_HOST);
  ben.paint('after'); expect(ann.color).toBe('after'); await same(ann, ben);
});
it('goes back to the devices by itself when switched off, and notes when a device has all it keeps, but never drops it itself', async () => {
  const { world, ann, add } = share(), ben = add('ben'); ben.join('edit');
  world.room.setCloud(true); ann.paint('red'); ann.room.setMode('room'); world.settle(); ben.paint('blue'); world.settle();
  // Nobody is online when it is switched off: the room keeps the project.
  ann.loseRoom(); ben.loseRoom();
  expect(world.room.setCloud(false)).toBe(true); world.settle();
  expect(world.room.contentState()).toEqual({ content: true, synced: false });
  // A device that has everything comes back: the room notes it and keeps the project until the server removes it.
  ann.join(); world.wait(HOST_GRACE_MS);
  expect(ann.room.getView().host).not.toBe(ROOM_HOST); expect(world.room.contentState()).toEqual({ content: true, synced: true });
  ben.join(); world.wait(HOST_GRACE_MS); ann.paint('later'); expect(ben.color).toBe('later'); await same(ann, ben);
});
it('deletes the project kept in the cloud, while members and the devices\' copies stay', async () => {
  const { world, ann, add } = share(), ben = add('ben'); ben.join('edit');
  world.room.setCloud(true); ann.paint('red'); ann.room.setMode('room'); world.settle(); ann.vanish();
  expect(world.room.deleteCloud()).toBe(true); world.wait(HOST_GRACE_MS);
  expect(world.room.hasContent()).toBe(false); expect(world.room.roleOf('ben')).toBe('edit'); expect(ben.color).toBe('red');
  expect(ben.room.getView().host).not.toBe(ROOM_HOST);
});
it('moves a room to the text rules on the devices and in the cloud, turning every connection away for its rules', () => {
  for (const cloud of [false, true]) {
    const world = new World(), refusals: string[] = [];
    const ann = new Device(world, 'A', person('ann', { cloud: true }), timelineProject([['a', 'v1', 0, 5]]), { rules: COLLAB_RULES_VERSION }, {
      status: status => { if (status.state === 'denied') refusals.push(status.code); },
    });
    world.room.create(ann.identity); ann.join(); world.settle();
    if (cloud) { ann.room.setMode('room'); world.settle(); expect(ann.room.getView().host).toBe(ROOM_HOST); }
    ann.paint('red');
    if (cloud) {
      // While the cloud storage is unpaid the room takes nothing new, also no new rules.
      world.room.setLocked(true); world.settle();
      ann.client.raiseRules(COLLAB_TEXT_RULES_VERSION); world.settle();
      expect(refusals).toEqual([]); expect(world.store.room()!.rules).toBe(COLLAB_RULES_VERSION);
      world.room.setLocked(false); world.settle();
    }
    expect(ann.client.raiseRules(COLLAB_TEXT_RULES_VERSION)).toBe(true); world.settle();
    expect(refusals).toEqual(['rules']);
    // The cloud keeps the new rules with the project it stores.
    if (cloud) expect(world.store.room()!.rules).toBe(COLLAB_TEXT_RULES_VERSION);
    expect(ann.color).toBe('red');
  }
});
