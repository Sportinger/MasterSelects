import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoomServerMessage } from '../../src/collab/room/roomProtocol';
import { decodeLanAccess, encodeLanAccess, type LanAccess } from '../../src/services/collab/lan/lanLine';
import { LanRoom, nearest, type LanRoomState } from '../../src/services/collab/lan/lanRoom';
import { isBrokenInvitation, readInvitation } from '../../src/services/collab/roomSocket';

const ACCESS: LanAccess = { addresses: ['10.0.0.5', '192.168.1.20'], port: 9878, fingerprint: 'AB'.repeat(32), ufrag: 'abcd1234', password: 'p'.repeat(32) };
const ROOM = 'room-0123456789-0123456789', SECRET = 'f'.repeat(48), HIDDEN = '0f3b1c2d-1111-2222-3333-444455556666.local';

/** The helper as the editor sees it. */
const helper = vi.hoisted(() => {
  const listeners = new Set<(message: unknown) => void>(), closed = new Set<() => void>();
  return {
    listeners, closed, closes: 0, sent: [] as { action: string; peer?: number; data?: string }[],
    tell(message: unknown) { for (const listener of [...listeners]) listener(message); },
  };
});
vi.mock('../../src/services/liveStream/helperStreamClient', () => ({
  openHelperStreamConnection: async () => ({
    sendControl: (command: { id: string; action: string }) => {
      if (command.action === 'open') queueMicrotask(() => helper.tell({ id: command.id, ok: true, addresses: ['10.0.0.5', '192.168.1.20'], port: 9878, fingerprint: `sha-256 ${Array(32).fill('AB').join(':')}`, ufrag: 'abcd1234', password: 'p'.repeat(32) }));
      else helper.sent.push(command);
    },
    onMessage: (listener: (message: unknown) => void) => { helper.listeners.add(listener); return () => helper.listeners.delete(listener); },
    onClose: (listener: () => void) => { helper.closed.add(listener); }, close: () => { helper.closes += 1; for (const listener of [...helper.closed]) listener(); },
  }),
}));
const heard = (peer: number): RoomServerMessage[] => helper.sent.filter(command => command.peer === peer && command.data).map(command => JSON.parse(command.data!) as RoomServerMessage);
const say = (peer: number, message: unknown): void => helper.tell({ type: 'lan', event: 'message', peer, data: JSON.stringify(message) });
const join = (deviceId: string) => ({ type: 'join', deviceId, position: { term: null, sequence: 0 }, hosting: null });

/** The room with the computer it runs on. */
async function host(state: LanRoomState | null) {
  let saved = state, access: LanAccess | null = null;
  const room = new LanRoom(ROOM, { load: async () => saved, save: next => { saved = next; }, access: next => { access = next; } }), messages: RoomServerMessage[] = [];
  const line = room.dial({ name: 'Main', secret: 'a'.repeat(48), invite: null });
  line.onmessage = event => { messages.push(JSON.parse(event.data as string) as RoomServerMessage); };
  await new Promise<void>(resolve => { line.onopen = resolve; });
  line.send(JSON.stringify(join('main')));
  await vi.waitFor(() => expect(access).toEqual(ACCESS));
  return { room, line, messages, saved: () => saved };
}

