// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { CollabClient } from '../../src/collab/client/CollabClient';
import { deriveOperation } from '../../src/collab/operations/deriveOperation';
import { aggregateWrites, type Aggregate } from '../../src/collab/operations/aggregate';
import { orderHere } from '../../src/collab/sequencer/orderHere';
import { TabHub } from '../../src/collab/tabs/TabHub';
import { TabMirror } from '../../src/collab/tabs/TabMirror';
import type { TabHubMessage, TabMirrorMessage, TabState } from '../../src/collab/tabs/tabProtocol';
import type { EntityDTO, EntityKey } from '../../src/services/project/repository/contracts';
import { GesturePreview } from '../../src/services/collab/gesturePreview';
import { contentHash } from '../helpers/collab/collabCluster';
import { seededRandom } from '../helpers/collab/simulatedNetwork';
import { Draft, brokenRules, fieldOf, timelineProject } from '../helpers/collab/timelineFixture';

const base = timelineProject([['a', 'v1', 0, 5], ['b', 'v1', 5, 5], ['c', 'v1', 10, 5]]);
const member = { memberId: 'local', name: 'You', kind: 'person', role: 'manage' } as const;
const copy = <T>(value: T): T => structuredClone(value);
function body(entities: ReadonlyMap<EntityKey, EntityDTO>, change: ReadonlyMap<EntityKey, Aggregate | null>, label = 'Edit') {
  const after = new Map(entities), changes = [...change].flatMap(([key, aggregate]) => aggregateWrites(entities, key, aggregate));
  for (const write of changes) if (write.after) after.set(write.entityKey, write.after); else after.delete(write.entityKey);
  return deriveOperation(changes, after, { label, source: 'user', createdAt: 1 })!.body;
}
/** One writing tab and its followers; every direction delivers in order, whenever `run` picks it. */
class Browser {
  client: CollabClient; hub: TabHub;
  readonly tabs = new Map<string, TabMirror>();
  readonly lines = new Map<string, (() => void)[]>();
  constructor(client = new CollabClient('device', { sequence: 0, entities: base, outbox: [], nextOrdinal: 1, lineage: [{ term: 't', at: 0 }] })) { this.client = client; this.hub = new TabHub(client, () => {}); }
  order(): void { orderHere(this.client, [member], 'local').connect(); }
  private post(line: string, action: () => void): void { this.lines.set(line, [...this.lines.get(line) ?? [], action]); }
  join(id: string, mirror?: TabMirror): TabMirror {
    const { hub } = this; let tab = mirror;
    hub.add(id, message => { const sent = copy(message); if (!tab) { tab = new TabMirror((sent as { state: TabState }).state); return; } const target = tab; this.post(`>${id}`, () => target.receive(sent as TabHubMessage)); });
    hub.receive(id, { type: 'join', entries: copy(mirror?.ownEntries() ?? []) });
    tab!.connect(message => { const sent = copy(message) as TabMirrorMessage; this.post(`<${id}`, () => hub.receive(id, sent)); });
    this.tabs.set(id, tab!); return tab!;
  }
  run(random: () => number, steps = Infinity): void {
    for (let step = 0; step < steps; step++) { const open = [...this.lines].filter(([, queue]) => queue.length); if (!open.length) return; open[Math.floor(random() * open.length)]![1].shift()!(); }
  }
}
const all = (browser: Browser): (CollabClient | TabMirror)[] => [browser.client, ...browser.tabs.values()];
function wild(browser: Browser, random: () => number, count: number): void {
  for (let i = 0; i < count; i++) {
    const targets = all(browser), target = targets[Math.floor(random() * targets.length)]!, { entities } = target.replica, id = 'abc'[Math.floor(random() * 3)]!;
    target.submit(crypto.randomUUID(), body(entities, new Draft(entities).patch(id, random() < 0.5 ? { color: `c${i}` } : { startTime: 20 + i * 15 + Math.floor(random() * 3) * 5 }).changes));
    browser.run(random, Math.floor(random() * 4));
  }
}

