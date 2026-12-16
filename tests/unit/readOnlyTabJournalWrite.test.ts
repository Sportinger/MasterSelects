// Production 3.4.3 (iPad, /m): opening the phone assistant in a read-only tab switched the active chat
// workspace. That store write copied the conversation into a FlashBoard journal; the journal append ran
// after the store had already changed and threw "This project is read-only in this tab" into the sheet's
// effect, so the assistant crashed into its error boundary (react_caught). Conversation state is not an
// edit: a tab that may not write shows it unsaved and logs that, like a workspace view.
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.unmock('../../src/stores/mediaStore');
vi.unmock('../../src/services/fileSystemService');
vi.mock('../../src/stores/mediaStore/init', () => ({
  triggerTimelineSave: vi.fn(), establishTimelineCompositionSaveBaseline: vi.fn(),
}));

import { useFlashBoardStore } from '../../src/stores/flashboardStore';
import { ProjectTransactionCoordinator, type CoordinatorStorage } from '../../src/services/project/repository/transaction/ProjectTransactionCoordinator';
import { installEditorRepositorySession } from '../../src/services/project/repository/transaction/editorMutationRuntime';
import { RepositoryError, type EntityDTO } from '../../src/services/project/repository/contracts';
import { READ_ONLY_PROJECT_MESSAGE } from '../../src/services/editRejection';
import type { RepositorySession } from '../../src/services/project/repository/RepositorySession';

const initialFlashBoard = useFlashBoardStore.getState();
let cleanup: (() => void) | undefined;

function installSession(owned: () => boolean) {
  const publishJournal = vi.fn(async () => {});
  const storage = {
    publishRevision: async () => {}, publishNavigation: async () => {}, publishMetadata: async () => {}, publishJournal,
    loadProjection: async () => new Map<string, EntityDTO>(), getRevision: async () => null, getRedoChild: async () => null,
    flushViews: async () => {},
    // What WorkerCoordinatorStorage does in a tab that does not own the project.
    assertOwned: () => { if (!owned()) throw new RepositoryError('ownership', READ_ONLY_PROJECT_MESSAGE); },
  } as unknown as CoordinatorStorage;
  const coordinator = new ProjectTransactionCoordinator('read-only-tab', 'editor', storage, { canActivate: () => true, activate: async () => {} });
  const session = { opening: { writable: owned() }, coordinator, updateView: async () => 1 } as unknown as RepositorySession;
  cleanup = installEditorRepositorySession(session);
  return { publishJournal, coordinator };
}

function seedTwoChats(): [string, string] {
  const store = useFlashBoardStore.getState();
  const first = store.activeAIWorkspaceId;
  const second = store.createAIWorkspace({ kind: 'chat', title: 'Second chat' });
  return [first, second];
}

afterEach(() => {
  cleanup?.(); cleanup = undefined;
  useFlashBoardStore.setState(initialFlashBoard, true);
});

describe('conversation journals in a tab that may not write', () => {
  it('switching the active chat in a read-only tab switches it, saves nothing and does not throw', async () => {
    const [first, second] = seedTwoChats();
    useFlashBoardStore.getState().activateAIWorkspace(first);
    let owned = true;
    const { publishJournal, coordinator } = installSession(() => owned);
    owned = false;
    expect(() => useFlashBoardStore.getState().activateAIWorkspace(second)).not.toThrow();
    expect(useFlashBoardStore.getState().activeAIWorkspaceId).toBe(second);
    await coordinator.flush();
    expect(publishJournal).not.toHaveBeenCalled();
  });

  it('a writing tab still saves the conversation journals of the same switch', async () => {
    const [first, second] = seedTwoChats();
    useFlashBoardStore.getState().activateAIWorkspace(first);
    const { publishJournal, coordinator } = installSession(() => true);
    useFlashBoardStore.getState().activateAIWorkspace(second);
    await coordinator.flush();
    expect(publishJournal).toHaveBeenCalled();
    expect(publishJournal.mock.calls.map(call => String((call as unknown[])[0]))).toContain('flashboard/runtime/chatMessages');
  });

  it('other storage failures still surface', () => {
    const [first, second] = seedTwoChats();
    useFlashBoardStore.getState().activateAIWorkspace(first);
    const { coordinator } = installSession(() => true);
    vi.spyOn(coordinator, 'appendJournal').mockImplementation(() => { throw new RepositoryError('corrupt', 'Storage broke'); });
    expect(() => useFlashBoardStore.getState().activateAIWorkspace(second)).toThrow('Storage broke');
  });
});
