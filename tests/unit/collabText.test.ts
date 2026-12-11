// @vitest-environment node
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { applyOperation } from '../../src/collab/operations/applyOperation';
import { COLLAB_RULES_VERSION, COLLAB_TEXT_RULES_VERSION } from '../../src/collab/protocol';
import { TEXT_COMPACTION, digestValue, readSharedTextState, seedEpoch } from '../../src/collab/text/sharedText';
import { loadTextEngine } from '../../src/collab/text/textEngine';
import { applyEdits, mapIndex, textEdits } from '../../src/collab/text/textDiff';
import { SimulatedNetwork, seededRandom } from '../helpers/collab/simulatedNetwork';
import { TEXT_CLIP, TEXT_PATH, Typist, nameFromText, nameOf, stateOf, textCluster, textOf, textProject } from '../helpers/collab/textFixture';
import { Draft } from '../helpers/collab/timelineFixture';

beforeAll(async () => { await loadTextEngine(); });
const steady = () => new SimulatedNetwork(seededRandom(1), { minDelay: 10, maxDelay: 10, reorder: false, duplicate: 0 });
function pair(text = 'Hallo Welt', network = steady(), options: Parameters<typeof textCluster>[2] = {}) {
  const cluster = textCluster(network, text, options);
  const anna = new Typist(cluster.addDevice('anna')), ben = new Typist(cluster.addDevice('ben'));
  network.settle();
  const settle = () => { cluster.settle(); anna.refresh(); ben.refresh(); cluster.settle(); };
  return { cluster, network, anna, ben, settle };
}
const lostOf = (typist: Typist) => typist.device.confirmed.filter(operation => operation.own)
  .flatMap(operation => operation.outcome.status === 'applied' ? operation.outcome.lost : [operation.outcome.status]);

describe('text edits', () => {
  it('finds exact edits and maps positions through them', () => {
    const before = 'Die Oper beginnt um acht', after = 'Die neue Oper beginnt um halb acht!';
    const { edits, coarse } = textEdits(before, after);
    expect(coarse).toBe(false); expect(applyEdits(before, edits)).toBe(after);
    expect(edits.reduce((count, edit) => count + edit.insert.length + edit.remove, 0)).toBe(11);
    expect(mapIndex(9, edits)).toBe(14); expect(mapIndex(0, edits)).toBe(0);
  });
});

