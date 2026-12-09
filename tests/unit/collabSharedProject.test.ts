// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { CollabCluster, contentHash } from '../helpers/collab/collabCluster';
import { SharedEditor } from '../helpers/collab/sharedEditor';
import { SimulatedNetwork, seededRandom } from '../helpers/collab/simulatedNetwork';
import { readAggregate } from '../../src/collab/operations/aggregate';
import { CLIPS, TRACKS, Draft, trackKey, brokenRules, clipValue, clipsOf, fieldOf, idOf, layout, timelineProject } from '../helpers/collab/timelineFixture';

const clips = [['a', 'v1', 0, 5], ['b', 'v1', 5, 5], ['c', 'v1', 10, 5]] as const;
async function setup(seed = 1, options = { minDelay: 1, maxDelay: 2 }) {
  const random = seededRandom(seed), network = new SimulatedNetwork(random, options), base = timelineProject(clips);
  const cluster = new CollabCluster(network, base);
  const [ann, ben] = [await SharedEditor.open(cluster, 'ann', base), await SharedEditor.open(cluster, 'ben', base)];
  network.settle();
  return { random, network, cluster, ann, ben, base };
}

describe('editing a shared project through the transaction coordinator', () => {
  it('shows an edit to the others and stores it there with its author', async () => {
    const { network, ann, ben } = await setup();
    ann.edit('Colour', new Draft(ann.entities).patch('a', { color: 'red' }).changes); network.settle();
    expect(fieldOf(ben.shown, 'a', 'color')).toBe('red');
    await ben.coordinator.flush(ben.coordinator.receipt());
    expect(ben.revisions.at(-1)).toMatchObject({ label: 'Colour', author: { memberId: 'ann', deviceId: 'editor-ann', kind: 'person' }, shared: { sequence: 1 } });
  });
  it('keeps a clip under the pointer while others change it, then combines both', async () => {
    const { network, ann, ben } = await setup(), drag = ann.begin('Move');
    ann.write(drag, new Draft(ann.entities).patch('c', { startTime: 20 }).changes);
    ben.edit('Colour', new Draft(ben.entities).patch('c', { color: 'blue' }).changes); ben.edit('Name', new Draft(ben.entities).patch('a', { name: 'New' }).changes); network.settle();
    expect(fieldOf(ann.shown, 'c', 'color')).toBe('none'); expect(fieldOf(ann.shown, 'a', 'name')).toBe('New');
    ann.coordinator.commit(drag); network.settle();
    for (const editor of [ann, ben]) { expect(fieldOf(editor.shown, 'c', 'color')).toBe('blue'); expect(layout(editor.shown)).toContain('c@20+5'); }
  });
  it('shows what others did to a clip once a drag on it is cancelled', async () => {
    const { network, ann, ben } = await setup(), drag = ann.begin('Move');
    ann.write(drag, new Draft(ann.entities).patch('c', { startTime: 20 }).changes);
    ben.edit('Delete', new Draft(ben.entities).remove('c').changes); network.settle();
    ann.coordinator.cancel(drag);
    expect(layout(ann.shown)).toBe('a@0+5 b@5+5');
  });
  it('keeps offline work over a restart and tells the author once what could not be applied', async () => {
    const { network, ann, ben } = await setup();
    ann.disconnect();
    for (let i = 0; i < 100; i++) ann.edit('Name', new Draft(ann.entities).patch('a', { name: `offline ${i}` }).changes);
    ann.edit('Add', new Draft(ann.entities).add(clipValue('x', 'v1', 20, 5)).changes);
    ben.edit('Add', new Draft(ben.entities).add(clipValue('y', 'v1', 22, 5)).changes); network.settle();
    await ann.reopen(); expect(fieldOf(ann.shown, 'a', 'name')).toBe('offline 99'); expect(ann.shared.client.pending).toHaveLength(101);
    ann.connect(); network.settle();
    expect(fieldOf(ben.shown, 'a', 'name')).toBe('offline 99'); expect(layout(ben.shown)).toBe(layout(ann.shown));
    expect(ann.notices).toMatchObject([{ kind: 'rejected', label: 'Add', code: 'overlap' }]);
    await ann.reopen(); expect(ann.shared.client.pending).toHaveLength(0);
  });
});

