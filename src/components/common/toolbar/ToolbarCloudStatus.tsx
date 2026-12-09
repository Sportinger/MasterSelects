import { openCloudTransfers, useCloudUploadFiles } from '../../../services/collab/media/cloudUploadFiles';
import { useCloudUploadSummary } from '../../../services/collab/media/cloudUploadSummary';

/**
 * One short line beside "Saved" while the open project keeps media in the cloud: how far this device is, a pause, or
 * the refusal. A click opens or closes the transfers window with the files and the reason.
 */
export function ToolbarCloudStatus() {
  const summary = useCloudUploadSummary(), open = useCloudUploadFiles(state => state.open);
  if (summary.state === 'off') return null;
  const phase = summary.state === 'refused' || summary.state === 'failed' ? 'failed' : summary.state === 'done' ? 'saved' : 'unsaved';
  return (
    <button className="toolbar-chip toolbar-save-status toolbar-cloud-status" data-phase={phase} type="button" aria-expanded={open}
      title={summary.why ?? 'Show what goes into the cloud from this device'}
      onPointerUp={event => event.currentTarget.blur()} onClick={() => openCloudTransfers(!open)}>
      <span aria-hidden="true" className="toolbar-save-status-dot" />
      <span role="status" aria-live="polite">{summary.line}</span>
    </button>
  );
}
