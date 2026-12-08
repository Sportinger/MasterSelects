// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { commentKey, isCommentKey } from '../../src/collab/comments/commentKeys';
import { anchorAt, commentOperation, extendStroke, liveSketch, readComments, type ReviewComment, type Stroke } from '../../src/collab/comments/reviewComments';
import { CollabCluster } from '../helpers/collab/collabCluster';
import { SharedEditor } from '../helpers/collab/sharedEditor';
import { SimulatedNetwork, seededRandom } from '../helpers/collab/simulatedNetwork';
import { COMP, Draft, clipValue, fieldOf, timelineProject } from '../helpers/collab/timelineFixture';

const base = timelineProject([['a', 'v1', 0, 5], ['b', 'v1', 5, 5]]);
const aggregate = (comment: ReviewComment) => ({ type: 'comment-aggregate', value: JSON.parse(JSON.stringify(comment)), blobs: [], references: [] });
const note = (id: string, time: number, extra: Partial<ReviewComment> = {}): ReviewComment => ({ id, name: 'Dana', text: 'Look', createdAt: 1, composition: COMP, time, anchor: anchorAt(base, COMP, time), ...extra });
async function setup() {
  const network = new SimulatedNetwork(seededRandom(1), { minDelay: 1, maxDelay: 2 }), cluster = new CollabCluster(network, base), ann = await SharedEditor.open(cluster, 'ann', base), dana = cluster.addDevice('dana', 'comment');
  network.settle();
  return { network, cluster, ann, dana };
}
const at = (editor: SharedEditor) => readComments(editor.entities).map(({ at: time, lost }) => [Math.round(time * 1000) / 1000, lost]);

describe('review comments', () => {
  it('stay on the same moment of their clip when it is moved, trimmed, slowed down or split', async () => {
    const { ann } = await setup(), change = (draft: (current: Draft) => Draft) => ann.edit('Edit', draft(new Draft(ann.entities)).changes);
    ann.edit('Comment', new Map([[commentKey('ann', '1'), aggregate(note('1', 7))]]));
    expect(at(ann)).toEqual([[7, false]]);
    change(draft => draft.patch('b', { startTime: 20 })); expect(at(ann)).toEqual([[22, false]]);
    change(draft => draft.patch('b', { startTime: 21, inPoint: 1, duration: 4 })); expect(at(ann)).toEqual([[22, false]]);
    change(draft => draft.patch('b', { inPoint: 0, outPoint: 5, startTime: 20, duration: 10, speed: 0.5 })); expect(at(ann)).toEqual([[24, false]]);
    change(draft => draft.patch('b', { speed: 1, duration: 1, outPoint: 1 }).add(clipValue('b2', 'v1', 40, 4, { inPoint: 1, outPoint: 5 })));
    expect(at(ann)).toEqual([[41, false]]);
    // Another clip still shows that moment of the same file.
    change(draft => draft.remove('b2')); expect(at(ann)).toEqual([[2, false]]);
    change(draft => draft.remove('a')); expect(at(ann)[0]![1]).toBe(true);
  });
  it('of people who may only comment reach everyone but cannot touch the project or comments of others', async () => {
    const { network, ann, dana } = await setup(), own = commentKey('dana', '1');
    ann.edit('Comment', new Map([[commentKey('ann', '1'), aggregate(note('1', 2, { name: 'Ann' }))]])); network.settle();
    dana.submit(commentOperation(dana.entities, own, note('1', 7), 'Comment')!, 'comment'); network.settle();
    expect(readComments(ann.entities).map(comment => comment.member)).toEqual(['ann', 'dana']);
    dana.submit(commentOperation(dana.entities, commentKey('ann', '1'), null, 'Delete')!, 'comment');
    dana.submit({ ...commentOperation(dana.entities, commentKey('dana', '2'), note('2', 1), 'Comment')!, steps: [{ kind: 'set', entity: 'clip/comp/a', path: ['color'], value: 'red' }] as never }, 'comment');
    network.settle();
    for (const entities of [ann.entities, dana.entities]) { expect(readComments(entities)).toHaveLength(2); expect(fieldOf(entities as never, 'a', 'color')).toBe('none'); }
    expect(isCommentKey(commentKey('dan', '1'), 'dana')).toBe(false);
  });
  it('can be made in the editor by someone who may not edit', async () => {
    const { network, cluster, ann } = await setup();
    cluster.store.saveMember({ memberId: 'cleo', name: 'Cleo', kind: 'person', role: 'comment' });
    const cleo = await SharedEditor.open(cluster, 'cleo', base); network.settle();
    cleo.edit('Comment', new Map([[commentKey('cleo', '1'), aggregate(note('1', 7))]])); cleo.edit('Colour', new Draft(cleo.entities).patch('a', { color: 'red' }).changes); network.settle();
    expect(readComments(ann.entities)).toHaveLength(1); expect(fieldOf(ann.shown, 'a', 'color')).toBe('none'); expect(cleo.notices).toMatchObject([{ kind: 'rejected', code: 'role' }]);
    await cleo.coordinator.undo(); network.settle(); expect(readComments(ann.entities)).toHaveLength(0);
  });
  it('keep drawings small enough to send while they are made', () => {
    let stroke: Stroke = { color: '#f00', points: [] };
    for (let step = 0; step < 5000; step++) stroke = extendStroke(stroke, (step % 100) / 100, (step % 37) / 37);
    expect(stroke.points.length).toBeLessThanOrEqual(1200); expect(JSON.stringify(liveSketch([stroke, stroke, stroke])).length).toBeLessThan(9000);
  });
});
