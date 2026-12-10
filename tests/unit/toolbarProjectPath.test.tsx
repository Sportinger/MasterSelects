import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ location: null as unknown, parent: null as unknown }));
vi.mock('../../src/services/project/repository/lifecycle/activeRepositorySession', () => ({
  getActiveRepositorySession: () => (state.location
    ? { location: state.location, opening: { writable: false, locationId: 'l' }, descriptor: { repositoryId: 'r' } }
    : null),
  getActiveRepositoryDirectory: () => null,
}));
vi.mock('../../src/services/project/projectPathFromHelper', () => ({ learnProjectPath: async () => null, onHelperConnected: () => () => {} }));
// The remembered parent folders live in the browser database; here one stored folder under 'projectsFolder'.
vi.mock('../../src/services/projectDB', () => ({
  projectDB: {
    listHandleKeys: async () => (state.parent ? ['projectsFolder'] : []),
    getStoredHandle: async () => state.parent,
  },
}));
vi.mock('../../src/services/project/core/projectRootAccess', async (original) => ({
  ...await original<typeof import('../../src/services/project/core/projectRootAccess')>(),
  resolveProjectRootMode: () => 'fsa',
}));

import { ToolbarProjectPath } from '../../src/components/common/toolbar/ToolbarProjectPath';
import { readSaveLocationsPopover, resetSaveLocationsPopoverForTests } from '../../src/components/common/toolbar/saveLocationsPopover';
import { useCollabStore } from '../../src/stores/collabStore';

describe('project path in the middle of the toolbar', () => {
  beforeEach(() => {
    state.location = null;
    state.parent = null;
    useCollabStore.setState({ roomId: null });
    resetSaveLocationsPopoverForTests();
  });
  afterEach(() => {
    cleanup();
    resetSaveLocationsPopoverForTests();
  });

  it('shows nothing without an open project', () => {
    const { container } = render(<ToolbarProjectPath isProjectOpen={false} projectName="No Project Open" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the last levels of the real path a native project knows', () => {
    state.location = { kind: 'native', path: '/home/me/Videos/Shows/The Last Replay' };
    render(<ToolbarProjectPath isProjectOpen projectName="The Last Replay" />);
    const path = screen.getByRole('button', { name: /The Last Replay\. Where this project is saved/ });
    expect(path).toHaveTextContent('Videos / Shows / The Last Replay / The Last Replay');
    // The whole path in the title where it is known.
    expect(path.title).toContain('Folder: /home/me/Videos/Shows/The Last Replay');
  });

  it('shows the projects folder above a picked folder only when the browser confirms it holds the project', async () => {
    const project = { kind: 'directory', name: 'The Last Replay' };
    state.location = { kind: 'fsa', handle: project };
    state.parent = { kind: 'directory', name: 'Shows', resolve: async (child: unknown) => (child === project ? ['The Last Replay'] : null) };
    vi.stubGlobal('showDirectoryPicker', vi.fn());
    render(<ToolbarProjectPath isProjectOpen projectName="The Last Replay" />);
    await act(async () => {});
    expect(screen.getByRole('button', { name: /Where this project is saved/ })).toHaveTextContent('Shows / The Last Replay / The Last Replay');
    // Three levels are not known yet: the folder-plus sign offers the path.
    expect(screen.getByRole('button', { name: 'Add path' })).toBeTruthy();

    cleanup();
    state.parent = { kind: 'directory', name: 'Elsewhere', resolve: async () => null };
    render(<ToolbarProjectPath isProjectOpen projectName="The Last Replay" />);
    await act(async () => {});
    // A lone folder with the project's own name shows once, not "The Last Replay / The Last Replay".
    expect(screen.getByRole('button', { name: /Where this project is saved/ })).toHaveTextContent(/^The Last Replay$/);
    expect(screen.getByRole('button', { name: 'Add path' })).toHaveTextContent('Add path');
    vi.unstubAllGlobals();
  });

  it('shortens a long name in the middle and keeps the full name in the title', () => {
    state.location = { kind: 'opfs', path: 'x' };
    const name = 'A really very long project name for the opening night of the show';
    render(<ToolbarProjectPath isProjectOpen projectName={name} />);
    const path = screen.getByRole('button');
    expect(path.textContent).toContain('…');
    expect(path.title.startsWith(name)).toBe(true);
    expect(path.title).toContain('Browser storage of this device');
  });

  it('opens the same window as Saved on a click', () => {
    state.location = { kind: 'opfs', path: 'x' };
    render(<ToolbarProjectPath isProjectOpen projectName="Show" />);
    fireEvent.click(screen.getByRole('button'));
    expect(readSaveLocationsPopover()).toMatchObject({ anchor: 'path', pinned: true });
  });
});
