// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { JsonValue } from '../../src/services/project/repository/contracts';
import { CollabCluster, type TestDevice } from '../helpers/collab/collabCluster';
import { SimulatedNetwork, seededRandom } from '../helpers/collab/simulatedNetwork';
import { Draft, brokenRules, clipValue, fieldOf, layout, timelineProject } from '../helpers/collab/timelineFixture';

type Edit = (draft: Draft) => Draft;
/** Ben's edit reaches the sequencer first; Anna made hers without having seen it. */
function meet(ben: Edit, anna: Edit, clips: Parameters<typeof timelineProject>[0] = [['a', 'v1', 0, 10], ['b', 'v1', 10, 5], ['c', 'v1', 15, 5], ['d', 'v1', 20, 5]]) {
  const network = new SimulatedNetwork(seededRandom(1), { minDelay: 10, maxDelay: 10, reorder: false, duplicate: 0 });
  const cluster = new CollabCluster(network, timelineProject(clips));
  const b = cluster.addDevice('ben'), a = cluster.addDevice('anna');
  network.settle();
  const edit = (device: TestDevice, change: Edit) => device.edit('edit', change(new Draft(device.entities)).changes);
  edit(b, ben); edit(a, anna); network.settle();
  expect(a.client.replica.digest()).toBe(b.client.replica.digest());
  expect(brokenRules(a.entities)).toEqual([]);
  return { state: a.entities, ben: b.confirmed[0]!.outcome, anna: b.confirmed[1]!.outcome };
}