describe('several tabs of one browser', () => {
  it.each([1, 2, 3, 4, 5, 6])('end in the same state, with and without an order (seed %i)', async seed => {
    const random = seededRandom(seed), browser = new Browser();
    if (seed % 2) browser.order();
    browser.join('one'); browser.join('two');
    wild(browser, random, 60); browser.run(random);
    expect(new Set(await Promise.all(all(browser).map(tab => contentHash(tab.replica.entities)))).size).toBe(1);
    expect(browser.client.pending.length > 0).toBe(seed % 2 === 0);
    if (seed % 2 === 0) { browser.order(); browser.run(random); }
    for (const tab of all(browser)) { expect(tab.pending).toHaveLength(0); expect(brokenRules(tab.replica.entities)).toEqual([]); }
    expect(new Set(await Promise.all(all(browser).map(tab => contentHash(tab.replica.entities)))).size).toBe(1);
  });
  it.each([1, 2, 3])('a tab that missed messages gets the whole state again (seed %i)', async seed => {
    const random = seededRandom(seed), browser = new Browser(); browser.order();
    const one = browser.join('one'); browser.join('two');
    wild(browser, random, 15); browser.run(random);
    for (const name of ['lost', 'also lost']) browser.client.submit(name, body(browser.client.replica.entities, new Draft(browser.client.replica.entities).patch('a', { name }).changes));
    browser.lines.set('>one', []);
    one.submit('own', body(one.replica.entities, new Draft(one.replica.entities).patch('b', { name: 'own' }).changes));
    wild(browser, random, 10); browser.run(random);
    expect(new Set(await Promise.all(all(browser).map(tab => contentHash(tab.replica.entities)))).size).toBe(1);
    expect(one.pending).toHaveLength(0);
  });
  it.each([1, 2, 3, 4])('lose nothing when the writing tab disappears in the middle (seed %i)', async seed => {
    const random = seededRandom(seed), browser = new Browser();
    if (seed % 2) browser.order();
    const one = browser.join('one'), two = browser.join('two');
    wild(browser, random, 20);
    // The last edit of each tab has not left it yet.
    one.submit('from-one', body(one.replica.entities, new Draft(one.replica.entities).patch('a', { name: 'one' }).changes));
    two.submit('from-two', body(two.replica.entities, new Draft(two.replica.entities).patch('b', { name: 'two' }).changes));
    for (const [line, queue] of browser.lines) if (line.startsWith('>')) for (const deliver of queue) deliver();
    const next = new Browser(new CollabClient('device', one.handover()));
    next.join('two', two); next.order(); next.run(random);
    expect(await contentHash(next.client.replica.entities)).toBe(await contentHash(two.replica.entities));
    expect(fieldOf(two.replica.entities, 'a', 'name')).toBe('one'); expect(fieldOf(two.replica.entities, 'b', 'name')).toBe('two');
    expect(next.client.pending).toHaveLength(0);
  });
});

describe('the live preview of an unfinished edit', () => {
  it('shows and disappears without becoming part of an own edit', async () => {
    const shown = new Map(base), preview = new GesturePreview({ getEntities: () => base, isEntityOpen: () => false, hasOpenEdits: () => false } as never, changes => { for (const { entityKey, after } of changes) if (after) shown.set(entityKey, after); });
    preview.set('ann', body(base, new Draft(base).patch('a', { color: 'red' }).changes));
    expect(fieldOf(shown, 'a', 'color')).toBe('red'); expect(fieldOf(base, 'a', 'color')).not.toBe('red');
    const own = preview.withoutPreviewed(body(base, new Draft(base).patch('a', { color: 'red', name: 'Mine' }).changes));
    expect(own.steps).toHaveLength(1); expect(own.steps[0]).toMatchObject({ path: ['name'], value: 'Mine' });
    preview.set('ann', null); expect(await contentHash(shown)).toBe(await contentHash(base));
  });
});
