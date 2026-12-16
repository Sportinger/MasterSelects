import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// 2026-12: relinking "halle_raum.glb" of project "frida" opened another project's media folder
// ("MS UTE Media/Originale"), because every project shared one picker id and no handle was left.
const projectFolder = { kind: 'directory', name: 'frida' };
const mocks = vi.hoisted(() => ({
  files: [] as Array<Record<string, unknown>>,
  roots: [] as Array<Record<string, unknown>>,
  session: null as unknown,
  registerRoot: vi.fn(),
  scanRaw: vi.fn(async () => new Map()),
  apply: vi.fn(async () => true),
  matchIds: new Set<string>(),
}));

vi.mock('../../src/stores/mediaStore', () => ({ useMediaStore: () => ({ files: mocks.files }) }));
vi.mock('../../src/services/project/ProjectFileService', () => ({
  projectFileService: {
    isProjectOpen: () => true,
    activeBackend: 'fsa',
    scanRawFolder: mocks.scanRaw,
    scanProjectFolder: async () => new Map(),
  },
}));
vi.mock('../../src/services/project/repository/transaction/editorMutationRuntime', () => ({
  getEditorRepositorySession: () => mocks.session,
  runEditorBatch: async (_label: string, run: () => Promise<void>) => run(),
}));
vi.mock('../../src/services/project/relinkMedia', () => ({
  applyRelinkMatch: mocks.apply,
  createRelinkCandidateMapFromFiles: () => new Map(),
  createRelinkCandidateMapFromHandles: async () => new Map(),
  findRelinkMatch: (file: { id: string }) => (mocks.matchIds.has(file.id) ? {} : null),
  mediaNeedsRelink: () => true,
  setRelinkHandleSource: vi.fn(),
}));
vi.mock('../../src/services/project/mediaSourceRoots', () => ({
  checkSourceRootFolder: async () => ({ holds: true }),
  getProjectMediaSourceRootStates: async () => mocks.roots,
  registerProjectMediaSourceRoot: mocks.registerRoot,
  registerProjectMediaSourceRootDescriptor: vi.fn(),
  requestProjectMediaSourceRootAccess: async (root: { handle: unknown }) => root.handle ?? null,
}));

import { RelinkDialog } from '../../src/components/common/RelinkDialog';
import { projectPickerId } from '../../src/services/project/pickerMemory';

const mediaId = projectPickerId('media', 'lineage-frida');
const pickedFolder = { kind: 'directory', name: 'venue', values: async function* values() { /* empty */ } };
const showDirectoryPicker = vi.fn();
const showOpenFilePicker = vi.fn();

beforeEach(() => {
  localStorage.clear();
  mocks.matchIds.clear();
  mocks.files = [
    { id: 'raum', name: 'halle_raum.glb', sourceRootId: 'root-venue', sourceRelativePath: 'halle_raum.glb' },
    { id: 'decke', name: 'halle_decke.glb', sourceRootId: 'root-venue', sourceRelativePath: 'halle_decke.glb' },
  ];
  mocks.roots = [{ id: 'root-venue', name: 'venue', handle: null, permission: 'missing' }];
  mocks.session = { descriptor: { repositoryId: 'repo-frida', lineageId: 'lineage-frida' }, location: { kind: 'fsa', handle: projectFolder } };
  mocks.registerRoot.mockResolvedValue({ id: 'root-venue', name: 'venue' });
  showDirectoryPicker.mockResolvedValue(pickedFolder);
  showOpenFilePicker.mockResolvedValue([]);
  Object.assign(window, { showDirectoryPicker, showOpenFilePicker });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  delete (window as { showOpenFilePicker?: unknown }).showOpenFilePicker;
});