describe('typing together', () => {
  it('keeps both inputs when two people type in the same text at the same time', () => {
    const { anna, ben, settle } = pair();
    anna.insert(5, ','); ben.insert(10, '!');
    settle();
    expect(textOf(anna.device)).toBe('Hallo, Welt!'); expect(textOf(ben.device)).toBe('Hallo, Welt!');
    expect(anna.device.client.replica.digest()).toBe(ben.device.client.replica.digest());
    expect([...lostOf(anna), ...lostOf(ben)]).toEqual([]);
  });

  it('converges with delayed, reordered and repeated messages', () => {
    const network = new SimulatedNetwork(seededRandom(7), { minDelay: 1, maxDelay: 80, reorder: true, duplicate: 0.3 });
    const { anna, ben, settle, cluster } = pair('Szene eins', network);
    const random = seededRandom(3);
    for (let round = 0; round < 60; round++) {
      const typist = random() < 0.5 ? anna : ben, text = textOf(typist.device), at = Math.floor(random() * (text.length + 1));
      if (random() < 0.25 && at > 0) typist.remove(at - 1, 1); else typist.insert(at, 'abcdefgh'[Math.floor(random() * 8)]!);
      if (random() < 0.3) network.advance(30);
    }
    settle();
    expect(textOf(anna.device)).toBe(textOf(ben.device));
    expect(anna.device.client.replica.digest()).toBe(ben.device.client.replica.digest());
    expect(cluster.devices.every(device => device.refused.length === 0)).toBe(true);
  });

  it('merges typing made offline with typing of the others, without loss', () => {
    const { anna, ben, settle } = pair('Titel');
    anna.device.disconnect();
    anna.insert(5, ' der Szene'); anna.insert(0, 'Neuer ');
    ben.insert(5, ' 2'); ben.remove(0, 1); ben.insert(0, 't');
    settle();
    expect(textOf(anna.device)).toBe(textOf(ben.device));
    expect(textOf(ben.device)).toContain('Neuer'); expect(textOf(ben.device)).toContain(' der Szene'); expect(textOf(ben.device)).toContain(' 2');
    expect([...lostOf(anna), ...lostOf(ben)]).toEqual([]);
  });

  it('seeds an epoch only from the agreed text, so two first inputs do not double it', () => {
    const { anna, ben, settle } = pair('Hallo');
    // Both had other text in their text field before committing; neither was shared yet.
    anna.type('Hallo Anna'); ben.type('Ben Hallo');
    settle();
    expect(textOf(anna.device)).toBe(textOf(ben.device));
    expect(textOf(anna.device).match(/Hallo/g)).toHaveLength(1);
    expect(textOf(anna.device)).toContain('Anna'); expect(textOf(anna.device)).toContain('Ben');
  });

  it('loses typing on a text that was replaced meanwhile, and says so', () => {
    const { anna, ben, settle } = pair('Hallo');
    ben.device.disconnect();
    // An assistant tool or an editor without the text rules replaces the whole text.
    const draft = new Draft(anna.device.entities), current = draft.read(TEXT_CLIP)!.value as { textProperties: object };
    anna.device.edit('Replace', draft.patch('t', { textProperties: { ...current.textProperties, text: 'Neu' } }).changes);
    ben.insert(5, ' Welt');
    settle();
    expect(textOf(ben.device)).toBe('Neu'); expect(textOf(anna.device)).toBe('Neu');
    expect(lostOf(ben)).toEqual([expect.objectContaining({ reason: 'changed' })]);
    // Typing afterwards starts a new epoch on the replaced text and merges again.
    ben.insert(3, '!'); anna.insert(0, '>'); settle();
    expect(textOf(ben.device)).toBe('>Neu!'); expect(textOf(anna.device)).toBe('>Neu!');
  });

  it('undoes only the own typing', () => {
    const { anna, ben, settle } = pair('ab');
    anna.insert(1, 'X'); settle(); ben.insert(3, 'Y'); settle();
    expect(textOf(anna.device)).toBe('aXbY');
    expect(anna.sessions.undo(TEXT_CLIP, TEXT_PATH)).toBe(true); settle();
    expect(textOf(ben.device)).toBe('abY');
    expect(anna.sessions.undo(TEXT_CLIP, TEXT_PATH, 'redo')).toBe(true); settle();
    expect(textOf(ben.device)).toBe('aXbY');
    expect(ben.sessions.undo(TEXT_CLIP, TEXT_PATH)).toBe(true); settle();
    expect(textOf(anna.device)).toBe('aXb');
  });

  it('keeps carets of others on their character while text is typed before them', () => {
    const { anna, ben, settle } = pair('Hallo Welt');
    const caret = ben.sessions.cursor(TEXT_CLIP, TEXT_PATH, 6, 10)!;
    anna.insert(0, 'Oh, '); settle();
    expect(anna.sessions.resolve(caret)).toEqual({ anchor: 10, head: 14 });
    expect(textOf(anna.device).slice(10, 14)).toBe('Welt');
  });
});

/** Values others' operations replaced on this device (each one would tell its author "changed a value you had just set"). */
const replacedBy = (typist: Typist) => typist.device.confirmed.filter(operation => !operation.own)
  .flatMap(operation => operation.outcome.status === 'applied' ? operation.outcome.overwritten : []);

