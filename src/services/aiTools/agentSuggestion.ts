import { useAgentSuggestionStore } from '../../stores/agentSuggestionStore';
import { hasCollabFeature } from '../../stores/collabStore';
import { useMediaStore } from '../../stores/mediaStore';
import { getEditorRepositorySession } from '../project/repository/transaction/editorMutationRuntime';
import { resolveAgentRequestId } from './agentTransaction';
import type { CallerContext } from './policy/types';
import { MODIFYING_TOOLS } from './types';

/** Requests whose edits go into a variant, for the person to take over clip by clip. */
const running = new Map<string, { variantId: string; originalId: string; created: boolean; edited: boolean }>();

/** Opens a variant for the request when the person asked for suggestions. One that is already open is used further. */
export async function beginAgentSuggestion(requestId: string): Promise<void> {
  if (!useAgentSuggestionStore.getState().suggest || !hasCollabFeature('assistants') || !hasCollabFeature('variants')) return;
  if (!getEditorRepositorySession()) throw new Error('Suggestions need an open project. Switch edits to Live or open a project.');
  const { compositions, activeCompositionId } = useMediaStore.getState(), active = compositions.find(comp => comp.id === activeCompositionId);
  if (!active) throw new Error('Open a composition first, or switch edits to Live.');
  if (active.variant) { running.set(requestId, { variantId: active.id, originalId: active.variant.of, created: false, edited: false }); return; }
  const variantId = await (await import('../collab/variants')).createVariant(active.id);
  if (!variantId) throw new Error('No variant could be made for the suggestion.');
  running.set(requestId, { variantId, originalId: active.id, created: true, edited: false });
}
/** Why an edit of a suggesting request must not run now: the person went back to the original meanwhile. */
export function suggestionRefusal(tool: string, callerContext: CallerContext, requestId?: string): string | null {
  if (!running.size || !MODIFYING_TOOLS.has(tool)) return null;
  const id = resolveAgentRequestId({ requestId, callerContext }), suggestion = id ? running.get(id) : undefined;
  if (!suggestion) return null;
  if (useMediaStore.getState().activeCompositionId === suggestion.originalId) return 'These edits are suggestions and belong into the variant, but its original is open. Nothing was changed. Open the variant to go on.';
  suggestion.edited = true;
  return null;
}
/** Shows what there is to take over. A variant nothing was done in goes away again. */
export async function endAgentSuggestion(requestId: string): Promise<void> {
  const suggestion = running.get(requestId);
  if (!suggestion) return;
  running.delete(requestId);
  const media = useMediaStore.getState(), { variantId, originalId, created, edited } = suggestion;
  if (edited) { (await import('../../stores/editReviewStore')).useEditReviewStore.setState({ view: 'variants' }); (await import('../../stores/dockStore')).useDockStore.getState().activatePanelType('history'); return; }
  if (!created || !media.compositions.some(comp => comp.id === variantId)) return;
  if (media.activeCompositionId === variantId) await media.openCompositionTab(originalId);
  useMediaStore.getState().removeComposition(variantId);
}