describe('two edits at the same time', () => {
  it('keeps both when they change different fields of one clip', () => {
    const { state, anna } = meet(draft => draft.patch('b', { color: 'red' }), draft => draft.patch('b', { name: 'Interview' }));
    expect([fieldOf(state, 'b', 'color'), fieldOf(state, 'b', 'name')]).toEqual(['red', 'Interview']);
    expect(anna).toMatchObject({ status: 'applied', lost: [], overwritten: [] });
  });
  it('lets the later value win on the same field and reports the replaced one', () => {
    const { state, anna } = meet(draft => draft.patch('b', { color: 'red' }), draft => draft.patch('b', { color: 'blue' }));
    expect(fieldOf(state, 'b', 'color')).toBe('blue');
    expect(anna).toMatchObject({ overwritten: [{ path: ['color'], value: 'red', by: 'blue' }] });
  });
  it('keeps both effects when two people add one to the same clip', () => {
    const { state } = meet(draft => draft.patch('b', { effects: [{ id: 'blur', amount: 1 }] }), draft => draft.patch('b', { effects: [{ id: 'glow', amount: 2 }] }));
    expect((fieldOf(state, 'b', 'effects') as { id: string }[]).map(effect => effect.id).toSorted()).toEqual(['blur', 'glow']);
  });
  it('lets a clip move follow a ripple delete before it', () => {
    const { state } = meet(draft => draft.rippleDelete('b'), draft => draft.patch('d', { startTime: 22 }));
    expect(layout(state)).toBe('a@0+10 c@10+5 d@17+5');
  });
  it('closes the gap once when both ripple-delete the same clip', () => {
    const { state, anna } = meet(draft => draft.rippleDelete('b'), draft => draft.rippleDelete('b'));
    expect(layout(state)).toBe('a@0+10 c@10+5 d@15+5'); expect(anna.status).toBe('redundant');
  });
  it('closes both gaps when they ripple-delete different clips', () => {
    expect(layout(meet(draft => draft.rippleDelete('b'), draft => draft.rippleDelete('c')).state)).toBe('a@0+10 d@10+5');
  });
  it('shifts a clip someone just added behind a ripple delete', () => {
    expect(layout(meet(draft => draft.add(clipValue('new', 'v1', 25, 3)), draft => draft.rippleDelete('b')).state)).toBe('a@0+10 c@10+5 d@15+5 new@20+3');
  });
  it('trims both ends of one clip', () => {
    const { state } = meet(draft => draft.patch('b', { startTime: 11, duration: 4, inPoint: 1 }), draft => draft.patch('b', { duration: 4, outPoint: 4 }));
    expect(layout(state)).toContain('b@11+3');
    expect([fieldOf(state, 'b', 'inPoint'), fieldOf(state, 'b', 'outPoint')]).toEqual([1, 4]);
  });
  it('splits a clip where someone moved it to', () => {
    const { state } = meet(draft => draft.patch('d', { startTime: 40 }), draft => draft.split('d', 22, 'd2'));
    expect(layout(state)).toBe('a@0+10 b@10+5 c@15+5 d@40+2 d2@42+3');
  });
  it('takes the later place when both move the same clip', () => {
    expect(layout(meet(draft => draft.patch('d', { startTime: 40 }), draft => draft.patch('d', { startTime: 30 })).state)).toContain('d@30+5');
  });
  it('rejects a clip dropped on one that arrived there first', () => {
    const { state, anna } = meet(draft => draft.add(clipValue('x', 'v1', 30, 5)), draft => draft.add(clipValue('y', 'v1', 32, 5)));
    expect(anna).toMatchObject({ status: 'rejected', code: 'overlap' }); expect(fieldOf(state, 'y', 'id')).toBeUndefined();
  });
  it('allows overlapping clips on MIDI tracks', () => {
    expect(meet(draft => draft.add(clipValue('x', 'm1', 0, 5)), draft => draft.add(clipValue('y', 'm1', 2, 5))).anna.status).toBe('applied');
  });
  it('tells the author when the edited clip was deleted', () => {
    const { state, anna } = meet(draft => draft.remove('b'), draft => draft.patch('b', { color: 'red' }));
    expect(fieldOf(state, 'b', 'id')).toBeUndefined(); expect(anna).toMatchObject({ lost: [{ reason: 'deleted' }] });
  });
  it('reports an unseen change inside a clip that is deleted', () => {
    expect(meet(draft => draft.patch('b', { color: 'red' }), draft => draft.remove('b')).anna).toMatchObject({ status: 'applied', overwritten: [{ path: [] }] });
  });
  it('never leaves a clip without its track', () => {
    expect(meet(draft => draft.removeTrack('a1'), draft => draft.add(clipValue('x', 'a1', 0, 5))).anna).toMatchObject({ status: 'rejected', code: 'missing-track' });
    expect(meet(draft => draft.add(clipValue('x', 'a1', 0, 5)), draft => draft.removeTrack('a1')).anna).toMatchObject({ status: 'rejected', code: 'missing-track' });
  });
  it('merges inside objects stored in several blocks', () => {
    const keyframes = Array.from({ length: 900 }, (_, i) => ({ id: `k${i}`, time: i, value: i })) as JsonValue[];
    const big: Edit = draft => draft.patch('b', { keyframes });
    const network = new SimulatedNetwork(seededRandom(2), { minDelay: 10, maxDelay: 10, reorder: false, duplicate: 0 });
    const cluster = new CollabCluster(network, timelineProject([['b', 'v1', 0, 5]]));
    const ben = cluster.addDevice('ben'), anna = cluster.addDevice('anna');
    ben.edit('fill', big(new Draft(ben.entities)).changes); network.settle();
    const set = (index: number) => keyframes.with(index, { id: `k${index}`, time: index, value: -1 });
    ben.edit('one', new Draft(ben.entities).patch('b', { keyframes: set(3) }).changes);
    anna.edit('two', new Draft(anna.entities).patch('b', { keyframes: set(700) }).changes); network.settle();
    const merged = fieldOf(ben.entities, 'b', 'keyframes') as { value: number }[];
    expect([merged.length, merged[3]!.value, merged[700]!.value, merged[4]!.value]).toEqual([900, -1, -1, 4]);
    expect(anna.client.replica.digest()).toBe(ben.client.replica.digest());
  });
});
