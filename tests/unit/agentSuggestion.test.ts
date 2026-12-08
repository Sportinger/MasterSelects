import { beforeEach, describe, expect, it, vi } from 'vitest';

const media = vi.hoisted(() => ({ activeCompositionId: 'main', compositions: [{ id: 'main' }] as { id: string; variant?: { of: string } }[],
  openCompositionTab: vi.fn(async (id: string) => { media.activeCompositionId = id; }), removeComposition: vi.fn((id: string) => { media.compositions = media.compositions.filter(comp => comp.id !== id); }) }));
vi.mock('../../src/stores/mediaStore', () => ({ useMediaStore: { getState: () => media } }));
vi.mock('../../src/services/project/repository/transaction/editorMutationRuntime', () => ({ getEditorRepositorySession: () => ({}) }));
vi.mock('../../src/services/aiTools/agentTransaction', () => ({ resolveAgentRequestId: ({ requestId }: { requestId?: string }) => requestId ?? null }));
vi.mock('../../src/services/collab/variants', () => ({ createVariant: async (of: string) => { media.compositions.push({ id: 'var', variant: { of } }); media.activeCompositionId = 'var'; return 'var'; } }));
vi.mock('../../src/stores/dockStore', () => ({ useDockStore: { getState: () => ({ activatePanelType: vi.fn() }) } }));
import { beginAgentSuggestion, endAgentSuggestion, suggestionRefusal } from '../../src/services/aiTools/agentSuggestion';
import { useAgentSuggestionStore } from '../../src/stores/agentSuggestionStore';
import { useCollabStore } from '../../src/stores/collabStore';

describe('assistant suggestions', () => {
  beforeEach(() => { media.activeCompositionId = 'main'; media.compositions = [{ id: 'main' }]; useAgentSuggestionStore.setState({ suggest: true }); useCollabStore.setState({ features: ['assistants', 'variants'] }); });
  it('never edit the original, even when the person goes back to it meanwhile', async () => {
    await beginAgentSuggestion('r'); expect(media.activeCompositionId).toBe('var'); expect(suggestionRefusal('moveClip', 'chat', 'r')).toBeNull();
    media.activeCompositionId = 'main';
    expect(suggestionRefusal('moveClip', 'chat', 'r')).toContain('Nothing was changed'); expect(suggestionRefusal('getTimelineState', 'chat', 'r')).toBeNull(); expect(suggestionRefusal('moveClip', 'chat', 'other')).toBeNull();
    await endAgentSuggestion('r'); expect(media.compositions).toHaveLength(2); expect(suggestionRefusal('moveClip', 'chat', 'r')).toBeNull();
  });
  it('leave no variant behind when nothing was edited, and none is made while edits are live', async () => {
    await beginAgentSuggestion('r'); await endAgentSuggestion('r'); expect(media.compositions).toHaveLength(1); expect(media.activeCompositionId).toBe('main');
    useAgentSuggestionStore.setState({ suggest: false }); await beginAgentSuggestion('r'); expect(media.compositions).toHaveLength(1);
  });
});