describe('the clip name that follows the text', () => {
  it('follows the merged text everywhere, and typing together replaces nobody\'s value', () => {
    const { anna, ben, settle } = pair('Hallo Welt', steady(), { named: true });
    anna.typeAsEditor('Hallo, Welt'); ben.typeAsEditor('Hallo Welt!');
    anna.typeAsEditor(`Neu: ${textOf(anna.device)}`); ben.typeAsEditor(`${textOf(ben.device)} Ende`);
    settle();
    const text = textOf(anna.device);
    expect(text).toBe('Neu: Hallo, Welt! Ende'); expect(textOf(ben.device)).toBe(text);
    expect(nameOf(anna.device)).toBe(nameFromText(text)); expect(nameOf(ben.device)).toBe(nameFromText(text));
    expect([...replacedBy(anna), ...replacedBy(ben)]).toEqual([]);
    expect(anna.device.client.replica.digest()).toBe(ben.device.client.replica.digest());
  });

  it('sends a name that follows the text as part of the typing, not as a value of its own', () => {
    const { anna } = pair('Hallo Welt', steady(), { named: true });
    const steps = anna.typeAsEditor('Hallo Welten') === null ? [] : anna.device.client.pending.at(-1)?.body.steps ?? [];
    expect(steps.map(step => step.kind)).toEqual(['text']);
  });

  it('keeps a name that was set by hand, and applies a name sent as a plain value by an older editor', () => {
    const { anna, ben, settle } = pair('Hallo Welt', steady(), { named: true });
    const draft = new Draft(ben.device.entities);
    ben.device.edit('Rename', draft.patch('t', { name: 'Szene 4' }).changes);
    settle();
    anna.type('Hallo Welt, wieder');
    settle();
    expect(nameOf(anna.device)).toBe('Szene 4'); expect(nameOf(ben.device)).toBe('Szene 4');
    expect(anna.device.client.replica.digest()).toBe(ben.device.client.replica.digest());
  });

  it('leaves the rules before typing together as they were: the name is a plain value there', () => {
    const network = steady(), cluster = textCluster(network, 'Hallo Welt', { named: true, rules: COLLAB_RULES_VERSION });
    const device = cluster.addDevice('anna'); network.settle();
    const draft = new Draft(device.entities), current = draft.read(TEXT_CLIP)!.value as { textProperties: Record<string, unknown> };
    device.edit('Text', draft.patch('t', { textProperties: { ...current.textProperties, text: 'Hallo' }, name: nameFromText('Hallo') }).changes);
    network.settle();
    expect(device.client.pending.at(-1)?.body.steps.map(step => step.kind) ?? device.confirmed.at(-1)?.body?.steps.map(step => step.kind)).toEqual(['set', 'set']);
    expect(nameOf(device)).toBe('Hallo');
  });
});