describe('a value someone replaced at the same moment', () => {
  it.each([['a field', { color: 'red' }, { color: 'blue' }, 'color'], ['the place of a clip', { startTime: 40 }, { startTime: 30 }, 'startTime']])('tells only the first author and puts %s back on request', async (_name, first, second, field) => {
    const { network, ann, ben } = await setup();
    ben.disconnect();
    ann.edit('Mine', new Draft(ann.entities).patch('c', first).changes); network.settle();
    ben.edit('Theirs', new Draft(ben.entities).patch('c', second).changes); ben.connect(); network.settle();
    const value = (editor: SharedEditor) => fieldOf(editor.shown, 'c', field), [notice] = ann.notices;
    expect(value(ann)).toBe(Object.values(second)[0]); expect(ben.notices).toEqual([]); expect(ann.notices).toHaveLength(1);
    if (notice?.kind !== 'overwritten') throw new Error('No notice about the replaced value');
    ann.shared.restoreValues(notice.values, 'Use my value'); network.settle();
    for (const editor of [ann, ben]) expect(value(editor)).toBe(Object.values(first)[0]);
    await ann.coordinator.undo(); network.settle();
    for (const editor of [ann, ben]) expect(value(editor)).toBe(Object.values(second)[0]);
  });
  it('says so when the clip is gone, and does not mistake a ripple for a replaced place', async () => {
    const { network, ann, ben } = await setup();
    ben.disconnect(); ann.edit('Ripple', new Draft(ann.entities).rippleDelete('a').changes); network.settle();
    ben.edit('Move', new Draft(ben.entities).patch('c', { startTime: 30 }).changes); ben.connect(); network.settle();
    expect(ann.notices).toEqual([]);
    ann.shared.restoreValues([{ entity: 'clip/main/gone', path: ['color'], value: 'red', by: 'blue' }], 'Use my value');
    expect(ann.notices).toEqual([{ kind: 'restore-failed', label: 'Use my value' }]);
  });
});

