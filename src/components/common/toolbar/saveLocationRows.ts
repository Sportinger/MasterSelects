// The rows of "Where this project is saved": one per place, each with an honest state.
// Pure, so every case is testable; the hook useSaveLocations gathers the inputs.

import type { CloudView } from '../../../services/collab/cloudStorage';
import { formatBytes } from '../../collab/formatBytes';
import type { ProjectPlace, SaveLocationKind } from '../../../services/project/saveLocations';
import type { SaveStatus } from './saveStatusModel';
import { t, plural } from '../../../i18n';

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

const NOT_HERE = t('Not here');

function localState(status: SaveStatus | null): Pick<SaveLocationRow, 'state' | 'stateLabel' | 'detail'> {
  if (!status) return { state: 'unknown', stateLabel: t('Unknown'), detail: null };
  // The status label is English data (saveStatusModel marks it with msg()); the state before " - " is shown translated.
  const label = status.label.replace(/ - .*$/, '');
  if ('reallow' in status) return { state: 'no-access', stateLabel: t('No access to the folder'), detail: status.detail };
  if (status.phase === 'failed') return { state: 'failed', stateLabel: t(label), detail: status.detail };
  if (status.phase === 'saving') return { state: 'saving', stateLabel: t('Saving…'), detail: status.detail };
  if (status.phase === 'unsaved') return { state: 'unsaved', stateLabel: t(label), detail: status.detail };
  return { state: 'saved', stateLabel: label === 'Browser recovery' ? t('Recovery copy') : t('Saved'), detail: status.detail };
}

function folderRow(inputs: SaveLocationInputs): SaveLocationRow {
  const { place } = inputs;
  const title = place?.source === 'native-path' ? t('Folder on this computer') : t('Folder on this device');
  if (place?.kind !== 'folder') {
    return { kind: 'folder', title, where: null, state: 'not-here', stateLabel: NOT_HERE, detail: null, savedAt: null };
  }
  return { kind: 'folder', title, where: place.segments.join(' / '), ...localState(inputs.status), savedAt: inputs.savedAt };
}

function browserRow(inputs: SaveLocationInputs): SaveLocationRow {
  const { place } = inputs;
  const title = t('This browser');
  if (place?.kind !== 'browser') {
    return { kind: 'browser', title, where: null, state: 'not-here', stateLabel: NOT_HERE, detail: null, savedAt: null };
  }
  const where = place.source === 'browser-recovery'
    ? t('Recovery copy, not saved as a project yet')
    : place.source === 'browser-temporary'
      ? t('Temporary storage of this window')
      : t('Browser storage of this device');
  return { kind: 'browser', title, where, ...localState(inputs.status), savedAt: inputs.savedAt };
}

function cloudSizes(view: CloudView): string | null {
  const parts = [
    view.bytes !== null ? t('project {size}', { size: formatBytes(view.bytes) }) : null,
    view.tier === 'originals' && view.media?.bytes != null ? t('media {size}', { size: formatBytes(view.media.bytes) }) : null,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

function cloudRow({ cloud }: SaveLocationInputs): SaveLocationRow {
  const base = { kind: 'cloud' as const, title: t('Cloud'), savedAt: null };
  if (!cloud.roomId) {
    return { ...base, where: null, state: 'not-here', stateLabel: NOT_HERE, detail: t('This project is not shared.') };
  }
  if (cloud.view === undefined) return { ...base, where: null, state: 'unknown', stateLabel: t('Checking…'), detail: null };
  if (cloud.view === null) {
    return {
      ...base, where: null, state: 'unknown', stateLabel: t('Cannot read'),
      detail: cloud.signedIn
        ? t('The server gave no cloud state for this project.')
        : t('Sign in as a member of this project to see its cloud state.'),
    };
  }
  if (cloud.view.tier === 'off') {
    return { ...base, where: null, state: 'not-here', stateLabel: NOT_HERE, detail: t('Shared from device to device; the cloud keeps no copy.') };
  }
  const where = cloud.view.tier === 'originals' ? t('Project and media') : t('Project');
  const sizes = cloudSizes(cloud.view);
  const standing = cloud.view.standing === 'read-only'
    ? t('Read-only in the cloud until the month is paid.')
    : cloud.view.standing === 'warning' || cloud.view.standing === 'grace'
      ? t('This month is not paid yet.')
      : '';
  const detail = [sizes ? t('In the cloud: {sizes}.', { sizes }) : '', standing].filter(Boolean).join(' ');
  if (cloud.connection === 'refused') return { ...base, where, state: 'no-access', stateLabel: t('No access'), detail: detail || null };
  if (cloud.connection === 'reload') return { ...base, where, state: 'unsaved', stateLabel: t('Reload needed'), detail: detail || null };
  if (cloud.connection !== 'live') return { ...base, where, state: 'unsaved', stateLabel: t('Not connected'), detail: detail || null };
  if (cloud.waiting > 0) {
    return { ...base, where, state: 'saving', stateLabel: plural(cloud.waiting, '{count} edit to send', '{count} edits to send'), detail: detail || null };
  }
  return { ...base, where, state: 'saved', stateLabel: t('Up to date'), detail: detail || null };
}

/** Places that hold the project first, then the ones that do not ("Not here"), each kind once. */
export function buildSaveLocationRows(inputs: SaveLocationInputs): SaveLocationRow[] {
  const rows = [folderRow(inputs), browserRow(inputs), cloudRow(inputs)];
  return [...rows.filter((row) => row.state !== 'not-here'), ...rows.filter((row) => row.state === 'not-here')];
}
