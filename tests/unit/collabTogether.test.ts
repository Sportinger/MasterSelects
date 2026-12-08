import { afterEach, describe, expect, it, vi } from 'vitest';
import { entityKey } from '../../src/services/project/repository/domains/jsonBoundary';
import type { EntityDTO, JsonValue, RecordReference } from '../../src/services/project/repository/contracts';
import { readEditStory } from '../../src/services/project/repository/history/editStory';
import { keepsVerifiedSource } from '../../src/services/project/repository/transaction/domainAdapters/mediaAdapter';
import { markStandIn } from '../../src/services/mediaRuntime/remoteFile';
import { otherDevices, resolveRenderDevice } from '../../src/services/collab/stage/renderDevice';
import { useCollabStore } from '../../src/stores/collabStore';
import { usePresenceStore, type PresencePerson } from '../../src/stores/presenceStore';
import { useTimelineStore } from '../../src/stores/timeline';

useCollabStore.setState({ features: ['picture', 'show'] });

vi.mock('../../src/services/collab/editorCollab', () => ({ getActiveProject: () => ({ session: { coordinator: { repositoryId: 'r' } } }) }));

const dto = (value: JsonValue): EntityDTO => ({ type: 't', schemaVersion: 1, value, references: [], blobs: [] });
const clip = (startTime: number): EntityDTO => dto({ id: 'a', name: 'Interview', trackId: 'v1', startTime, duration: 5 });

describe('replay of a composition', () => {
  it('takes back one edit after another and leaves out background work and other compositions', async () => {
    const records: unknown[] = [], store = (payload: unknown): RecordReference => ({ hash: String(records.push(payload) - 1), segmentId: 's', offset: 0, length: 1 });
    const key = entityKey('clip', 'c', 'a'), clips = entityKey('membership', 'c', 'clips'), tracks = entityKey('membership', 'c', 'tracks'), track = entityKey('track', 'c', 'v1');
    const list = (item: string): EntityDTO => dto([{ $repositoryEntity: item }]);
    let parent: RecordReference | null = null, parentRevisionId: string | null = null;
    const revision = (revisionId: string, source: string, changes: [string, EntityDTO | null, EntityDTO | null][], author?: string): void => {
      parent = store({ revisionId, parentRevisionId, parent, label: revisionId, source, createdAt: 1, changes: changes.map(([entityKey, before, after]) => ({ entityKey, before: before && store(before), after: after && store(after) })), ...(author ? { author: { name: author, kind: 'person' } } : {}) });
      parentRevisionId = revisionId;
    };
    revision('add', 'user', [[key, null, clip(0)], [clips, null, list(key)]], 'Ann');
    revision('elsewhere', 'user', [[entityKey('clip', 'other', 'x'), null, clip(1)]]);
    revision('cache', 'background', [[key, clip(0), clip(0)]]);
    revision('move', 'user', [[key, clip(0), clip(8)]], 'Ben');
    const entities = new Map([[key, clip(8)], [clips, list(key)], [tracks, list(track)], [track, dto({ id: 'v1', type: 'video' })]]);
    const request = async (message: { type: string; reference?: RecordReference }): Promise<unknown> => message.type === 'revision' ? { reference: parent } : message.type === 'projection' ? { entities } : { payload: records[Number(message.reference!.hash)] };
    const { steps, older } = await readEditStory({ request } as never, 'move', 'c');
    expect(steps.map(step => [step.label, step.author, step.clips.map(item => item.start)])).toEqual([['add', 'Ann', [0]], ['move', 'Ben', [8]]]);
    expect(older).toBeNull();
  });
});

it('a preview from another device does not remove what the project knows about the original', () => {
  const verified = dto({ identityStatus: 'verified', byteLength: 9 }), media = { id: 'm' } as never;
  expect(keepsVerifiedSource(media, { id: 'm', file: markStandIn(new File(['x'], 'a')) } as never, verified)).toBe(true);
  expect(keepsVerifiedSource(media, { id: 'm', file: new File(['x'], 'a') } as never, verified)).toBe(false);
});

it('an export goes to a computer with the files unless the person chose otherwise', () => {
  const person = (memberId: string, role: string) => ({ memberId, name: memberId, role });
  const room = { peers: [{ deviceId: 'me', memberId: 'ann' }, { deviceId: 'studio', memberId: 'ann' }, { deviceId: 'guest', memberId: 'gus' }, { deviceId: 'b', memberId: 'ben' }], members: [person('ann', 'manage'), person('gus', 'view'), person('ben', 'edit')] };
  const state = { room, member: room.members[0], deviceId: 'me', exportOn: null } as never as Parameters<typeof resolveRenderDevice>[0] & object;
  expect(otherDevices(state)).toEqual([{ id: 'studio', name: 'Your other device' }, { id: 'b', name: 'ben’s computer' }]);
  const here = { id: 'm', file: new File(['x'], 'a') }, preview = { id: 'm', file: markStandIn(new File(['x'], 'a')) }, clips = [{ source: { mediaFileId: 'm' } }] as never;
  expect(resolveRenderDevice(state, [here] as never, clips)).toBeNull();
  expect(resolveRenderDevice(state, [preview] as never, clips)).toBe('studio');
  expect(resolveRenderDevice(state, [preview] as never, [])).toBeNull();
  expect(resolveRenderDevice({ ...state, exportOn: 'here' }, [preview] as never, clips)).toBeNull();
});

describe('show output', () => {
  afterEach(() => { usePresenceStore.setState({ people: [], output: false }); sessionStorage.clear(); });
  it('follows the newest cue of someone who may edit, once', async () => {
    const { setShowOutput, tickShowOutput } = await import('../../src/services/collab/showOutput');
    const person = (memberId: string, number: number, time: number) => ({ id: memberId, memberId, state: { cue: { number, action: 'show', compositionId: null, time } } }) as unknown as PresencePerson;
    useCollabStore.setState({ room: { peers: [], members: [{ memberId: 'ben', role: 'edit' }, { memberId: 'gus', role: 'comment' }] } as never });
    tickShowOutput(); setShowOutput(true);
    usePresenceStore.setState({ people: [person('ben', 1, 4), person('gus', 9, 7)] });
    expect(tickShowOutput().output?.cue).toBe(1);
    await vi.waitFor(() => expect(useTimelineStore.getState().playheadPosition).toBe(4));
    useTimelineStore.getState().setPlayheadPosition(2); tickShowOutput(); await Promise.resolve();
    expect(useTimelineStore.getState().playheadPosition).toBe(2);
  });
});
