// The rows of "Where this project is saved": one per place, each with an honest state.
// Pure, so every case is testable; the hook useSaveLocations gathers the inputs.

import type { CloudView } from '../../../services/collab/cloudStorage';
import { formatBytes } from '../../collab/formatBytes';
import type { ProjectPlace, SaveLocationKind } from '../../../services/project/saveLocations';
import type { SaveStatus } from './saveStatusModel';

export type SaveLocationState = 'saved' | 'saving' | 'unsaved' | 'no-access' | 'failed' | 'unknown' | 'not-here';

export interface SaveLocationRow {
  kind: SaveLocationKind;
  title: string;
  /** Where in that place: folder levels, "Browser storage", "Project and media". */
  where: string | null;
  state: SaveLocationState;
  stateLabel: string;
  detail: string | null;
  /** When it was last saved there, if known. */
  savedAt: number | null;
}

export interface SaveLocationInputs {
  status: SaveStatus | null;
  place: ProjectPlace | null;
  savedAt: number | null;
  cloud: {
    roomId: string | null;
    connection: 'offline' | 'joining' | 'live' | 'refused' | 'reload';
    waiting: number;
    signedIn: boolean;
    /** undefined: still asking the server; null: it gave no answer for this project. */
    view: CloudView | null | undefined;
  };
}

const NOT_HERE = 'Not here';

function localState(status: SaveStatus | null): Pick<SaveLocationRow, 'state' | 'stateLabel' | 'detail'> {
  if (!status) return { state: 'unknown', stateLabel: 'Unknown', detail: null };
  const label = status.label.replace(/ - .*$/, '');
  if ('reallow' in status) return { state: 'no-access', stateLabel: 'No access to the folder', detail: status.detail };
  if (status.phase === 'failed') return { state: 'failed', stateLabel: label, detail: status.detail };
  if (status.phase === 'saving') return { state: 'saving', stateLabel: 'Saving…', detail: status.detail };
  if (status.phase === 'unsaved') return { state: 'unsaved', stateLabel: label, detail: status.detail };
  return { state: 'saved', stateLabel: label === 'Browser recovery' ? 'Recovery copy' : 'Saved', detail: status.detail };
}

function folderRow(inputs: SaveLocationInputs): SaveLocationRow {
  const { place } = inputs;
  const title = place?.source === 'native-path' ? 'Folder on this computer' : 'Folder on this device';
  if (place?.kind !== 'folder') {
    return { kind: 'folder', title, where: null, state: 'not-here', stateLabel: NOT_HERE, detail: null, savedAt: null };
  }
  return { kind: 'folder', title, where: place.segments.join(' / '), ...localState(inputs.status), savedAt: inputs.savedAt };
}

function browserRow(inputs: SaveLocationInputs): SaveLocationRow {
  const { place } = inputs;
  const title = 'This browser';
  if (place?.kind !== 'browser') {
    return { kind: 'browser', title, where: null, state: 'not-here', stateLabel: NOT_HERE, detail: null, savedAt: null };
  }
  const where = place.source === 'browser-recovery'
    ? 'Recovery copy, not saved as a project yet'
    : place.source === 'browser-temporary'
      ? 'Temporary storage of this window'
      : 'Browser storage of this device';
  return { kind: 'browser', title, where, ...localState(inputs.status), savedAt: inputs.savedAt };
}

function cloudSizes(view: CloudView): string | null {
  const parts = [
    view.bytes !== null ? `project ${formatBytes(view.bytes)}` : null,
    view.tier === 'originals' && view.media?.bytes != null ? `media ${formatBytes(view.media.bytes)}` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

function cloudRow({ cloud }: SaveLocationInputs): SaveLocationRow {
  const base = { kind: 'cloud' as const, title: 'Cloud', savedAt: null };
  if (!cloud.roomId) {
    return { ...base, where: null, state: 'not-here', stateLabel: NOT_HERE, detail: 'This project is not shared.' };
  }
  if (cloud.view === undefined) return { ...base, where: null, state: 'unknown', stateLabel: 'Checking…', detail: null };
  if (cloud.view === null) {
    return {
      ...base, where: null, state: 'unknown', stateLabel: 'Cannot read',
      detail: cloud.signedIn
        ? 'The server gave no cloud state for this project.'
        : 'Sign in as a member of this project to see its cloud state.',
    };
  }
  if (cloud.view.tier === 'off') {
    return { ...base, where: null, state: 'not-here', stateLabel: NOT_HERE, detail: 'Shared from device to device; the cloud keeps no copy.' };
  }
  const where = cloud.view.tier === 'originals' ? 'Project and media' : 'Project';
  const sizes = cloudSizes(cloud.view);
  const standing = cloud.view.standing === 'read-only'
    ? ' Read-only in the cloud until the month is paid.'
    : cloud.view.standing === 'warning' || cloud.view.standing === 'grace'
      ? ' This month is not paid yet.'
      : '';
  const detail = (sizes ? `In the cloud: ${sizes}.` : '') + standing;
  if (cloud.connection === 'refused') return { ...base, where, state: 'no-access', stateLabel: 'No access', detail: detail || null };
  if (cloud.connection === 'reload') return { ...base, where, state: 'unsaved', stateLabel: 'Reload needed', detail: detail || null };
  if (cloud.connection !== 'live') return { ...base, where, state: 'unsaved', stateLabel: 'Not connected', detail: detail || null };
  if (cloud.waiting > 0) {
    return { ...base, where, state: 'saving', stateLabel: `${cloud.waiting} ${cloud.waiting === 1 ? 'edit' : 'edits'} to send`, detail: detail || null };
  }
  return { ...base, where, state: 'saved', stateLabel: 'Up to date', detail: detail || null };
}

/** Places that hold the project first, then the ones that do not ("Not here"), each kind once. */
export function buildSaveLocationRows(inputs: SaveLocationInputs): SaveLocationRow[] {
  const rows = [folderRow(inputs), browserRow(inputs), cloudRow(inputs)];
  return [...rows.filter((row) => row.state !== 'not-here'), ...rows.filter((row) => row.state === 'not-here')];
}