describe('undo per person', () => {
  it('takes back the own last step and leaves newer work of others', async () => {
    const { network, ann, ben } = await setup();
    ann.edit('Colour', new Draft(ann.entities).patch('a', { color: 'red' }).changes); network.settle();
    ben.edit('Colour', new Draft(ben.entities).patch('b', { color: 'blue' }).changes); network.settle();
    const before = await contentHash(ann.entities);
    await ann.coordinator.undo(); network.settle();
    for (const editor of [ann, ben]) { expect(fieldOf(editor.shown, 'a', 'color')).toBe('none'); expect(fieldOf(editor.shown, 'b', 'color')).toBe('blue'); }
    await ann.coordinator.redoRevision(); network.settle();
    expect(await contentHash(ben.entities)).toBe(before);
  });
  it('takes back a paste whose late media load wrote to the pasted clip in the background', async () => {
    const { network, ann, ben } = await setup();
    // The media loads before the sequencer confirms the paste (as in the browser), and once more after it.
    ann.edit('Paste', new Draft(ann.entities).addTrack('v2', 'video').add(clipValue('x', 'v2', 2, 5)).changes);
    ann.edit('Load media', new Draft(ann.entities).patch('x', { name: 'loaded' }).changes, 'background'); network.settle();
    ann.edit('Load waveform', new Draft(ann.entities).patch('x', { name: 'waveform' }).changes, 'background'); network.settle();
    ben.edit('Colour', new Draft(ben.entities).patch('b', { color: 'blue' }).changes); network.settle();
    await ann.coordinator.undo(); network.settle();
    for (const editor of [ann, ben]) {
      expect(clipsOf(editor.shown).map(idOf)).not.toContain('x'); expect(fieldOf(editor.shown, 'b', 'color')).toBe('blue');
      expect(JSON.stringify(readAggregate(editor.shown, TRACKS)?.value)).not.toContain('v2');
      expect(editor.shown.get(trackKey('v2'))).toBeUndefined();
    }
    expect(ann.notices).toEqual([]);
  });
  it('does not take back a value someone else replaced, and says so once', async () => {
    const { network, ann, ben } = await setup();
    ann.edit('Colour', new Draft(ann.entities).patch('a', { color: 'red' }).changes); network.settle();
    ben.edit('Colour', new Draft(ben.entities).patch('a', { color: 'blue' }).changes); network.settle();
    await ann.coordinator.undo(); network.settle();
    expect(fieldOf(ben.shown, 'a', 'color')).toBe('blue'); expect(ann.notices.map(notice => notice.kind)).toEqual(['undo-kept']);
  });
  it('holds when the other change reaches the sequencer before the undo', async () => {
    const { network, ann, ben } = await setup();
    ann.edit('Colour', new Draft(ann.entities).patch('a', { color: 'red' }).changes); network.settle();
    ann.disconnect(); await ann.coordinator.undo(); ben.edit('Colour', new Draft(ben.entities).patch('a', { color: 'blue' }).changes); network.settle();
    ann.connect(); network.settle();
    for (const editor of [ann, ben]) expect(fieldOf(editor.shown, 'a', 'color')).toBe('blue');
  });
  it.each([
    ['a deleted clip, where someone moved theirs', (draft: Draft) => draft.remove('b'), (draft: Draft) => draft.patch('c', { startTime: 6 }), 'a@0+5 c@6+5'],
    ['a moved clip, where someone added one', (draft: Draft) => draft.patch('b', { startTime: 30 }), (draft: Draft) => draft.add(clipValue('x', 'v1', 6, 2)), 'a@0+5 x@6+2 c@10+5 b@30+5'],
  ])('does not put back %s, and the next undo passes over that step', async (_name, own, theirs, kept) => {
    const { network, ann, ben } = await setup();
    ann.edit('Colour', new Draft(ann.entities).patch('a', { color: 'red' }).changes); ann.edit('Own', own(new Draft(ann.entities)).changes); network.settle();
    ben.edit('Theirs', theirs(new Draft(ben.entities)).changes); network.settle();
    await ann.coordinator.undo(); network.settle();
    expect(layout(ben.shown)).toBe(kept); expect(ann.notices.map(notice => notice.kind)).toEqual(['undo-blocked']);
    await ann.coordinator.undo(); network.settle();
    expect(fieldOf(ben.shown, 'a', 'color')).not.toBe('red'); expect(layout(ben.shown)).toBe(kept); expect(brokenRules(ben.entities)).toEqual([]);
  });
  it('brings back clips that already lay on top of each other before the edit, also after a restart', async () => {
    const { network, ann, ben } = await setup();
    ann.edit('Stack', new Draft(ann.entities).patch('c', { startTime: 7 }).changes); network.settle(); const before = layout(ann.shown);
    ann.disconnect(); ann.edit('Move', new Draft(ann.entities).patch('c', { startTime: 30 }).changes); await ann.reopen(); ann.connect(); network.settle();
    await ann.coordinator.undo(); network.settle();
    expect(layout(ben.shown)).toBe(before); expect(ann.notices).toEqual([]);
  });
  it('undoes and redoes a ripple delete exactly', async () => {
    const { network, ann } = await setup(), before = layout(ann.entities);
    ann.edit('Ripple delete', new Draft(ann.entities).rippleDelete('a').changes); network.settle();
    expect(layout(ann.shown)).toBe('b@0+5 c@5+5');
    await ann.coordinator.undo(); expect(layout(ann.shown)).toBe(before);
    await ann.coordinator.redoRevision(); expect(layout(ann.shown)).toBe('b@0+5 c@5+5');
  });
  it('treats all edits of one assistant request as one step', async () => {
    const { network, ann } = await setup(), before = await contentHash(ann.entities);
    ann.edit('One', new Draft(ann.entities).patch('a', { color: 'red' }).changes, 'agent-request:1');
    ann.edit('Two', new Draft(ann.entities).patch('b', { startTime: 30 }).changes, 'agent-request:1'); network.settle();
    const after = await contentHash(ann.entities);
    await ann.coordinator.undo(); expect(await contentHash(ann.entities)).toBe(before);
    await ann.coordinator.redoRevision(); expect(await contentHash(ann.entities)).toBe(after);
  });
});