describe('RelinkDialog pickers', () => {
  it('keeps the matched batch while each relink publishes a new media list', async () => {
    const onClose = vi.fn();
    const view = render(<RelinkDialog onClose={onClose} />);
    await screen.findByText(/Pick the folder that contains/);
    mocks.matchIds.add('raum');
    mocks.matchIds.add('decke');
    await act(async () => { fireEvent.click(screen.getByText('Search Folder...')); });
    let finish!: (ok: boolean) => void;
    mocks.apply.mockImplementationOnce(() => new Promise<boolean>(resolve => { finish = resolve; }));
    fireEvent.click(screen.getByText('Apply (2)'));
    mocks.files = mocks.files.slice(1);
    view.rerender(<RelinkDialog onClose={onClose} />);
    expect(screen.getByText('Reconnecting media…')).toBeTruthy();
    expect(mocks.scanRaw).toHaveBeenCalledTimes(1);
    await act(async () => { finish(true); });
    expect(mocks.apply).toHaveBeenCalledTimes(2);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('names the folder to pick and starts a never relinked project in its own folder, then in its own memory', async () => {
    render(<RelinkDialog onClose={() => undefined} />);
    expect(await screen.findByText('Pick the folder that contains “halle_raum.glb” (was: “venue”).')).toBeTruthy();

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Search Folder...' })); });
    expect(showDirectoryPicker).toHaveBeenLastCalledWith({ id: mediaId, mode: 'read', startIn: projectFolder });

    // Once this id picked a folder, Chrome reopens it; a startIn handle would override that memory.
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Search Folder...' })); });
    expect(showDirectoryPicker).toHaveBeenLastCalledWith({ id: mediaId, mode: 'read' });
  });

  it('uses the same project id for Reconnect <folder> and a different id for another project', async () => {
    render(<RelinkDialog onClose={() => undefined} />);
    const reconnect = await screen.findByRole('button', { name: /Reconnect venue/ });
    await act(async () => { fireEvent.click(reconnect); });
    expect(showDirectoryPicker).toHaveBeenLastCalledWith({ id: mediaId, mode: 'read', startIn: projectFolder });
    cleanup();

    mocks.session = { descriptor: { repositoryId: 'repo-ute', lineageId: 'lineage-ute' }, location: { kind: 'fsa', handle: projectFolder } };
    render(<RelinkDialog onClose={() => undefined} />);
    const search = await screen.findByRole('button', { name: 'Search Folder...' });
    await act(async () => { fireEvent.click(search); });
    expect(showDirectoryPicker.mock.lastCall?.[0]?.id).toBe(projectPickerId('media', 'lineage-ute'));
    expect(showDirectoryPicker.mock.lastCall?.[0]?.id).not.toBe(mediaId);
  });

  it('starts in a remembered source folder, which beats the project folder', async () => {
    const remembered = { kind: 'directory', name: 'venue' };
    mocks.roots = [{ id: 'root-venue', name: 'venue', handle: remembered, permission: 'prompt' }];
    render(<RelinkDialog onClose={() => undefined} />);
    await screen.findByRole('button', { name: /Reconnect venue/ });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Search Folder...' })); });
    expect(showDirectoryPicker).toHaveBeenLastCalledWith({ id: mediaId, mode: 'read', startIn: remembered });
  });

  it('gives the single-file picker the project id too', async () => {
    render(<RelinkDialog onClose={() => undefined} />);
    await screen.findByText(/Pick the folder that contains/);
    await act(async () => { fireEvent.click(screen.getByText('halle_raum.glb')); });
    expect(showOpenFilePicker).toHaveBeenLastCalledWith({ multiple: true, excludeAcceptAllOption: false, id: mediaId, startIn: projectFolder });
  });

  // 2026-12: after one file from Downloads was relinked, the folder dialog opened on its own and Chrome refused Downloads.
  it('locates one file by its button and searches its folder only on request', async () => {
    const picked = { kind: 'file', name: 'halle_raum.glb' };
    showOpenFilePicker.mockResolvedValue([picked]);
    mocks.matchIds.add('raum');
    render(<RelinkDialog onClose={() => undefined} />);
    await screen.findByText(/Pick the folder that contains/);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Locate file halle_raum.glb' })); });
    expect(showOpenFilePicker).toHaveBeenCalledTimes(1);
    expect(screen.getByText('1 missing · 1 found')).toBeTruthy();
    expect(showDirectoryPicker).not.toHaveBeenCalled();

    showDirectoryPicker.mockRejectedValue(new DOMException('The user aborted a request.', 'AbortError'));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Search the folder of “halle_raum.glb”...' })); });
    expect(showDirectoryPicker).toHaveBeenCalledExactlyOnceWith({ id: mediaId, mode: 'read', startIn: picked });
    expect(screen.getByRole('alert').textContent).toBe('The browser does not allow whole folders like Downloads, Documents or Desktop. Choose the files themselves or a subfolder.');
    expect(screen.getByText('1 missing · 1 found')).toBeTruthy();
  });

  it.each(['Search Folder...', /Reconnect venue/])('explains a refused folder after %s', async (name) => {
    showDirectoryPicker.mockRejectedValue(new DOMException('The user aborted a request.', 'AbortError'));
    render(<RelinkDialog onClose={() => undefined} />);
    const button = await screen.findByRole('button', { name });
    await act(async () => { fireEvent.click(button); });
    expect(screen.getByRole('alert').textContent).toContain('does not allow whole folders like Downloads');
  });

  it('says so when a chosen file matches nothing', async () => {
    showOpenFilePicker.mockResolvedValue([{ kind: 'file', name: 'other.glb' }]);
    render(<RelinkDialog onClose={() => undefined} />);
    await screen.findByText(/Pick the folder that contains/);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Locate file halle_raum.glb' })); });
    expect(screen.getByRole('alert').textContent).toBe('“other.glb” does not match the missing media.');
  });

  it('keeps the shared id where no project is open', async () => {
    mocks.session = null;
    render(<RelinkDialog onClose={() => undefined} />);
    const search = await screen.findByRole('button', { name: 'Search Folder...' });
    await act(async () => { fireEvent.click(search); });
    await waitFor(() => expect(showDirectoryPicker).toHaveBeenLastCalledWith({ id: 'ms-media-reconnect', mode: 'read' }));
  });
});
