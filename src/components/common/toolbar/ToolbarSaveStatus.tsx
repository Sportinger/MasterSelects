import { useEffect, useState } from 'react';
import { getActiveRepositorySession, getRepositoryLifecycleState, isScratchRepository } from '../../../services/project/repository/lifecycle/editorRepositoryLifecycle';
import { isOpenedElsewhere, MOVED_PROJECT_DETAIL } from '../../../services/project/repository/lifecycle/movedProject';
import { describeBrowserStorageFailure } from '../../../services/project/core/browserStorageFailure';
import { FALLBACK_STORAGE_NOTICE, isBrowserStorageFallbackActive } from '../../../services/project/core/browserStorageRoot';
import { getFolderAccessPause } from '../../../services/project/folderAccess/folderAccessPause';
import { resumeFolderAccess } from '../../../services/project/folderAccess/folderAccessResume';
import { isRepositoryFilesMissingError } from '../../../services/project/repository/contracts';
import type { StoragePersistence } from '../../../services/project/permanentSave/permanentSaveOptions';
import { readStoragePersistence } from '../../../services/project/permanentSave/storagePersistence';
import { describeLowStorage, describeStorageFull, isStorageFullError, readFreeStorage } from '../../../services/project/permanentSave/storageSpace';
import './ToolbarSaveStatus.css';

/** The browser refused to protect its storage, so it may clear projects when the disk is full. */
const MAY_BE_CLEARED = ' The browser may clear this project when the disk is nearly full.';

function readStatus(protectedStorage: StoragePersistence, freeStorage: number | null = null) {
  const session = getActiveRepositorySession();
  const lifecycle = getRepositoryLifecycleState();
  if (!session) return lifecycle.error
    ? { phase: 'failed', label: 'Recovery unavailable', detail: (describeBrowserStorageFailure(lifecycle.error) ?? lifecycle.error) + ' Changes are not saved in this browser.' }
    : { phase: 'saving', label: 'Preparing recovery\u2026', detail: 'Browser recovery is starting. Changes are not saved yet.' };
  const state = session.coordinator.getStatus();
  // The IndexedDB fallback may vanish with the private window: say so and offer the archive export.
  const temporary = session.location.kind === 'opfs' && isBrowserStorageFallbackActive();
  const mayBeCleared = session.location.kind === 'opfs' && protectedStorage === false;
  const local = temporary ? ' - Temporary storage' : session.location.kind !== 'opfs' ? ''
    : mayBeCleared ? ' - Browser local, may be cleared' : ' - Browser local';
  if (session.previousVersion?.readOnly) return { phase: 'unsaved', label: 'Read-only' + local,
    detail: 'An older version is open on this device only. Back to latest opens the newest version and connects to the others again.' };
  if (!session.opening.writable) return { phase: 'unsaved', label: 'Read-only' + local, detail: isOpenedElsewhere(session) ? MOVED_PROJECT_DETAIL : session.opening.ownershipReason
    ? 'This tab can browse history. ' + (session.opening.recovery.warnings.at(-1) ?? 'This project location cannot be written.')
    : 'This tab can browse history. Use Take over editing to edit here.' };
  // Not a failed save: the browser paused folder access and the changes wait in this tab.
  const access = getFolderAccessPause();
  if (access.project && session.opening.writable) return { phase: 'unsaved', label: 'Access paused' + local, reallow: true,
    detail: 'Folder access was paused by the browser. Your changes are kept in this tab. Click to re-allow access and save them.' };
  const error = session.client?.error ?? state.error;
  // Retrying cannot bring deleted files back: say what happened and offer Save As instead.
  if (isRepositoryFilesMissingError(error)) return { phase: 'failed', label: 'Project files missing', saveAs: true,
    detail: 'Files of this project were moved or deleted on disk while it was open, so changes cannot be saved there. '
      + 'Your work is still in this tab: click to save it as a new project.' };
  // A full disk or browser storage: say so and what helps, not the browser's raw message.
  if (isStorageFullError(error)) return { phase: 'failed', label: 'Storage full' + local, detail: describeStorageFull(session.location.kind) };
  if (error || lifecycle.error) return { phase: 'failed', label: 'Save failed' + local, detail: error?.message ?? lifecycle.error ?? 'Click to retry saving.' };
  if (state.confirmedSequence < state.appliedSequence || state.queuedBytes > 0) return { phase: 'saving', label: 'Saving\u2026' + local, detail: 'Saving your project changes.' };
  // Warned before a browser-local save fails for lack of space.
  const low = session.location.kind === 'opfs' ? describeLowStorage(freeStorage) : null;
  if (low) return { phase: 'unsaved', label: (isScratchRepository() ? 'Browser recovery' : 'Saved') + ' - storage almost full', detail: low, saveAs: true };
  if (temporary) return { phase: 'unsaved', label: (isScratchRepository() ? 'Browser recovery' : 'Saved') + local, detail: FALLBACK_STORAGE_NOTICE + ' Click to save it permanently.', exportArchive: true };
  if (isScratchRepository()) return { phase: 'saved', label: 'Browser recovery', detail: 'Your project is saved in this browser.' + (mayBeCleared ? MAY_BE_CLEARED : '') + ' Choose Save to select a project folder.' };
  if (mayBeCleared) return { phase: 'saved', label: 'Saved' + local, detail: 'Your changes are saved in this browser.' + MAY_BE_CLEARED
    + ' Save As puts a copy into a folder; a shared project moves there with Share, Move to a folder.' };
  return { phase: 'saved', label: 'Saved' + local, detail: 'Your changes are saved. Press Ctrl+S to save your current workspace too.' };
}

export function ToolbarSaveStatus({ onSave, onSaveAs, onExportArchive }: { onSave: () => void; onSaveAs: () => void; onExportArchive: () => void }) {
  const [status, setStatus] = useState(() => readStatus(null));
  useEffect(() => {
    let protectedStorage: StoragePersistence = null, freeStorage: number | null = null;
    const check = () => {
      void readStoragePersistence().then(value => { protectedStorage = value; });
      void readFreeStorage().then(value => { freeStorage = value; });
    };
    const refresh = () => {
      const next = readStatus(protectedStorage, freeStorage);
      setStatus(previous => previous.label === next.label && previous.detail === next.detail ? previous : next);
    };
    const timer = setInterval(refresh, 500);
    // Not at once: the project asks for protection while it opens.
    const first = setTimeout(check, 3000);
    const checks = setInterval(check, 30_000);
    return () => { clearInterval(timer); clearTimeout(first); clearInterval(checks); };
  }, []);
  return (
    <button className="toolbar-chip toolbar-save-status" data-phase={status.phase} type="button"
      title={status.detail} disabled={status.phase === 'saving' || status.label.startsWith('Read-only')}
      onPointerUp={event => event.currentTarget.blur()} onClick={'reallow' in status ? () => { void resumeFolderAccess(); } : 'saveAs' in status ? onSaveAs : 'exportArchive' in status ? onExportArchive : onSave}>
      <span aria-hidden="true" className="toolbar-save-status-dot" />
      <span role="status" aria-live="polite">{status.label}</span>
    </button>
  );
}