it('converges with drags, undo, redo, disconnects and restarts, and shows exactly the project', async () => {
  for (let seed = 1; seed <= 25; seed++) {
    const { random, network, cluster, ann, ben, base } = await setup(seed, { minDelay: 5, maxDelay: 400, reorder: true, duplicate: 0.05 } as never);
    const editors = [ann, ben, await SharedEditor.open(cluster, 'cleo', base)];
    for (let round = 0; round < 100; round++) {
      const editor = editors[Math.floor(random() * 3)]!, list = clipsOf(editor.entities), clip = list[Math.floor(random() * list.length)], draft = new Draft(editor.entities), choice = random(), id = `n${seed}-${round}`;
      if (choice < 0.2) await editor.coordinator.undo(); else if (choice < 0.28) await editor.coordinator.redoRevision();
      else if (choice < 0.4 || !clip) { const end = Math.max(0, ...list.map(item => item.startTime + item.duration)); editor.edit('Add', draft.add(clipValue(id, 'v1', end, 3)).changes); }
      else if (choice < 0.47) { const at = Math.floor(random() * 30), length = Math.min(clip.duration, 2); if (list.every(item => item.startTime >= at + length || item.startTime + item.duration <= at)) editor.edit('Place', (random() < 0.5 && clip.duration <= length ? draft.patch(idOf(clip), { startTime: at }) : draft.add(clipValue(id, 'v1', at, length))).changes); }
      else if (choice < 0.55) editor.edit('Colour', draft.patch(idOf(clip), { color: id }).changes);
      else if (choice < 0.65) editor.edit('Ripple', draft.rippleDelete(idOf(clip)).changes);
      else if (choice < 0.75 && clip.duration > 1) editor.edit('Split', draft.split(idOf(clip), clip.startTime + clip.duration / 2, id).changes);
      else {
        const drag = editor.begin('Trim'); editor.write(drag, draft.patch(idOf(clip), { duration: clip.duration * 0.9, outPoint: (clip.outPoint ?? 0) - clip.duration * 0.1 }).changes);
        network.advance(random() * 300);
        for (const item of readAggregate(editor.entities, CLIPS)!.value as { $repositoryEntity: string }[]) expect(editor.entities.has(item.$repositoryEntity), `seed ${seed}: listed clip exists`).toBe(true);
        if (random() < 0.3) editor.coordinator.cancel(drag); else editor.coordinator.commit(drag);
        // A cancelled gesture is restored in the stores by the editor itself.
        for (const key of new Set([...editor.shown.keys(), ...editor.entities.keys()])) { const value = editor.entities.get(key); if (value) editor.shown.set(key, value); else editor.shown.delete(key); }
      }
      const event = random();
      if (event < 0.05) editor.disconnect(); else if (event < 0.08) await editor.reopen(); else if (event < 0.2) editor.connect();
      network.advance(random() * 120);
    }
    for (const editor of editors) editor.connect();
    network.settle();
    const hashes = await Promise.all(editors.flatMap(editor => [contentHash(editor.entities), contentHash(editor.shown), contentHash(editor.shared.client.replica.entities)]));
    expect(new Set(hashes).size, `seed ${seed}`).toBe(1); expect(brokenRules(ann.entities), `seed ${seed}`).toEqual([]);
  }
}, 120_000);

describe('keeping an older version', () => {
  it('sets the project back for everyone as one edit that Undo takes back, measured from the newest state', async () => {
    const { network, ann, ben } = await setup();
    const older = new Map(ann.entities);
    ann.edit('Add', new Draft(ann.entities).add(clipValue('x', 'v1', 20, 5)).changes); network.settle();
    ben.edit('Delete', new Draft(ben.entities).remove('b').changes);
    ben.edit('Colour', new Draft(ben.entities).patch('a', { color: 'red' }).changes); network.settle();
    const newest = layout(ann.shown);
    expect(newest).toBe('a@0+5 c@10+5 x@20+5');

    expect(ann.shared.restoreVersion(older, 'Keep older version')).toBeGreaterThan(0); network.settle();
    for (const editor of [ann, ben]) {
      expect(layout(editor.shown)).toBe('a@0+5 b@5+5 c@10+5');
      expect(fieldOf(editor.shown, 'a', 'color')).toBe('none');
    }
    await ann.coordinator.undo(); network.settle();
    for (const editor of [ann, ben]) { expect(layout(editor.shown)).toBe(newest); expect(fieldOf(editor.shown, 'a', 'color')).toBe('red'); }
  });
  it('refuses someone who may only comment, instead of claiming the version was kept', async () => {
    const { network, cluster, ann, base } = await setup();
    cluster.store.saveMember({ memberId: 'cleo', name: 'Cleo', kind: 'person', role: 'comment' });
    const cleo = await SharedEditor.open(cluster, 'cleo', base); network.settle();
    const older = new Map(cleo.entities);
    ann.edit('Colour', new Draft(ann.entities).patch('a', { color: 'red' }).changes); network.settle();
    expect(() => cleo.shared.restoreVersion(older, 'Keep older version')).toThrow(/may edit/);
    network.settle();
    expect(fieldOf(ann.shown, 'a', 'color')).toBe('red');
  });
  it('changes nothing when the older version is the newest one', async () => {
    const { ann } = await setup();
    expect(ann.shared.restoreVersion(new Map(ann.entities), 'Keep older version')).toBe(0);
    expect(ann.shared.client.pending).toHaveLength(0);
  });
});
