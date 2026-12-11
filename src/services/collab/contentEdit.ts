import { RepositoryError } from '../project/repository/contracts';
import { getEditorRepositorySession } from '../project/repository/transaction/editorMutationRuntime';
import type { LogicalEntityChange } from '../project/repository/transaction/ProjectTransactionCoordinator';
import { isTakingChanges, showPreview } from './editorCollab';
import { t } from '../../i18n';

/** One undoable edit made on the project content itself, then shown in the editor. Works shared and alone. */
export function editProjectContent(label: string, changes: readonly LogicalEntityChange[], source = 'user'): void {
  const session = getEditorRepositorySession();
  if (!session?.opening.writable) throw new RepositoryError('ownership', t('This project is read-only here.'));
  if (!isTakingChanges() || session.coordinator.hasOpenEdits()) throw new RepositoryError('conflict', t('Finish the running edit or export first.'));
  if (!changes.length) return;
  const { coordinator } = session, token = coordinator.begin(label, source);
  try { for (const { entityKey, after } of changes) coordinator.write(token, entityKey, after); coordinator.commit(token); }
  catch (error) { try { coordinator.cancel(token); } catch { /* Already ended. */ } throw error; }
  showPreview(changes, coordinator.getEntities());
}
