// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { aggregateWrites, readAggregate, type EntityWrite } from '../../src/collab/operations/aggregate';
import { adoptFromVariant, compareVariant, variantOf } from '../../src/collab/variants/compositionVariant';
import { describeNotice, reviewOf } from '../../src/services/collab/noticeText';
import type { EntityDTO, EntityKey, JsonValue } from '../../src/services/project/repository/contracts';
import { useEditReviewStore } from '../../src/stores/editReviewStore';
import { COMP, Draft, brokenRules, clipValue, fieldOf, layout, timelineProject } from '../helpers/collab/timelineFixture';

type Entities = Map<EntityKey, EntityDTO>;
const base = timelineProject([['a', 'v1', 0, 5], ['b', 'v1', 5, 5], ['c', 'v1', 10, 5]]);
const write = (entities: Entities, writes: readonly EntityWrite[]): Entities => { const next = new Map(entities); for (const { entityKey, after } of writes) if (after) next.set(entityKey, after); else next.delete(entityKey); return next; };
const edit = (entities: Entities, change: (draft: Draft) => Draft): Entities => [...change(new Draft(entities)).changes].reduce((state, [key, next]) => write(state, aggregateWrites(state, key, next)), entities);
/** `original` beside a variant that looks like `copy`, both made from `base`. */
function withVariant(original: Entities, copy: Entities): Entities {
  const result = new Map(original), rename = (text: string): string => text.replaceAll(`/${COMP}/`, '/var/').replaceAll(`project/${COMP}`, 'project/var');
  for (const [key, entity] of copy) if (rename(key) !== key) result.set(rename(key), JSON.parse(rename(JSON.stringify(entity))) as EntityDTO);
  const key = 'composition/project/var', composition = readAggregate(result, key)!;
  return write(result, aggregateWrites(result, key, { ...composition, value: { ...composition.value as Record<string, JsonValue>, id: 'var', variant: variantOf(base, COMP, COMP) as unknown as JsonValue } }));
}
const take = (entities: Entities, ids: string[]) => { const adoption = adoptFromVariant(entities, 'var', ids); return { ...adoption, entities: write(entities, adoption.writes) }; };

describe('variants of a composition', () => {
  it('lists what the variant changed and leaves out what only the original changed', () => {
    const project = withVariant(edit(base, draft => draft.patch('a', { color: 'green' })), edit(base, draft => draft.patch('b', { color: 'red' }).remove('c').add(clipValue('n', 'v1', 20, 2))));
    expect(compareVariant(project, 'var').map(({ clipId, kind, content, timing, conflict }) => [clipId, kind, content, timing, conflict])).toEqual([['b', 'changed', true, false, false], ['c', 'removed', true, true, false], ['n', 'added', true, true, false]]);
  });
  it('takes over one clip, keeps where the original moved it meanwhile, and does not list it again', () => {
    const { entities, clips } = take(withVariant(edit(base, draft => draft.patch('c', { startTime: 30 })), edit(base, draft => draft.patch('c', { color: 'red' }).patch('b', { color: 'blue' }))), ['c']);
    expect(clips).toEqual(['c']); expect(fieldOf(entities, 'c', 'color')).toBe('red'); expect(fieldOf(entities, 'b', 'color')).toBe('none'); expect(layout(entities)).toBe('a@0+5 b@5+5 c@30+5');
    expect(compareVariant(entities, 'var').map(change => change.clipId)).toEqual(['b']);
    expect(compareVariant(edit(entities, draft => draft.patch('c', { color: 'green' })), 'var').map(change => change.clipId)).toEqual(['b']);
  });
  it('takes the clips along that make room or are linked', () => {
    const swapped = take(withVariant(base, edit(base, draft => draft.patch('a', { startTime: 5 }).patch('b', { startTime: 0 }))), ['a']);
    expect(swapped.clips.toSorted()).toEqual(['a', 'b']); expect(layout(swapped.entities)).toBe('b@0+5 a@5+5 c@10+5'); expect(brokenRules(swapped.entities)).toEqual([]);
    const linked = take(withVariant(base, edit(base, draft => draft.add(clipValue('v', 'v1', 20, 2, { linkedClipId: 's' })).add(clipValue('s', 'a1', 20, 2, { linkedClipId: 'v' })))), ['v']);
    expect(linked.clips.toSorted()).toEqual(['s', 'v']);
  });
  it('marks what both changed, and takes nothing over when the original is in the way', () => {
    const both = withVariant(edit(base, draft => draft.patch('b', { color: 'green' })), edit(base, draft => draft.patch('b', { color: 'red' })));
    expect(compareVariant(both, 'var')).toMatchObject([{ clipId: 'b', conflict: true }]);
    const blocked = take(withVariant(edit(base, draft => draft.add(clipValue('x', 'v1', 20, 5))), edit(base, draft => draft.add(clipValue('n', 'v1', 22, 5)))), ['n']);
    expect(blocked.blocked).toEqual(['x']); expect(blocked.writes).toEqual([]);
  });
});

describe('list of edits that were not applied', () => {
  const storage = new Map<string, string>();
  beforeEach(() => { storage.clear(); Object.assign(globalThis, { localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) } }); });
  it('survives a reload per room and can make the edit again', () => {
    const body = { rules: 1, label: 'Add', source: 'user', createdAt: 1, steps: [] }, notice = { kind: 'rejected', label: 'Add', code: 'overlap', entities: ['clip/comp/x'], body } as const;
    useEditReviewStore.getState().open('one');
    useEditReviewStore.getState().add({ id: '1', at: 1, ...describeNotice({ ...notice, entities: [...notice.entities] }), ...reviewOf({ ...notice, entities: [...notice.entities] })! });
    useEditReviewStore.getState().open('two'); expect(useEditReviewStore.getState().items).toEqual([]);
    useEditReviewStore.getState().open('one'); expect(useEditReviewStore.getState().items).toMatchObject([{ id: '1', entities: ['clip/comp/x'], again: body }]);
    useEditReviewStore.getState().remove('1'); expect(storage.size).toBe(0);
  });
});
