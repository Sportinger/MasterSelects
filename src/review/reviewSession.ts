import { CollabClient } from '../collab/client/CollabClient';
import { commentKey } from '../collab/comments/commentKeys';
import { anchorAt, commentOperation, liveSketch, readComments, storedComment, type PlacedComment, type ReviewComment, type Stroke } from '../collab/comments/reviewComments';
import type { CollabMember } from '../collab/protocol';
import { RoomSeal } from '../collab/room/seal';
import { RoomClient, type RoomView } from '../collab/room/RoomClient';
import { PeerLinks } from '../services/collab/peerLinks';
import { PictureLinks, type PictureState } from '../services/collab/pictureLinks';
import { dialRoom, getCollabName, RoomSocket, type Invitation } from '../services/collab/roomSocket';
import type { EntityKey, JsonValue } from '../services/project/repository/contracts';
import { PROJECT_ENTITY_KEY } from '../services/project/repository/domains/projectDomains';
import type { PresenceState } from '../stores/presenceStore';
import { msg } from '../i18n';

/** An editor whose preview can be watched. */
export interface ReviewScreen { deviceId: string; name: string }
export interface ReviewView {
  state: 'connecting' | 'live' | 'offline' | 'refused';
  project: string; member: CollabMember | null; comments: PlacedComment[]; /** Own comments nobody received yet. */ waiting: number;
  screens: ReviewScreen[]; watched: string | null; picture: PictureState | null; /** A comment was not accepted. */ problem: string | null;
}
const READ_MS = 100, SKETCH_MS = 60;

/** Takes part in a shared project with its comments and the live preview, without the editor and without a copy on this device. */
export class ReviewSession {
  view: ReviewView = { state: 'connecting', project: '', member: null, comments: [], waiting: 0, screens: [], watched: null, picture: null, problem: null };
  private readonly listeners = new Set<() => void>();
  private readonly client: CollabClient;
  private readonly room: RoomClient;
  private readonly socket: RoomSocket;
  private links!: PeerLinks;
  private pictures!: PictureLinks;
  private readonly editors = new Map<string, PresenceState>();
  private readonly tab = crypto.randomUUID();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private sketchTimer: ReturnType<typeof setTimeout> | null = null;
  private sketch: Stroke[] = [];
  constructor({ roomId, secret, lan, key }: Invitation) {
    const changed = (): void => { this.timer ??= setTimeout(() => this.read(), READ_MS); };
    this.client = new CollabClient(crypto.randomUUID(), { sequence: 0, entities: new Map(), outbox: [], nextOrdinal: 1 }, {
      status: status => { if (this.view.state !== 'refused') this.show({ state: status.state === 'denied' ? 'refused' : status.state === 'joining' ? 'connecting' : status.state }); if (status.state === 'live') { this.announce(); changed(); } },
      outbox: entries => this.show({ waiting: entries.length }),
      confirmed: operations => { if (operations.some(operation => operation.own && operation.outcome.status === 'rejected')) this.show({ problem: msg('A comment could not be saved.') }); changed(); },
      changed, reset: changed,
      refused: () => { this.show({ problem: msg('You can no longer comment in this project.') }); changed(); },
      presence: (_member, device, state) => this.heard(device, state),
    });
    this.room = new RoomClient(this.client, (events, signal) => {
      this.links = new PeerLinks(events, signal, { used: bytes => this.room.relayUsed(bytes) }); this.pictures = new PictureLinks(signal);
      return { connect: id => this.links.connect(id), close: id => this.links.close(id), signal: (from, data) => { if (PictureLinks.isSignal(data)) this.pictures.signal(from, data); else this.links.signal(from, data); },
        configure: (servers, relay) => { this.links.configure(servers, relay); this.pictures.configure(servers); } };
    }, { visitor: true, ...(key ? { seal: new RoomSeal(key, this.client.deviceId) } : {}), changed: view => this.roomChanged(view), refused: code => { if (code !== 'cloud') this.show({ state: 'refused' }); } });
    this.socket = new RoomSocket(dialRoom(roomId, lan), this.room, secret);
  }
  subscribe = (listener: () => void): () => void => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getView = (): ReviewView => this.view;
  close(): void { for (const timer of [this.timer, this.sketchTimer]) if (timer) clearTimeout(timer); this.pictures.dispose(); this.links.dispose(); this.socket.close(); this.room.close(); }

