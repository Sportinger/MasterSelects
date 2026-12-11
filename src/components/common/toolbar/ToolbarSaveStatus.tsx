import { useEffect, useState } from 'react';
import type { StoragePersistence } from '../../../services/project/permanentSave/permanentSaveOptions';
import { readStoragePersistence } from '../../../services/project/permanentSave/storagePersistence';
import { readFreeStorage } from '../../../services/project/permanentSave/storageSpace';
import { resumeFolderAccess } from '../../../services/project/folderAccess/folderAccessResume';
import { readSaveStatus as readStatus, saveStatusText, type SaveStatus } from './saveStatusModel';
import { ToolbarSaveLocations } from './ToolbarSaveLocations';
import { hoverEnter, hoverLeave, togglePinned } from './saveLocationsPopover';
import './ToolbarSaveStatus.css';
import { t } from '../../../i18n';

type SaveHandlers = { onSave: () => void; onSaveAs: () => void; onExportArchive: () => void };

/** What a click on the chip does in this state, also offered in the "Where this project is saved" window. */
function chipAction(status: SaveStatus, { onSave, onSaveAs, onExportArchive }: SaveHandlers) {
  if ('reallow' in status) return { label: t('Allow folder access'), run: () => { void resumeFolderAccess(); } };
  if ('saveAs' in status) return { label: t('Save as new project'), run: onSaveAs };
  if ('exportArchive' in status) return { label: t('Save permanently'), run: onExportArchive };
  return { label: t('Save now'), run: onSave };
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
  const action = chipAction(status, { onSave, onSaveAs, onExportArchive });
  const disabled = status.phase === 'saving' || status.label.startsWith('Read-only');
  // Plainly saved: the click shows where. Every other state keeps its rescue action on the click; hover shows where.
  const opensLocations = status.phase === 'saved' && status.label.startsWith('Saved');
  return (
    <>
      <button className="toolbar-chip toolbar-save-status" data-phase={status.phase} type="button"
        data-save-locations-anchor="status" aria-haspopup={opensLocations ? 'dialog' : undefined}
        title={status.detail} disabled={disabled}
        onPointerEnter={event => hoverEnter('status', event.pointerType)} onPointerLeave={event => hoverLeave(event.pointerType)}
        onPointerUp={event => event.currentTarget.blur()} onClick={opensLocations ? () => togglePinned('status') : action.run}>
        <span aria-hidden="true" className="toolbar-save-status-dot" />
        <span role="status" aria-live="polite">{saveStatusText(status.label)}</span>
      </button>
      <ToolbarSaveLocations action={{ ...action, disabled }} status={status} />
    </>
  );
}
