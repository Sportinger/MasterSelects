import { Room, type RoomConnection, type RoomRecord, type RoomSession } from '../../../src/collab/room/Room';
import type { RoomClientMessage, RoomIdentity } from '../../../src/collab/room/roomProtocol';
import { SqlSequencerStore } from '../../../src/collab/sequencer/SqlSequencerStore';
import { runCloudStorageCron, type CloudStorageCronEnv } from './cloudStorageCron';
import { iceServers, relayLimitBytes, relayMonth, type RelayEnv } from './relay';

/** The parts of the Durable Object API this worker uses. */
interface RoomSocket { send(data: string): void; close(code: number, reason: string): void; serializeAttachment(value: unknown): void; deserializeAttachment(): unknown }
interface RoomEnv extends RelayEnv { COLLAB_RELAY_USAGE?: { idFromName(name: string): object; get(id: object): { fetch(url: string, init?: RequestInit): Promise<Response> } } }
interface RoomObjectState {
  id: { toString(): string };
  storage: {
    sql: { exec(query: string, ...values: (string | number)[]): { toArray(): Record<string, unknown>[] }; readonly databaseSize?: number };
    transactionSync<T>(action: () => T): T;
    setAlarm(at: number): Promise<void>;
  };
  acceptWebSocket(socket: RoomSocket): void; getWebSockets(): RoomSocket[];
}
declare const WebSocketPair: new () => { 0: RoomSocket; 1: RoomSocket };
/** Workers accept messages up to 32 MB; the largest allowed operation plus its envelope stays below this. */
const MAX_MESSAGE_CHARS = 18 * 1024 * 1024;
const CLOSE_REFUSED = 4403;

export default {
  fetch(): Response { return new Response('Not found', { status: 404 }); },
  /** Daily cloud storage measurement and charge (Cron Trigger and D1 bindings in wrangler.toml), per database whose part `cloud` is on. */
  async scheduled(controller: { scheduledTime: number }, env: CloudStorageCronEnv): Promise<void> { await runCloudStorageCron(controller.scheduledTime, env); },
};

/**
 * One shared project in the cloud. Only the Pages function reaches it, through its binding, and passes on who is
 * connecting. Sockets hibernate, so an idle room costs nothing.
 */
export class CollabRoom {
  private readonly room: Room;
  private readonly state: RoomObjectState;
  private readonly connections = new Map<RoomSocket, RoomConnection>();
  private readonly env: RoomEnv;
  constructor(state: RoomObjectState, env: RoomEnv) {
    this.state = state; this.env = env;
    const { sql } = state.storage;
    sql.exec('CREATE TABLE IF NOT EXISTS directory (id INTEGER PRIMARY KEY, value TEXT NOT NULL)');
    sql.exec('CREATE TABLE IF NOT EXISTS relay (month TEXT PRIMARY KEY, bytes INTEGER NOT NULL)');
    const store = new SqlSequencerStore({ exec: (query, ...values) => sql.exec(query, ...values).toArray(), transact: action => state.storage.transactionSync(action) });
    this.room = new Room({
      read: () => { const [row] = sql.exec('SELECT value FROM directory WHERE id = 1').toArray(); return row ? JSON.parse(row.value as string) as RoomRecord : null; },
      save: record => { sql.exec('INSERT OR REPLACE INTO directory VALUES (1, ?)', JSON.stringify(record)); },
    }, store, at => { void state.storage.setAlarm(at); }, Date.now, next => { setTimeout(next, 0); });
    for (const socket of state.getWebSockets()) { const session = socket.deserializeAttachment() as RoomSession | null; if (session) this.room.restore(this.connection(socket), session); }
  }
  async fetch(request: Request): Promise<Response> {
    // The server's own questions for cloud storage (functions/lib/cloudStorage.ts). Only the Pages function reaches the room,
    // and the request it forwards for people carries no such header.
    const internal = request.headers.get('X-Collab-Internal');
    if (internal) return this.internal(internal, request.headers);
    const identity = JSON.parse(decodeURIComponent(request.headers.get('X-Collab-Identity') ?? 'null')) as RoomIdentity | null;
    if (!identity) return new Response('Forbidden', { status: 403 });
    if (request.method === 'POST') return this.room.create(identity) ? new Response(null, { status: 201 }) : new Response('This room exists already', { status: 409 });
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.state.acceptWebSocket(server);
    // Refused over the open socket: browsers hide the status of a failed upgrade.
    if (!this.room.connect(this.connection(server), identity, request.headers.get('X-Collab-Invite'))) { server.send(JSON.stringify({ type: 'refused', code: 'membership' })); server.close(CLOSE_REFUSED, 'membership'); }
    else await this.sendIce([server]);
    return new Response(null, { status: 101, webSocket: client } as ResponseInit);
  }
  private internal(question: string, headers: Headers): Response {
    if (question === 'size') return Response.json({ bytes: this.state.storage.sql.databaseSize ?? null });
    if (question === 'role') return Response.json({ role: this.room.roleOf(headers.get('X-Collab-Member') ?? '') });
    // The project overview of an account: its role and whether others take part.
    if (question === 'member') return Response.json({ role: this.room.roleOf(headers.get('X-Collab-Member') ?? ''), members: this.room.memberCount() });
    const done = (ok: boolean) => ok ? new Response(null, { status: 204 }) : new Response('No such room', { status: 404 });
    if (question === 'cloud-on' || question === 'cloud-off') return done(this.room.setCloud(question === 'cloud-on'));
    if (question === 'cloud-lock' || question === 'cloud-unlock') return done(this.room.setLocked(question === 'cloud-lock'));
    if (question === 'cloud-delete') return done(this.room.deleteCloud());
    if (question === 'has-content') return Response.json(this.room.contentState());
    return new Response('Unknown question', { status: 400 });
  }
  webSocketMessage(socket: RoomSocket, data: string | ArrayBuffer): void {
    if (typeof data !== 'string' || data.length > MAX_MESSAGE_CHARS) { socket.close(1009, 'size'); return; }
    let message: RoomClientMessage;
    try { message = JSON.parse(data) as RoomClientMessage; } catch { socket.close(1007, 'format'); return; }
    if (message?.type === 'ice-renew') { if (socket.deserializeAttachment()) void this.sendIce([socket]); return; }
    if (message?.type === 'relay-used') { this.countRelay(message.bytes); return; }
    try { this.room.receive(this.connection(socket), message); }
    catch (error) { console.error('Collab room message failed', message?.type, error); socket.close(1011, 'error'); }
  }
  webSocketClose(socket: RoomSocket): void { this.gone(socket); }
  webSocketError(socket: RoomSocket): void { this.gone(socket); }
  alarm(): void { this.room.elect(); }

