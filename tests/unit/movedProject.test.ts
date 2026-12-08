import { beforeEach, describe, expect, it, vi } from 'vitest';

// A project folder that was moved on disk opened read-only for good, because the browser still knew its old
// place. "Continue here" may register the new folder only when the old one provably no longer holds the project.

const state = vi.hoisted(() => ({ registered: 'fsa:old' as string | null, handles: new Map<string, unknown>(), lockFree: true, held: false, heldDuringMove: false }));
vi.mock('../../src/services/project/repository/backends/browserOwner', () => ({ readFsaLocationHandle: async (id: string) => state.handles.get(id) ?? null }));
vi.mock('../../src/services/project/repository/backends/repositoryLocationIdentity', () => ({
  readRegisteredRepositoryLocation: async () => state.registered,
  moveRepositoryLocationIdentity: async (_id: string, from: string, to: string) => {
    state.heldDuringMove = state.held;
    if (state.registered !== from) return false;
    state.registered = to; return true;
  },
}));
vi.mock('../../src/services/project/repository/lifecycle/repositoryLocations', () => ({
  backendForLocation: async (location: { id: string }) => ({
    locationId: location.id,
    acquireOwner: async () => {
      if (!state.lockFree) return null;
      state.held = true;
      return { assertOwned() {}, release: async () => { state.held = false; } };
    },
  }),
}));

import { claimMovedProject } from '../../src/services/project/repository/lifecycle/movedProject';

const PROJECT = JSON.stringify({ repositoryId: 'film' });
/** A disk folder; `files: null` is a folder that does not exist any more (or whose drive is not connected). */
function folder(files: Record<string, string> | null, permission: PermissionState = 'granted', answer: PermissionState = permission) {
  return {
    name: 'Film', queryPermission: async () => permission, requestPermission: vi.fn(async () => answer),
    async *keys() { if (!files) throw new DOMException('Gone', 'NotFoundError'); yield* Object.keys(files); },
    getFileHandle: async (name: string) => ({ getFile: async () => ({ arrayBuffer: async () => new TextEncoder().encode(files![name]).buffer }) }),
  };
}
const claim = (id = 'fsa:new') => claimMovedProject({ descriptor: { repositoryId: 'film' }, location: { id } } as never);

describe('continuing a project in the folder it was moved to', () => {
  beforeEach(() => { Object.assign(state, { registered: 'fsa:old', lockFree: true, held: false, heldDuringMove: false }); state.handles = new Map(); });

  it.each([
    ['the old folder is gone', folder(null)],
    ['the old folder is gone and the person allowed looking', folder(null, 'prompt', 'granted')],
    ['the old folder is empty', folder({})],
    ['another project is in the old folder', folder({ 'project.msrepo.json': JSON.stringify({ repositoryId: 'other' }), '.masterselects': '' })],
  ])('registers the new folder under the writer lock when %s', async (_case, old) => {
    state.handles.set('old', old);
    expect(await claim()).toBeNull();
    expect(state).toMatchObject({ registered: 'fsa:new', heldDuringMove: true, held: false });
  });

  it.each([
    ['the project is still in the old folder', folder({ 'project.msrepo.json': PROJECT, '.masterselects': '' }), 'This is a copy'],
    ['only its description is missing there', folder({ '.masterselects': '' }), 'cannot check'],
    ['its description is damaged there', folder({ 'project.msrepo.json': '{', '.masterselects': '' }), 'cannot check'],
    ['access to the old folder is refused', folder(null, 'prompt', 'denied'), 'Allow access'],
    ['the old folder is no longer known', undefined, 'cannot check'],
  ])('stays read-only when %s', async (_case, old, message) => {
    if (old) state.handles.set('old', old);
    expect(await claim()).toContain(message);
    expect(state).toMatchObject({ registered: 'fsa:old', held: false });
  });

  it('stays read-only while another tab edits the project', async () => {
    state.handles.set('old', folder(null)); state.lockFree = false;
    expect(await claim()).toContain('Another tab');
    expect(state.registered).toBe('fsa:old');
  });

  it('joins a tab that already continued in this folder', async () => {
    state.registered = 'fsa:new'; state.lockFree = false;
    expect(await claim()).toBeNull();
  });

  it('keeps the old folder read-only when its drive comes back', async () => {
    state.handles.set('old', folder(null));
    expect(await claim()).toBeNull();
    state.handles.set('new', folder({ 'project.msrepo.json': PROJECT, '.masterselects': '' }));
    expect(await claim('fsa:old')).toContain('This is a copy');
    expect(state.registered).toBe('fsa:new');
  });
});
