import { Room, type RoomConnection, type RoomRecord, type RoomSession } from '../../../src/collab/room/Room';
import type { RoomClientMessage, RoomIdentity } from '../../../src/collab/room/roomProtocol';
import { SqlSequencerStore } from '../../../src/collab/sequencer/SqlSequencerStore';

/** The parts of the Durable Object API this worker uses. */
interface RoomSocket { send(data: string): void; close(code: number, reason: string): void; serializeAttachment(value: unknown): void; deserializeAttachment(): unknown }
interface RoomObjectState {
  storage: { sql: { exec(query: string, ...values: (string | number)[]): { toArray(): Record<string, unknown>[] } }; transactionSync<T>(action: () => T): T; setAlarm(at: number): Promise<void> };
  acceptWebSocket(socket: RoomSocket): void; getWebSockets(): RoomSocket[];
}
declare const WebSocketPair: new () => { 0: RoomSocket; 1: RoomSocket };
/** Workers accept messages up to 32 MB; the largest allowed operation plus its envelope stays below this. */
const MAX_MESSAGE_CHARS = 18 * 1024 * 1024;
const CLOSE_REFUSED = 4403;

export default { fetch(): Response { return new Response('Not found', { status: 404 }); } };

/**
 * One shared project in the cloud. Only the Pages function reaches it, through its binding, and passes on who is
 * connecting. Sockets hibernate, so an idle room costs nothing.
 */
export class CollabRoom {
  private readonly room: Room;
  private readonly state: RoomObjectState;
  private readonly connections = new Map<RoomSocket, RoomConnection>();
  constructor(state: RoomObjectState) {
    this.state = state;
    const { sql } = state.storage;
    sql.exec('CREATE TABLE IF NOT EXISTS directory (id INTEGER PRIMARY KEY, value TEXT NOT NULL)');
    const store = new SqlSequencerStore({ exec: (query, ...values) => sql.exec(query, ...values).toArray(), transact: action => state.storage.transactionSync(action) });
    this.room = new Room({
      read: () => { const [row] = sql.exec('SELECT value FROM directory WHERE id = 1').toArray(); return row ? JSON.parse(row.value as string) as RoomRecord : null; },
      save: record => { sql.exec('INSERT OR REPLACE INTO directory VALUES (1, ?)', JSON.stringify(record)); },
    }, store, at => { void state.storage.setAlarm(at); });
    for (const socket of state.getWebSockets()) { const session = socket.deserializeAttachment() as RoomSession | null; if (session) this.room.restore(this.connection(socket), session); }
  }
  async fetch(request: Request): Promise<Response> {
    const identity = JSON.parse(decodeURIComponent(request.headers.get('X-Collab-Identity') ?? 'null')) as RoomIdentity | null;
    if (!identity) return new Response('Forbidden', { status: 403 });
    if (request.method === 'POST') return this.room.create(identity) ? new Response(null, { status: 201 }) : new Response('This room exists already', { status: 409 });
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.state.acceptWebSocket(server);
    // Refused over the open socket: browsers hide the status of a failed upgrade.
    if (!this.room.connect(this.connection(server), identity, request.headers.get('X-Collab-Invite'))) { server.send(JSON.stringify({ type: 'refused', code: 'membership' })); server.close(CLOSE_REFUSED, 'membership'); }
    return new Response(null, { status: 101, webSocket: client } as ResponseInit);
  }
  webSocketMessage(socket: RoomSocket, data: string | ArrayBuffer): void {
    if (typeof data !== 'string' || data.length > MAX_MESSAGE_CHARS) { socket.close(1009, 'size'); return; }
    let message: RoomClientMessage;
    try { message = JSON.parse(data) as RoomClientMessage; } catch { socket.close(1007, 'format'); return; }
    try { this.room.receive(this.connection(socket), message); }
    catch (error) { console.error('Collab room message failed', message?.type, error); socket.close(1011, 'error'); }
  }
  webSocketClose(socket: RoomSocket): void { this.gone(socket); }
  webSocketError(socket: RoomSocket): void { this.gone(socket); }
  alarm(): void { this.room.elect(); }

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