describe('size of the merge state', () => {
  const limits = { ...TEXT_COMPACTION };
  afterEach(() => { Object.assign(TEXT_COMPACTION, limits); });

  it('snapshots a large state and keeps typing that was under way, without a notice', () => {
    Object.assign(TEXT_COMPACTION, { bytes: 2000, ratio: 4 });
    const { anna, ben, settle } = pair('Probe');
    anna.device.disconnect();
    anna.insert(5, ' offline'); anna.insert(0, '[A] ');
    const random = seededRandom(5);
    for (let round = 0; round < 300; round++) {
      const text = textOf(ben.device), at = Math.floor(random() * (text.length + 1));
      if (round % 3 === 2 && at > 9) ben.remove(at - 1, 1); else ben.insert(at, 'xyz'[round % 3]!);
    }
    settle();
    const state = readSharedTextState(stateOf(ben.device) as never)!;
    expect(state.compacted?.previous).toBeTruthy();
    // Bound per text field: the new state and the kept old one, each at most one input over the limit.
    expect(JSON.stringify(stateOf(ben.device)).length).toBeLessThan(2 * (TEXT_COMPACTION.bytes + 200) * (4 / 3) + 400);
    expect(textOf(anna.device)).toBe(textOf(ben.device));
    // Ben typed x, y and z around and deleted some of Probe; Anna's offline typing is all there, in place.
    expect(textOf(ben.device).replace(/[xyz]/g, '')).toMatch(/^\[A\] P?r?o?b?e? offline$/);
    expect(lostOf(anna).filter(step => typeof step === 'string' || step.reason !== 'compacted')).toEqual([]);
    expect(anna.device.client.replica.digest()).toBe(ben.device.client.replica.digest());
  });

  it('drops the kept old state after the grace period; typing of that epoch arriving later is lost with a notice', () => {
    Object.assign(TEXT_COMPACTION, { bytes: 2000, ratio: 4 });
    const { anna, ben, settle, network } = pair('Probe');
    anna.device.disconnect();
    anna.insert(5, ' offline');
    const random = seededRandom(5);
    for (let round = 0; round < 300; round++) ben.insert(Math.floor(random() * (textOf(ben.device).length + 1)), 'xyz'[round % 3]!);
    expect(readSharedTextState(stateOf(ben.device) as never)!.compacted?.previous).toBeTruthy();
    network.now += TEXT_COMPACTION.keepPreviousMs + 1;
    ben.insert(0, '>');
    expect(readSharedTextState(stateOf(ben.device) as never)!.compacted).toEqual({ from: expect.any(String), at: expect.any(Number) });
    settle();
    expect(textOf(anna.device)).toBe(textOf(ben.device));
    expect(textOf(ben.device)).not.toContain('offline');
    expect(lostOf(anna)).toEqual([expect.objectContaining({ reason: 'changed' })]);
    expect(anna.logs.some(line => line.includes('it is lost'))).toBe(true);
  });

  it('stays bounded over a long typing session', () => {
    const { anna, ben, settle } = pair('');
    const random = seededRandom(11);
    let largest = 0;
    for (let round = 0; round < 1500; round++) {
      const typist = round % 7 < 4 ? anna : ben, text = textOf(typist.device);
      const at = Math.floor(random() * 3) ? text.length : Math.floor(random() * text.length);
      if (random() < 0.25 && text.length) typist.remove(text.length - 1, 1); else typist.insert(at, 'Opernbühne '[round % 11]!);
      if (round % 25 === 0) { settle(); largest = Math.max(largest, (stateOf(anna.device)?.state as string | undefined)?.length ?? 0); }
    }
    settle();
    const stored = readSharedTextState(stateOf(anna.device) as never)!, text = textOf(anna.device);
    console.info(`1500 inputs by 2 people: text ${text.length} chars, state ${Math.round(stored.state.length * 0.75)} bytes, largest ${Math.round(largest * 0.75)} bytes`);
    expect(largest * 0.75).toBeLessThan(TEXT_COMPACTION.bytes * 1.5);
    expect(textOf(ben.device)).toBe(text);
  }, 120_000);
});

describe('rules', () => {
  it('rejects a text step outside the text rules', () => {
    const body = { rules: COLLAB_RULES_VERSION, label: 't', source: 'user', createdAt: 0, steps: [{ kind: 'text' as const, entity: TEXT_CLIP, path: TEXT_PATH, epoch: 'x', update: '' }] };
    expect(applyOperation(textProject('a'), body)).toMatchObject({ status: 'rejected', code: 'invalid' });
    const damaged = { ...body, rules: COLLAB_TEXT_RULES_VERSION, steps: [{ ...body.steps[0]!, epoch: seedEpoch(null, 'a'), update: '%%' }] };
    expect(applyOperation(textProject('a'), damaged)).toMatchObject({ status: 'rejected', code: 'invalid' });
  });
  it('leaves merge-state bytes out of the digest form', () => {
    const value = { textProperties: { text: 'a', textCrdt: { epoch: 'e', print: 'p', vector: [[1, 2]], state: 'AAAA' } } };
    expect(digestValue(value)).toEqual({ textProperties: { text: 'a', textCrdt: { epoch: 'e', print: 'p', vector: [[1, 2]] } } });
  });
});
