import type { JsonValue } from '../../services/project/repository/contracts';
import type { CollabClient, OutboxEntry } from '../client/CollabClient';
import type { EntityWrite } from '../operations/aggregate';
import type { OperationBody } from '../protocol';
import type { TabEntry, TabHubMessage, TabMirrorMessage, TabState } from './tabProtocol';

const KNOWN = 1000;
const plain = ({ body: _body, ...entry }: OutboxEntry): TabEntry => entry;

/** In the writing tab: passes the edits of the other tabs on as edits of this device and keeps their mirrors equal. */
export class TabHub {
  private readonly client: CollabClient;
  private readonly show: (writes: readonly EntityWrite[]) => void;
  private readonly tabs = new Map<string, { send(message: TabHubMessage): void; operations: Set<string> }>();
  private readonly presence = new Map<string, { memberId: string; state: JsonValue }>();
  /** Edits of other tabs that were already taken. */
  private readonly known = new Set<string>();
  private readonly stop: () => void;
  private readonly heard: (id: string, state: JsonValue | null) => void;
  /** `show`: an edit of another tab changed what this tab shows. `heard`: where another tab is. */
  constructor(client: CollabClient, show: (writes: readonly EntityWrite[]) => void, heard: (id: string, state: JsonValue | null) => void = () => {}) {
    this.client = client; this.show = show; this.heard = heard;
    this.stop = client.observe({
      submitted: entry => this.post({ type: 'pending', entry: plain(entry) }),
      sequenced: operations => this.post({ type: 'operations', operations: [...operations], lineage: client.order.lineage }),
      refused: (entry, code) => this.post({ type: 'refused', operationId: entry.operationId, code }),
      reset: () => { for (const id of this.tabs.keys()) this.welcome(id); },
      references: references => this.post({ type: 'references', references }),
      member: member => this.post({ type: 'member', member }),
      presence: (memberId, id, state) => this.relay(memberId, id, state),
    });
  }
  get size(): number { return this.tabs.size; }
  add(id: string, send: (message: TabHubMessage) => void): void { this.tabs.set(id, { send, operations: new Set() }); }
  remove(id: string): void {
    const tab = this.tabs.get(id);
    if (!tab) return;
    this.tabs.delete(id);
    // Nobody else is left to hear what becomes of its edits.
    for (const operationId of tab.operations) this.client.setForeign(operationId, false);
    this.relay(this.client.member?.memberId ?? '', id, null); this.heard(id, null);
  }
  dispose(): void { this.stop(); this.tabs.clear(); }
  receive(id: string, message: TabMirrorMessage): void {
    const tab = this.tabs.get(id);
    if (!tab) return;
    switch (message.type) {
      case 'join':
        for (const entry of message.entries) this.take(tab, entry);
        this.welcome(id); break;
      case 'submit': this.take(tab, message.entry); break;
      case 'references': this.client.takeReferences(message.references); break;
      case 'presence': this.relay(this.client.member?.memberId ?? '', id, message.state); this.heard(id, message.state); break;
    }
  }
  private welcome(id: string): void {
    const tab = this.tabs.get(id)!;
    tab.send({ type: 'state', state: this.state() });
    for (const [other, { memberId, state }] of this.presence) if (other !== id) tab.send({ type: 'presence', memberId, id: other, state });
  }
  /** Where a person is, for all tabs except that one. Also used for the writing tab itself. */
  relay(memberId: string, id: string, state: JsonValue | null): void {
    if (state === null) this.presence.delete(id); else this.presence.set(id, { memberId, state });
    for (const [other, tab] of this.tabs) if (other !== id) tab.send({ type: 'presence', memberId, id, state });
  }
  private take(tab: { operations: Set<string> }, { operationId, payload, scope }: TabEntry): void {
    tab.operations.add(operationId);
    if (this.client.knows(operationId)) { this.client.setForeign(operationId, true); this.known.add(operationId); }
    if (this.known.has(operationId)) return;
    this.known.add(operationId);
    if (this.known.size > KNOWN) this.known.delete(this.known.values().next().value!);
    this.client.setForeign(operationId, true);
    // An edit that does not fit here is passed on all the same: every replica then rejects it, and its tab says so.
    this.client.pass(operationId, JSON.parse(payload) as OperationBody, scope, this.show);
  }
  private state(): TabState {
    const { client } = this, { lineage, devices } = client.order, pending = client.pending.map(plain), open = new Set(pending.map(entry => entry.operationId));
    return { rules: client.rules, deviceId: client.deviceId, member: client.member, lineage, devices, sequence: client.replica.sequence, entities: [...client.replica.confirmedEntities()],
      pending, nextOrdinal: client.upcomingOrdinal, known: [...this.known].filter(id => !open.has(id)) };
  }
  private post(message: TabHubMessage): void { for (const tab of this.tabs.values()) tab.send(message); }
}
