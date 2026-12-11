// What the Saved chip in the toolbar says, read from the open project's repository session.
import { getActiveRepositorySession, getRepositoryLifecycleState, isScratchRepository } from '../../../services/project/repository/lifecycle/editorRepositoryLifecycle';
import { isOpenedElsewhere, MOVED_PROJECT_DETAIL } from '../../../services/project/repository/lifecycle/movedProject';
import { describeBrowserStorageFailure } from '../../../services/project/core/browserStorageFailure';
import { FALLBACK_STORAGE_NOTICE, isBrowserStorageFallbackActive } from '../../../services/project/core/browserStorageRoot';
import { getFolderAccessPause } from '../../../services/project/folderAccess/folderAccessPause';
import { isRepositoryFilesMissingError } from '../../../services/project/repository/contracts';
import type { StoragePersistence } from '../../../services/project/permanentSave/permanentSaveOptions';
import { describeLowStorage, describeStorageFull, isStorageFullError } from '../../../services/project/permanentSave/storageSpace';
import { msg, t } from '../../../i18n';

/**
 * The chip's label is also data (`startsWith('Saved')`, the "Where" window strips the place after " - "), so it stays
 * English: a state and, after " - ", where the project lives, both marked with msg(). saveStatusText shows it.
 */
export function saveStatusText(label: string): string {
  const cut = label.indexOf(' - ');
  if (cut < 0) return t(label);
  return t('{status} - {where}', { status: t(label.slice(0, cut)), where: t(label.slice(cut + 3)) });
}

export function readSaveStatus(protectedStorage: StoragePersistence, freeStorage: number | null = null) {
  const session = getActiveRepositorySession();
  const lifecycle = getRepositoryLifecycleState();
  if (!session) return lifecycle.error
    ? { phase: 'failed', label: msg('Recovery unavailable'), detail: t('{reason} Changes are not saved in this browser.', { reason: t(describeBrowserStorageFailure(lifecycle.error) ?? lifecycle.error) }) }
    : { phase: 'saving', label: msg('Preparing recovery…'), detail: t('Browser recovery is starting. Changes are not saved yet.') };
  const state = session.coordinator.getStatus();
  // The IndexedDB fallback may vanish with the private window: say so and offer the archive export.
  const temporary = session.location.kind === 'opfs' && isBrowserStorageFallbackActive();
  const mayBeCleared = session.location.kind === 'opfs' && protectedStorage === false;
  const local = temporary ? ` - ${msg('Temporary storage')}` : session.location.kind !== 'opfs' ? ''
    : mayBeCleared ? ` - ${msg('Browser local, may be cleared')}` : ` - ${msg('Browser local')}`;
  if (session.previousVersion?.readOnly) return { phase: 'unsaved', label: msg('Read-only') + local,
    detail: t('An older version is open on this device only. Back to latest opens the newest version and connects to the others again.') };
  if (!session.opening.writable) return { phase: 'unsaved', label: msg('Read-only') + local, detail: isOpenedElsewhere(session) ? t(MOVED_PROJECT_DETAIL) : session.opening.ownershipReason
    ? t('This tab can browse history. {reason}', { reason: session.opening.recovery.warnings.at(-1) ?? t('This project location cannot be written.') })
    : t('This tab can browse history. Use Take over editing to edit here.') };
  // Not a failed save: the browser paused folder access and the changes wait in this tab.
  const access = getFolderAccessPause();
  if (access.project && session.opening.writable) return { phase: 'unsaved', label: msg('Access paused') + local, reallow: true,
    detail: t('Folder access was paused by the browser. Your changes are kept in this tab. Click to re-allow access and save them.') };
  const error = session.client?.error ?? state.error;
  // Retrying cannot bring deleted files back: say what happened and offer Save As instead.
  if (isRepositoryFilesMissingError(error)) return { phase: 'failed', label: msg('Project files missing'), saveAs: true,
    detail: t('Files of this project were moved or deleted on disk while it was open, so changes cannot be saved there. Your work is still in this tab: click to save it as a new project.') };
  // A full disk or browser storage: say so and what helps, not the browser's raw message.
  if (isStorageFullError(error)) return { phase: 'failed', label: msg('Storage full') + local, detail: t(describeStorageFull(session.location.kind)) };
  if (error || lifecycle.error) return { phase: 'failed', label: msg('Save failed') + local, detail: error?.message ?? lifecycle.error ?? t('Click to retry saving.') };
  if (state.confirmedSequence < state.appliedSequence || state.queuedBytes > 0) return { phase: 'saving', label: msg('Saving…') + local, detail: t('Saving your project changes.') };
  // Warned before a browser-local save fails for lack of space.
  const low = session.location.kind === 'opfs' ? describeLowStorage(freeStorage) : null;
  const savedLabel = isScratchRepository() ? msg('Browser recovery') : msg('Saved');
  if (low) return { phase: 'unsaved', label: `${savedLabel} - ${msg('storage almost full')}`, detail: t(low), saveAs: true };
  if (temporary) return { phase: 'unsaved', label: savedLabel + local, detail: t('{notice} Click to save it permanently.', { notice: t(FALLBACK_STORAGE_NOTICE) }), exportArchive: true };
  if (isScratchRepository()) return { phase: 'saved', label: msg('Browser recovery'), detail: mayBeCleared
    ? t('Your project is saved in this browser. The browser may clear this project when the disk is nearly full. Choose Save to select a project folder.')
    : t('Your project is saved in this browser. Choose Save to select a project folder.') };
  // The browser refused to protect its storage, so it may clear projects when the disk is full.
  if (mayBeCleared) return { phase: 'saved', label: msg('Saved') + local,
    detail: t('Your changes are saved in this browser. The browser may clear this project when the disk is nearly full. Save As puts a copy into a folder; a shared project moves there with Share, Move to a folder.') };
  return { phase: 'saved', label: msg('Saved') + local, detail: t('Your changes are saved. Press Ctrl+S to save your current workspace too.') };
}

export type SaveStatus = ReturnType<typeof readSaveStatus>;
