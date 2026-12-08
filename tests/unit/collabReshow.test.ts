import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const projection = vi.hoisted(() => ({ changes: vi.fn(), whole: vi.fn() }));
vi.mock('../../src/services/collab/editorProjection', async original => ({ ...await original<object>(), projectSharedChanges: projection.changes }));
vi.mock('../../src/services/project/repository/transaction/editorProjectionActivation', async original => ({ ...await original<object>(), activateRepositoryProjection: projection.whole }));

import { editorHooks } from '../../src/services/collab/editorCollab';
import type { RepositorySession } from '../../src/services/project/repository/RepositorySession';
import { useCollabStore } from '../../src/stores/collabStore';

let waiting: string[], editor: ReturnType<typeof editorHooks>;
/** As SharedProject shows a change: what fails goes back to the waiting ones. */
const show = (): void => { const changes = waiting; waiting = []; try { editor.hooks.project(changes as never); } catch { waiting = changes; editor.hooks.unshown?.(); } };
beforeEach(() => {
  vi.useFakeTimers(); projection.changes.mockReset(); projection.whole.mockReset(); waiting = ['change']; useCollabStore.setState({ messages: [] });
  const coordinator = { hasWaitingChanges: () => waiting.length > 0, hasOpenEdits: () => false, getEntities: () => new Map(), releaseShared: show,
    applyShared: () => { const changes = waiting; waiting = []; return changes; }, holdUnshown: (changes: string[]) => { waiting = changes; } };
  editor = editorHooks({ coordinator } as unknown as RepositorySession);
});
afterEach(() => { editor.stop(); vi.useRealTimers(); });

it('shows a change that failed once the same way again', async () => {
  projection.changes.mockImplementationOnce(() => { throw new Error('once'); });
  show(); await vi.advanceTimersByTimeAsync(1000);
  expect([waiting, projection.whole.mock.calls.length, useCollabStore.getState().messages]).toEqual([[], 0, []]);
});

it('opens the whole project again when a change keeps failing', async () => {
  projection.changes.mockImplementation(() => { throw new Error('always'); });
  show(); await vi.advanceTimersByTimeAsync(2000); await vi.dynamicImportSettled(); await vi.advanceTimersByTimeAsync(100);
  expect([waiting, projection.whole.mock.calls.length, useCollabStore.getState().messages]).toEqual([[], 1, []]);
});

it('tells the person when nothing helps, and keeps the change', async () => {
  projection.changes.mockImplementation(() => { throw new Error('always'); }); projection.whole.mockRejectedValue(new Error('always'));
  show(); await vi.advanceTimersByTimeAsync(2000); await vi.dynamicImportSettled(); await vi.advanceTimersByTimeAsync(100);
  expect(waiting).toEqual(['change']);
  expect(useCollabStore.getState().messages.map(message => message.text)).toEqual(['New edits cannot be shown here']);
});