describe('room in the local network', () => {
  beforeEach(() => { helper.listeners.clear(); helper.closed.clear(); helper.sent.length = 0; });

  it('carries the way to the main computer in the link', () => {
    expect(decodeLanAccess(encodeLanAccess(ACCESS))).toEqual(ACCESS);
    expect(readInvitation(`https://example.com/editor#join=${ROOM}.${SECRET}.${encodeLanAccess(ACCESS)}`)).toEqual({ roomId: ROOM, secret: SECRET, lan: ACCESS });
    expect(readInvitation(`https://example.com/editor#join=${ROOM}.${SECRET}.${'k'.repeat(43)}`)).toEqual({ roomId: ROOM, secret: SECRET, key: 'k'.repeat(43) });
    expect(readInvitation(`https://example.com/editor#join=${ROOM}.${SECRET}`)).toBeNull();
    for (const broken of ['?join', `?join#join=${ROOM}.${SECRET}.${'k'.repeat(40)}`, `#join=${ROOM}`]) expect(isBrokenInvitation(`https://example.com/editor${broken}`)).toBe(true);
    for (const fine of ['', '?joined=1', `?join#join=${ROOM}.${SECRET}.${'k'.repeat(43)}`]) expect(isBrokenInvitation(`https://example.com/editor${fine}`)).toBe(false);
    expect(readInvitation(`https://example.com/editor#join=${ROOM}.${SECRET}.broken`)).toBeNull();
  });

  it('admits only invited devices, also for editing without an account, and knows them after a restart', async () => {
    const first = await host(null), hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(SECRET)))].map(byte => byte.toString(16).padStart(2, '0')).join('');
    first.line.send(JSON.stringify({ type: 'manage', message: { type: 'invite-create', invite: { inviteId: 'i', secretHash: hash, role: 'edit', expiresAt: Date.now() + 1e6, usesLeft: 5 } } }));
    await vi.waitFor(() => expect(first.saved()?.invites).toHaveLength(1));
    helper.tell({ type: 'lan', event: 'open', peer: 1, address: '192.168.1.40' }); say(1, { name: 'Stranger', secret: 'b'.repeat(48), invite: null });
    await vi.waitFor(() => expect(heard(1)).toEqual([{ type: 'refused', code: 'membership' }]));
    // Greeting and first message arrive together.
    helper.tell({ type: 'lan', event: 'open', peer: 2, address: '192.168.1.41' }); say(2, { name: 'Tablet', secret: 'c'.repeat(48), invite: SECRET }); say(2, join('tablet'));
    await vi.waitFor(() => expect(heard(2).find(message => message.type === 'room')).toMatchObject({ member: { name: 'Tablet', role: 'edit' } }));
    first.room.close(); helper.listeners.clear(); helper.sent.length = 0;

    const second = await host(first.saved());
    helper.tell({ type: 'lan', event: 'open', peer: 3, address: '192.168.1.41' }); say(3, { name: 'Tablet', secret: 'c'.repeat(48), invite: null }); say(3, join('tablet'));
    await vi.waitFor(() => expect(heard(3).find(message => message.type === 'room')).toMatchObject({ member: { role: 'edit' }, peers: [{ deviceId: 'main' }, { deviceId: 'tablet' }] }));
    // Browsers hide their address; each side gets the one that works in its network.
    say(3, { type: 'signal', to: 'main', data: { offer: `candidate ${HIDDEN} 5000` } });
    await vi.waitFor(() => expect(second.messages.find(message => message.type === 'signal')).toMatchObject({ data: { offer: 'candidate 192.168.1.41 5000' } }));
    second.line.send(JSON.stringify({ type: 'signal', to: 'tablet', data: { answer: `candidate ${HIDDEN} 6000` } }));
    await vi.waitFor(() => expect(heard(3).find(message => message.type === 'signal')).toMatchObject({ data: { answer: 'candidate 192.168.1.20 6000' } }));
  });

  it('closes to the network when asked and stays closed after a restart', async () => {
    const { room, saved } = await host(null), closes = helper.closes;
    room.setPaused(true); expect(helper.closes).toBe(closes + 1); expect(saved()?.paused).toBe(true); room.close();
    const states: [boolean, boolean][] = [], again = new LanRoom(ROOM, { load: async () => saved(), save: () => {}, access: (access, paused) => { states.push([access !== null, paused]); } });
    await vi.waitFor(() => expect(states).toEqual([[false, true]]));
    again.setPaused(false); await vi.waitFor(() => expect(states.at(-1)).toEqual([true, false])); again.close();
  });

  it('picks the own address in the network of the other device', () => { expect(nearest(ACCESS.addresses, '192.168.1.41')).toBe('192.168.1.20'); });
});
