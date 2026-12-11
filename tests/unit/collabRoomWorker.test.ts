// @vitest-environment node
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { build } from 'esbuild';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { CollabClient } from '../../src/collab/client/CollabClient';
import { RoomClient } from '../../src/collab/room/RoomClient';
import { ROOM_HOST, type RoomServerMessage } from '../../src/collab/room/roomProtocol';
import { contentHash } from '../helpers/collab/collabCluster';
import { timelineProject } from '../helpers/collab/timelineFixture';

const ROOM = 'room-0123456789-abcdefgh', ORIGIN = 'https://editor.test', URL_ = `${ORIGIN}/api/collab/rooms/${ROOM}`;
let worker: Miniflare;
const asked: { authorization?: string; body: string }[] = [];
const turn = createServer((request, response) => { let body = ''; request.on('data', part => { body += part; }).on('end', () => { asked.push({ authorization: request.headers.authorization, body }); response.setHeader('Content-Type', 'application/json'); response.end(JSON.stringify({ iceServers: { urls: ['turn:relay.test'], username: 'u', credential: 'short-lived' } })); }); });
beforeAll(async () => {
  await new Promise<void>(resolve => { turn.listen(0, '127.0.0.1', resolve); });
  // The real door and the real Durable Object; only the login is replaced by a header.
  const entry = `export { CollabRoom, RelayUsage } from './workers/collab-room/src/index.ts'; import { onRequest } from './functions/api/collab/rooms/[id].ts';
    export default { fetch(request, env) { const id = request.headers.get('X-Test-User'); return onRequest({ request, env, params: { id: new URL(request.url).pathname.split('/').at(-1) }, data: { user: id ? { id, email: id + '@private.test' } : null }, waitUntil() {} }); } };`;
  const { outputFiles } = await build({ stdin: { contents: entry, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', write: false, target: 'es2022' });
  worker = new Miniflare(convertV4MiniflareOptions({ modules: true, script: outputFiles[0]!.text, compatibilityDate: '2026-03-18', durableObjects: { COLLAB_ROOM: { className: 'CollabRoom', useSQLite: true }, COLLAB_RELAY_USAGE: { className: 'RelayUsage', useSQLite: true } }, bindings: { SESSION_SECRET: 'test-only', COLLAB_SHARING: 'on', COLLAB_FEATURES: 'review', COLLAB_CLOUD_ROOMS: 'on', TURN_KEY_ID: 'key', TURN_KEY_TOKEN: 'turn-secret', TURN_API_ORIGIN: `http://127.0.0.1:${(turn.address() as AddressInfo).port}`, RELAY_ROOM_LIMIT_MB: '1' } }));
  await worker.ready;
}, 60_000);
afterAll(async () => { await worker?.dispose(); turn.close(); });

const door = (headers: Record<string, string>, method = 'GET') => worker.dispatchFetch(URL_, { method, headers: { Origin: ORIGIN, 'X-Collab-Hello': 'masterselects-collab-2', ...headers } });
async function join(client: CollabClient, user: string | null, protocols: string) {
  const response = await door({ Upgrade: 'websocket', ...(user ? { 'X-Test-User': user } : {}), 'Sec-WebSocket-Protocol': `masterselects-collab-2, ${protocols}` }), socket = response.webSocket!;
  const seen: RoomServerMessage[] = [], room = new RoomClient(client, () => ({ connect: () => {}, signal: () => {}, close: () => {} }));
  socket.addEventListener('message', event => { const message = JSON.parse(event.data as string) as RoomServerMessage; seen.push(message); room.receive(message); });
  socket.accept(); room.connected(message => socket.send(JSON.stringify(message)));
  return { room, socket, seen, text: () => JSON.stringify(seen) };
}
const until = async (check: () => boolean) => { for (let i = 0; i < 200 && !check(); i++) await new Promise(resolve => setTimeout(resolve, 25)); expect(check()).toBe(true); };
const sha = async (text: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(byte => byte.toString(16).padStart(2, '0')).join('');
const device = (id: string, base = new Map() as ReturnType<typeof timelineProject>) => new CollabClient(id, { sequence: 0, entities: base, outbox: [], nextOrdinal: 1, lineage: base.size ? [{ term: 'origin', at: 0 }] : [] });

it('runs a shared project in the real worker: door, invitation, cloud order, guest', async () => {
  // An editor from before encryption would send readable edits.
  expect((await door({ 'X-Test-User': 'ann', 'X-Collab-Hello': 'masterselects-collab' }, 'POST')).status).toBe(426);
  expect((await door({}, 'POST')).status).toBe(401);
  expect((await door({ 'X-Test-User': 'ann', Origin: 'https://evil.test' }, 'POST')).status).toBe(403);
  expect((await door({ 'X-Test-User': 'ann' }, 'POST')).status).toBe(201); expect((await door({ 'X-Test-User': 'eve' }, 'POST')).status).toBe(409);
  const annClient = device('A', timelineProject([['a', 'v1', 0, 5]])), ann = await join(annClient, 'ann', 'name.QW5u');
  await until(() => ann.room.hosting);
  ann.room.setMode('room'); await until(() => ann.room.getView().host === ROOM_HOST && annClient.getStatus().state === 'live');
  ann.room.manage({ type: 'invite-create', invite: { inviteId: 'i', secretHash: await sha('link-secret'), role: 'comment', expiresAt: Date.now() + 60_000, usesLeft: 1 } });
  await until(() => ann.room.getView().invites.length === 1);

  const stranger = await join(device('S'), 'eve', 'name.RXZl'); await until(() => stranger.text().includes('"refused"'));
  const guestSecret = 'g'.repeat(40), guestClient = device('G'), guest = await join(guestClient, null, `invite.link-secret, guest.${guestSecret}, name.R2FzdA`);
  await until(() => guestClient.getStatus().state === 'live');
  expect(await contentHash(guestClient.replica.entities)).toBe(await contentHash(annClient.replica.entities));
  expect(guest.room.getView().members.map(member => [member.name, member.role])).toEqual([['Ann', 'manage'], ['Gast', 'comment']]);
  expect(guest.text()).not.toContain('private.test'); expect(guest.text()).not.toContain('"ann"');
  const entity = `comments/${encodeURIComponent(guestClient.member!.memberId)}/x`;
  const body = { rules: 1, label: 'Try', source: 'user', createdAt: 0, steps: [{ kind: 'create' as const, entity, type: 'comment', value: { text: 'Hi' } }] };
  guestClient.submit('edit', body, 'edit'); await until(() => guestClient.pending.length === 0); expect(annClient.replica.entities.has(entity)).toBe(false);
  guestClient.submit('comment', body, 'comment'); await until(() => annClient.replica.entities.has(entity));
  // Relay: only short-lived credentials reach a device, strangers get none, and everyone hears when the limit is reached.
  expect(ann.seen[0]).toMatchObject({ type: 'ice', relay: 'available' }); expect(ann.text()).toContain('short-lived'); expect(ann.text()).not.toContain('turn-secret');
  expect(asked[0]!.authorization).toBe('Bearer turn-secret'); expect(stranger.text()).not.toContain('"ice"');
  ann.room.relayUsed(1_500_000); await until(() => guest.room.getView().relay === 'limit' && ann.room.getView().relay === 'limit');
  const usage = await worker.getDurableObjectNamespace('COLLAB_RELAY_USAGE'), report = await (await usage.get(usage.idFromName('all')).fetch('https://relay/')).json();
  expect(report).toMatchObject({ months: [{ bytes: 1_500_000, rooms: 1 }] });
}, 30_000);

it('tells the cloud storage measurement its stored bytes, and only through the binding', async () => {
  const { measureRoomBytes } = await import('../../functions/lib/cloudStorage');
  const rooms = await worker.getDurableObjectNamespace('COLLAB_ROOM');
  const bytes = await measureRoomBytes({ COLLAB_ROOM: rooms as never }, ROOM);
  // The room of the test above holds a project, so its SQLite database is not empty.
  expect(bytes).toBeGreaterThan(0);
  // Through the public door the header is not passed on: no size answer for people.
  const response = await door({ 'X-Test-User': 'ann', 'X-Collab-Internal': 'size' });
  expect(response.status).toBe(426);
  expect(await response.text()).not.toContain('"bytes"');
});
