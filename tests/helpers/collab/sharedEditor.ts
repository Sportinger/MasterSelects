import { aggregateWrites, type Aggregate } from '../../../src/collab/operations/aggregate';
import type { CollabServerMessage } from '../../../src/collab/protocol';
import type { SequencerConnection } from '../../../src/collab/sequencer/Sequencer';
import { SharedProject, readOutbox, type CollabNotice } from '../../../src/services/collab/SharedProject';
import type { EntityDTO, EntityKey, JsonValue } from '../../../src/services/project/repository/contracts';
import { ProjectTransactionCoordinator, type CoordinatorStorage, type LogicalEntityChange, type LogicalRevision, type TransactionToken } from '../../../src/services/project/repository/transaction/ProjectTransactionCoordinator';
import type { CollabCluster } from './collabCluster';

/** A device with the real transaction coordinator and shared session on an in-memory disk. */
export class SharedEditor {
  readonly notices: CollabNotice[] = [];
  /** What the editor stores would show: fed only by own writes and `project`. */
  readonly shown: Map<EntityKey, EntityDTO>;
  readonly revisions: LogicalRevision[] = [];
  coordinator!: ProjectTransactionCoordinator; shared!: SharedProject;
  private readonly disk = new Map<EntityKey, EntityDTO>();
  private readonly journals = new Map<string, JsonValue>();
  private link: { open: boolean; server: SequencerConnection } | null = null;
  private readonly cluster: CollabCluster; readonly memberId: string; readonly deviceId: string;
  private constructor(cluster: CollabCluster, name: string, base: ReadonlyMap<EntityKey, EntityDTO>) {
    this.cluster = cluster; this.memberId = name; this.deviceId = `editor-${name}`; this.shown = new Map();
    for (const [key, entity] of base) this.disk.set(key, entity);
    if (!cluster.sequencer.member(name)) cluster.store.saveMember({ memberId: name, name, kind: 'person', role: 'edit' });
  }
  static async open(cluster: CollabCluster, name: string, base: ReadonlyMap<EntityKey, EntityDTO>): Promise<SharedEditor> {
    const editor = new SharedEditor(cluster, name, base); await editor.start(); editor.connect(); return editor;
  }
  private async start(): Promise<void> {
    const storage: CoordinatorStorage = {
      publishRevision: async revision => { this.revisions.push(revision); for (const { entityKey, after } of revision.changes) if (after) this.disk.set(entityKey, after); else this.disk.delete(entityKey); },
      publishNavigation: async () => {}, publishMetadata: async () => {}, publishJournal: async (id, value) => { this.journals.set(id, value); },
      loadProjection: async () => new Map(this.disk), getRevision: async () => null, getRedoChild: async () => null, flushViews: async () => {}, assertOwned: () => {},
    };
    this.coordinator = new ProjectTransactionCoordinator('repo', this.deviceId, storage, { canActivate: () => true, activate: async () => {} });
    const last = this.revisions.at(-1), position = last?.shared ?? { sequence: 0, ownOrdinal: 0, lineage: [], devices: [] };
    this.coordinator.restore({ revisionId: last?.revisionId ?? null, generation: 0, entities: new Map(this.disk) }, 0);
    this.shown.clear(); for (const [key, entity] of this.disk) this.shown.set(key, entity);
    const stored = await readOutbox(async id => this.journals.get(id) ?? null, position.ownOrdinal);
    const room = { ...stored, rules: this.cluster.rules };
    this.shared = SharedProject.open(this.coordinator, this.deviceId, position, room, { project: changes => this.show(changes), notice: notice => { this.notices.push(notice); } });
  }
  private show(changes: readonly LogicalEntityChange[]): void { for (const { entityKey, after } of changes) if (after) this.shown.set(entityKey, after); else this.shown.delete(entityKey); }
  get entities(): ReadonlyMap<EntityKey, EntityDTO> { return this.coordinator.getEntities(); }
  connect(): void {
    if (this.link?.open) return;
    const link = { open: true } as { open: boolean; server: SequencerConnection }, { network, sequencer } = this.cluster, { client } = this.shared;
    link.server = { send: (message: CollabServerMessage) => network.send(`${this.deviceId}<`, message, value => client.receive(value), () => link.open), close: () => { link.open = false; } };
    this.link = link; sequencer.connect(link.server, this.memberId);
    client.connect(message => network.send(`${this.deviceId}>`, message, value => sequencer.receive(link.server, value), () => link.open));
  }
  disconnect(): void { if (!this.link) return; this.link.open = false; this.cluster.sequencer.disconnect(this.link.server); this.link = null; this.shared.client.disconnect(); }
  /** Saves, closes and opens the project again. */
  async reopen(): Promise<void> { this.disconnect(); await this.coordinator.flush(this.coordinator.receipt()); await this.start(); }
  begin(label: string, source = 'user'): TransactionToken { return this.coordinator.begin(label, source); }
  write(token: TransactionToken, change: ReadonlyMap<EntityKey, Aggregate | null>): void {
    for (const [key, aggregate] of change) for (const { entityKey, after } of aggregateWrites(this.entities, key, aggregate)) {
      this.coordinator.write(token, entityKey, after); this.show([{ entityKey, before: null, after }]);
    }
  }
  edit(label: string, change: ReadonlyMap<EntityKey, Aggregate | null>, source = 'user'): void {
    const token = this.begin(label, source); this.write(token, change); this.coordinator.commit(token);
  }
}
