// Leave the phone editor for the full desktop editor with the same project. The project is saved
// first, so the reload never loses work; a failed save keeps the user here with a reason.

import { openFullEditorFromPhone } from '../../../routing/phoneEntry';
import { Logger } from '../../../services/logger';
import { projectFileService } from '../../../services/project/ProjectFileService';
import { saveCurrentProject } from '../../../services/projectSync';
import { describeEditorSwitchBlocker } from '../../../services/project/editorSwitchGuard';
import { getActiveRepositorySession } from '../../../services/project/repository/lifecycle/editorRepositoryLifecycle';
import { t } from '../../../i18n';

const log = Logger.create('PhoneFullEditor');

export type PhoneFullEditorResult = { ok: true } | { ok: false; message: string };

export async function saveAndOpenFullEditor(): Promise<PhoneFullEditorResult> {
  const blocker = describeEditorSwitchBlocker();
  if (blocker) return { ok: false, message: blocker };
  try {
    // A read-only tab has nothing of its own to save.
    const writable = getActiveRepositorySession()?.opening.writable !== false;
    if (projectFileService.isProjectOpen() && writable && !await saveCurrentProject({ source: 'manual' })) {
      return { ok: false, message: t('The project could not be saved, so the phone editor stays open. Check the save status and try again.') };
    }
  } catch (failure) {
    log.error('Saving before the full editor failed', failure);
    return { ok: false, message: t('The project could not be saved. {error}', { error: failure instanceof Error ? failure.message : String(failure) }) };
  }
  openFullEditorFromPhone();
  return { ok: true };
}
