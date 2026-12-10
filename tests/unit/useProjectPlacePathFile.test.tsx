import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  writable: true,
  file: null as string | null,
  handle: { kind: 'directory', name: 'Frida Trailer' },
}));
vi.mock('../../src/services/project/repository/lifecycle/activeRepositorySession', () => ({
  getActiveRepositorySession: () => ({
    location: location(),
    opening: { writable: state.writable, locationId: 'loc' },
    descriptor: { repositoryId: 'repo' },
  }),
}));
const fixed = { kind: 'fsa', handle: state.handle };
function location() {
  return fixed;
}
const writePathFile = vi.hoisted(() => vi.fn(async () => true));
vi.mock('../../src/services/project/projectPathFile', () => ({
  readPathFile: async () => state.file,
  writePathFile,
  subscribePathFile: () => () => {},
  pathFileVersion: () => 0,
}));
vi.mock('../../src/services/project/projectPathFromHelper', () => ({ learnProjectPath: async () => null, onHelperConnected: () => () => {} }));
vi.mock('../../src/services/projectDB', () => ({ projectDB: { listHandleKeys: async () => [], getStoredHandle: async () => null } }));

import { useProjectPlace } from '../../src/components/common/toolbar/useProjectPlace';
import { saveEnteredPath } from '../../src/services/project/enteredProjectPath';

const flush = () => act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); });

describe('the project path recorded in the folder, from the toolbar', () => {
  beforeEach(() => {
    localStorage.clear();
    writePathFile.mockClear();
    state.writable = true;
    state.file = null;
  });

  it('shows a path found in the folder without asking, and writes nothing then', async () => {
    state.file = '/home/me/Shows/Frida Trailer';
    const { result } = renderHook(() => useProjectPlace());
    await flush();
    expect(result.current).toMatchObject({ source: 'folder-file', segments: ['home', 'me', 'Shows', 'Frida Trailer'].slice(-3) });
    expect(writePathFile).not.toHaveBeenCalled();
  });

  it('records a path entered in this browser in the folder, only from the tab that writes the project', async () => {
    saveEnteredPath({ repositoryId: 'repo', locationId: 'loc' }, '/home/me/Videos/Frida Trailer');
    renderHook(() => useProjectPlace());
    await flush();
    expect(writePathFile).toHaveBeenCalledWith(state.handle, '/home/me/Videos/Frida Trailer');

    writePathFile.mockClear();
    state.writable = false;
    renderHook(() => useProjectPlace());
    await flush();
    expect(writePathFile).not.toHaveBeenCalled();
  });
});
