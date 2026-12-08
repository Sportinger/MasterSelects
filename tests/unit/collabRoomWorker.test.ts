// @vitest-environment node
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
beforeAll(async () => {
  // The real door and the real Durable Object; only the login is replaced by a header.
  const entry = `export { CollabRoom } from './workers/collab-room/src/index.ts'; import { onRequest } from './functions/api/collab/rooms/[id].ts';
    export default { fetch(request, env) { const id = request.headers.get('X-Test-User'); return onRequest({ request, env, params: { id: new URL(request.url).pathname.split('/').at(-1) }, data: { user: id ? { id, email: id + '@private.test' } : null } }); } };`;
  const { outputFiles } = await build({ stdin: { contents: entry, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', write: false, target: 'es2022' });
  worker = new Miniflare(convertV4MiniflareOptions({ modules: true, script: outputFiles[0]!.text, compatibilityDate: '2026-03-18', durableObjects: { COLLAB_ROOM: { className: 'CollabRoom', useSQLite: true } }, bindings: { SESSION_SECRET: 'test-only', COLLAB_CLOUD_ROOMS: 'on' } }));
  await worker.ready;
}, 60_000);
afterAll(async () => { await worker?.dispose(); });

const door = (headers: Record<string, string>, method = 'GET') => worker.dispatchFetch(URL_, { method, headers: { Origin: ORIGIN, ...headers } });
async function join(client: CollabClient, user: string | null, protocols: string) {
  const response = await door({ Upgrade: 'websocket', ...(user ? { 'X-Test-User': user } : {}), 'Sec-WebSocket-Protocol': `masterselects-collab, ${protocols}` }), socket = response.webSocket!;
  const seen: RoomServerMessage[] = [], room = new RoomClient(client, () => ({ connect: () => {}, signal: () => {}, close: () => {} }));
  socket.addEventListener('message', event => { const message = JSON.parse(event.data as string) as RoomServerMessage; seen.push(message); room.receive(message); });
  socket.accept(); room.connected(message => socket.send(JSON.stringify(message)));
  return { room, socket, seen, text: () => JSON.stringify(seen) };
}
const until = async (check: () => boolean) => { for (let i = 0; i < 200 && !check(); i++) await new Promise(resolve => setTimeout(resolve, 25)); expect(check()).toBe(true); };
const sha = async (text: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(byte => byte.toString(16).padStart(2, '0')).join('');
const device = (id: string, base = new Map() as ReturnType<typeof timelineProject>) => new CollabClient(id, { sequence: 0, entities: base, outbox: [], nextOrdinal: 1, lineage: base.size ? [{ term: 'origin', at: 0 }] : [] });

it('runs a shared project in the real worker: door, invitation, cloud order, guest', async () => {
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
  const body = { rules: 1, label: 'Try', source: 'user', createdAt: 0, steps: [{ kind: 'create' as const, entity: 'comments/x', type: 'comment', value: { text: 'Hi' } }] };
  guestClient.submit('edit', body, 'edit'); await until(() => guestClient.pending.length === 0); expect(annClient.replica.entities.has('comments/x')).toBe(false);
  guestClient.submit('comment', body, 'comment'); await until(() => annClient.replica.entities.has('comments/x'));
}, 30_000);