  watch(device: string): void {
    this.show({ watched: device });
    this.pictures.watch(device, picture => { if (this.view.watched === device) this.show(picture.state === 'ended' ? { picture, watched: null } : { picture }); this.choose(); });
  }
  /** What the watched editor shows now. */
  moment(): { composition: string; time: number } | null { const state = this.view.watched ? this.editors.get(this.view.watched) : undefined; return state?.compositionId ? { composition: state.compositionId, time: state.playhead } : null; }
  /** Lets the editors see the drawing while it is made. */
  draw(strokes: readonly Stroke[]): void { this.sketch = [...strokes]; this.sketchTimer ??= setTimeout(() => { this.sketchTimer = null; this.announce(); }, SKETCH_MS); }
  comment(text: string, strokes: readonly Stroke[], moment: { composition: string; time: number }, replyTo?: PlacedComment): void {
    const id = crypto.randomUUID(), { entities } = this.client.replica, anchor = replyTo ? replyTo.anchor : anchorAt(entities, moment.composition, moment.time);
    this.save(commentKey(this.client.member!.memberId, id), { id, name: getCollabName(), text: text.trim(), createdAt: Date.now(), ...moment, ...(anchor ? { anchor } : {}), ...(strokes.length ? { strokes: [...strokes] } : {}), ...(replyTo ? { replyTo: replyTo.replyTo ?? replyTo.key } : {}) }, 'Comment');
  }
  resolve(comment: PlacedComment, resolved: boolean): void { this.save(comment.key, { ...storedComment(comment), resolved }, resolved ? 'Resolve comment' : 'Reopen comment'); }
  remove(comment: PlacedComment): void { this.save(comment.key, null, 'Delete comment'); }
  mayChange = (comment: PlacedComment): boolean => { const { member } = this.view; return !!member && member.role !== 'view' && (member.role !== 'comment' || comment.member === member.memberId); };

  private save(key: EntityKey, comment: ReviewComment | null, label: string): void {
    const body = commentOperation(this.client.replica.entities, key, comment, label);
    if (!body || !this.client.member) return;
    this.client.submit(crypto.randomUUID(), body, this.client.member.role === 'comment' ? 'comment' : 'edit'); this.read();
  }
  private show(change: Partial<ReviewView>): void { this.view = { ...this.view, ...change }; for (const listener of this.listeners) listener(); }
  private read(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const { entities } = this.client.replica, name = (entities.get(PROJECT_ENTITY_KEY)?.value as { name?: unknown } | undefined)?.name;
    this.show({ comments: readComments(entities), project: typeof name === 'string' ? name : '', member: this.client.member });
  }
  private roomChanged({ online, members, peers }: RoomView): void {
    if (!online) return;
    const own = peers.find(peer => peer.deviceId === this.client.deviceId)?.memberId;
    for (const device of this.editors.keys()) if (!peers.some(peer => peer.deviceId === device)) this.left(device);
    this.show({ member: members.find(member => member.memberId === own) ?? this.view.member }); this.listScreens();
  }
  private heard(device: string, message: JsonValue | null): void {
    // The first tab of a device is the one that sends the picture.
    const state = message && typeof message === 'object' && 'tabs' in message ? Object.values(message.tabs as unknown as Record<string, PresenceState>)[0] : undefined;
    // Other visitors have no composition open.
    if (state?.compositionId) { const known = this.editors.get(device); this.editors.set(device, state); if (!known) { this.announce(); if (this.view.watched === device && this.view.picture?.state === 'unreachable') this.show({ watched: null }); this.listScreens(); } else if (known.compositionId !== state.compositionId) this.show({}); }
    else if (this.editors.has(device)) this.left(device);
  }
  /** Not offered any more before its picture ends, or it would be chosen again at once. */
  private left(device: string): void { this.editors.delete(device); this.listScreens(); this.pictures.gone(device); if (this.view.watched === device) this.show({ watched: null, picture: null }); this.choose(); }
  private listScreens(): void {
    const { members, peers } = this.room.getView();
    this.show({ screens: [...this.editors.keys()].map(deviceId => ({ deviceId, name: members.find(member => member.memberId === peers.find(peer => peer.deviceId === deviceId)?.memberId)?.name ?? '' })) }); this.choose();
  }
  private choose(): void { if (!this.view.watched && this.view.screens[0]) this.watch(this.view.screens[0].deviceId); }
  private announce(): void {
    const state: PresenceState = { id: this.tab, panel: null, object: null, field: null, compositionId: null, playhead: 0, playing: false, clips: [], media: [], pointer: null, drag: [], gesture: null, view: { zoom: 1, scrollX: 0 }, following: null, layout: null,
      sketch: liveSketch(this.sketch), sketchOn: this.moment()?.composition ?? null };
    this.client.sendPresence({ tabs: { [this.tab]: state } } as unknown as JsonValue);
  }
}