  private relayBytes(): number { const [row] = this.state.storage.sql.exec('SELECT bytes FROM relay WHERE month = ?', relayMonth()).toArray(); return (row?.bytes as number | undefined) ?? 0; }
  private get label(): string { return this.state.id.toString().slice(0, 16); }
  private async sendIce(sockets: readonly RoomSocket[]): Promise<void> {
    const message = JSON.stringify({ type: 'ice', ...await iceServers(this.env, this.label, this.relayBytes()) });
    for (const socket of sockets) { try { socket.send(message); } catch { /* closed meanwhile */ } }
  }
  /** Devices measure their own share; Cloudflare's analytics of the key stay the exact figure. */
  private countRelay(bytes: unknown): void {
    if (typeof bytes !== 'number' || !Number.isSafeInteger(bytes) || bytes <= 0 || bytes > 1e10) return;
    const before = this.relayBytes(), month = relayMonth(), limit = relayLimitBytes(this.env);
    this.state.storage.sql.exec('INSERT INTO relay VALUES (?, ?) ON CONFLICT (month) DO UPDATE SET bytes = bytes + excluded.bytes', month, bytes);
    const usage = this.env.COLLAB_RELAY_USAGE;
    if (usage) void usage.get(usage.idFromName('all')).fetch('https://collab-relay/', { method: 'POST', body: JSON.stringify({ room: this.label, month, bytes }) }).catch(error => console.error('Relay usage was not recorded', error));
    // Everyone hears at once that the relay ends, instead of a silent stop.
    if (before < limit && before + bytes >= limit) void this.sendIce(this.state.getWebSockets());
  }
  private gone(socket: RoomSocket): void { this.room.disconnect(this.connection(socket)); this.connections.delete(socket); }
  private connection(socket: RoomSocket): RoomConnection {
    let connection = this.connections.get(socket);
    if (!connection) {
      connection = {
        send: message => { try { socket.send(JSON.stringify(message)); } catch { /* closing; its close event follows */ } },
        close: reason => { try { socket.close(CLOSE_REFUSED, reason); } catch { /* closed already */ } },
        remember: session => socket.serializeAttachment(session),
      };
      this.connections.set(socket, connection);
    }
    return connection;
  }
}

/** Relay traffic of all rooms, so it stays visible whether the free relay is affordable. */
export class RelayUsage {
  private readonly sql: RoomObjectState['storage']['sql'];
  constructor(state: RoomObjectState) { this.sql = state.storage.sql; this.sql.exec('CREATE TABLE IF NOT EXISTS usage (month TEXT, room TEXT, bytes INTEGER NOT NULL, PRIMARY KEY (month, room))'); }
  async fetch(request: Request): Promise<Response> {
    if (request.method === 'POST') {
      const { room, month, bytes } = await request.json() as { room: string; month: string; bytes: number };
      this.sql.exec('INSERT INTO usage VALUES (?, ?, ?) ON CONFLICT (month, room) DO UPDATE SET bytes = bytes + excluded.bytes', month, room, bytes);
      return new Response(null, { status: 204 });
    }
    return Response.json({ months: this.sql.exec('SELECT month, SUM(bytes) AS bytes, COUNT(*) AS rooms FROM usage GROUP BY month ORDER BY month DESC LIMIT 12').toArray(),
      rooms: this.sql.exec('SELECT room, bytes FROM usage WHERE month = ? ORDER BY bytes DESC LIMIT 20', relayMonth()).toArray() });
  }
}
