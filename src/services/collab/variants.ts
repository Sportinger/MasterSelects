import {
  adoptFromVariant,
  compareVariant,
  variantOf,
  type VariantAdoption,
  type VariantChange,
} from '../../collab/variants/compositionVariant';
import { hasCollabFeature } from '../../stores/collabStore';
import { useDockStore } from '../../stores/dockStore';
import { useMediaStore } from '../../stores/mediaStore';
import {
  beginEditorTransaction,
  cancelEditorTransaction,
  commitEditorTransaction,
  getEditorRepositorySession,
  ownsEditorTransaction,
  runEditorTransaction,
} from '../project/repository/transaction/editorMutationRuntime';
import { editProjectContent } from './contentEdit';
import { msg } from '../../i18n';

/** Makes a variant of a composition and opens it. */
export async function createVariant(compositionId: string): Promise<string | null> {
  const session = getEditorRepositorySession(),
    media = useMediaStore.getState(),
    original = media.compositions.find(comp => comp.id === compositionId);
  if (!session || !original || !hasCollabFeature('variants')) return null;
  const names = new Set(media.compositions.map(comp => comp.name));
  let number = 1;
  while (names.has(`${original.name} – Variant ${number}`)) number++;
  const token = beginEditorTransaction(msg('Create variant'));
  let copy: ReturnType<typeof media.duplicateComposition> = null;
  try {
    copy = runEditorTransaction(token, () =>
      media.duplicateComposition(compositionId, { name: `${original.name} – Variant ${number}` }),
    );
    if (copy) {
      const { id } = copy;
      runEditorTransaction(token, () =>
        media.updateComposition(id, { variant: variantOf(session.coordinator.getEntities(), compositionId, id) }),
      );
    }
    commitEditorTransaction(token);
  } catch (error) {
    if (ownsEditorTransaction(token)) cancelEditorTransaction(token);
    throw error;
  }
  if (copy) await media.openCompositionTab(copy.id);
  return copy?.id ?? null;
}
export function readVariantChanges(variantId: string): VariantChange[] {
  const session = getEditorRepositorySession();
  return session ? compareVariant(session.coordinator.getEntities(), variantId) : [];
}
/** Takes clips of a variant into the original. One undo step. */
export function adoptVariantClips(variantId: string, clips: readonly string[]): VariantAdoption {
  const session = getEditorRepositorySession();
  if (!session || !hasCollabFeature('variants')) return { writes: [], clips: [], blocked: [] };
  const adoption = adoptFromVariant(session.coordinator.getEntities(), variantId, clips);
  if (!adoption.blocked.length)
    editProjectContent(
      adoption.clips.length === 1 ? msg('Take clip from variant') : `Take ${adoption.clips.length} clips from variant`,
      adoption.writes,
    );
  return adoption;
}
/** The original and the variant beside each other. */
export function showVariantBesideOriginal(variantId: string, originalId: string): void {
  const activeId = useMediaStore.getState().activeCompositionId,
    dock = useDockStore.getState();
  // The normal preview already shows the open one.
  for (const id of [originalId, variantId]) if (id !== activeId) dock.addPreviewPanel(id);
}
