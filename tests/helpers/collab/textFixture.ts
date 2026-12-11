import { readAggregate } from '../../../src/collab/operations/aggregate';
import type { OperationOutcome } from '../../../src/collab/operations/applyOperation';
import { COLLAB_TEXT_RULES_VERSION, type TextStep } from '../../../src/collab/protocol';
import { TextSessions } from '../../../src/collab/text/textSessions';
import type { EntityDTO, EntityKey } from '../../../src/services/project/repository/contracts';
import { encodeAggregate } from '../../../src/services/project/repository/domains/jsonBoundary';
import { CollabCluster, type TestDevice } from './collabCluster';
import type { SimulatedNetwork } from './simulatedNetwork';
import { Draft, clipKey, clipValue, timelineProject } from './timelineFixture';

export const TEXT_CLIP = clipKey('t');
export const TEXT_PATH = ['textProperties', 'text'];

/** The clip name the editor makes from a text clip's text (textClipSlice.updateTextProperties). */
export const nameFromText = (text: string): string => text.substring(0, 20) || 'Text';
/** A project with one text clip `t`; `named`: its name follows the text, as in the editor. */
export function textProject(text: string, { named = false } = {}): Map<EntityKey, EntityDTO> {
  const entities = timelineProject([['t', 'v1', 0, 10]]);
  for (const [id, entity] of encodeAggregate(TEXT_CLIP, 'clip-aggregate', clipValue('t', 'v1', 0, 10, { textProperties: { text, fontSize: 40 }, ...(named ? { name: nameFromText(text) } : {}) })))
    entities.set(id, entity);
  return entities;
}
type Fields = Record<string, unknown>;
export const textOf = (device: TestDevice): string => ((readAggregate(device.entities, TEXT_CLIP)?.value as Fields).textProperties as Fields).text as string;
export const nameOf = (device: TestDevice): string => (readAggregate(device.entities, TEXT_CLIP)?.value as Fields).name as string;
export const stateOf = (device: TestDevice): Fields | undefined => ((readAggregate(device.entities, TEXT_CLIP)?.value as Fields).textProperties as Fields).textCrdt as Fields | undefined;

/** A device of a text-rules room with its own text sessions, as the editor wires them. */
export class Typist {
  readonly device: TestDevice;
  readonly sessions: TextSessions;
  readonly logs: string[] = [];
  constructor(device: TestDevice) {
    this.device = device;
    this.sessions = new TextSessions({
      visible: { get: key => this.device.client.replica.entities.get(key) },
      confirmed: () => this.device.client.replica.confirmedEntities(),
      pending: () => this.device.client.pending.map(entry => entry.body),
      submit: (step, label) => { this.device.submit({ rules: COLLAB_TEXT_RULES_VERSION, label, source: 'user', createdAt: 0, steps: [step] }); },
      log: message => { this.logs.push(message); },
    });
  }
  /** The person's finished input: the field now holds `text` (as the text tab commits it). */
  type(text: string): OperationOutcome | null {
    const draft = new Draft(this.device.entities), current = draft.read(TEXT_CLIP)!.value as Fields;
    draft.patch('t', { textProperties: { ...(current.textProperties as Fields), text } });
    return this.device.edit('Text', draft.changes, { text: this.sessions.maker });
  }
  /** Like `type`, and renames the clip from its text the way the editor's text tab does on every input. */
  typeAsEditor(text: string): OperationOutcome | null {
    const draft = new Draft(this.device.entities), current = draft.read(TEXT_CLIP)!.value as Fields;
    draft.patch('t', { textProperties: { ...(current.textProperties as Fields), text }, name: nameFromText(text) });
    return this.device.edit('Update text properties', draft.changes, { text: this.sessions.maker });
  }
  /** Inserts at `at` of what this device shows. */
  insert(at: number, insert: string): void { const text = textOf(this.device); this.type(text.slice(0, at) + insert + text.slice(at)); }
  remove(at: number, count: number): void { const text = textOf(this.device); this.type(text.slice(0, at) + text.slice(at + count)); }
  /** Own text steps the order placed after a snapshot: the editor hands them to the sessions. */
  private seen = 0;
  refresh(): void {
    const fresh = this.device.confirmed.slice(this.seen); this.seen = this.device.confirmed.length;
    const lost = fresh.filter(operation => operation.own && operation.outcome.status === 'applied' && operation.outcome.lost.some(step => step.reason === 'compacted'))
      .flatMap(operation => operation.body!.steps.filter((step): step is TextStep => step.kind === 'text'));
    this.sessions.refresh(lost);
  }
}

export function textCluster(network: SimulatedNetwork, text: string, { named = false, rules = COLLAB_TEXT_RULES_VERSION } = {}): CollabCluster {
  return new CollabCluster(network, textProject(text, { named }), undefined, rules);
}
