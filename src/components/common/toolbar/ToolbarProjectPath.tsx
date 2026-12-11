import { useEffect, useState } from 'react';
import { IconBrowser, IconCloud, IconFolder } from '@tabler/icons-react';
import { fetchCloudView } from '../../../services/collab/cloudStorage';
import { useCollabStore } from '../../../stores/collabStore';
import { middleEllipsis, type ProjectPlace } from '../../../services/project/saveLocations';
import { ToolbarAddPath } from './ToolbarAddPath';
import { hoverEnter, hoverLeave, togglePinned } from './saveLocationsPopover';
import { useProjectPlace } from './useProjectPlace';
import './ToolbarProjectPath.css';
import { t } from '../../../i18n';

const NAME_MAX = 42;
const FOLDER_MAX = 24;
const CLOUD_RECHECK_MS = 60_000;

/** Whether the shared project is kept in the cloud; null while unknown or not shared. */
function useKeptInCloud(roomId: string | null): boolean | null {
  const [kept, setKept] = useState<{ roomId: string; kept: boolean } | null>(null);
  useEffect(() => {
    if (!roomId) return undefined;
    let current = true;
    const check = () => {
      void fetchCloudView(roomId).then((view) => {
        if (current && view) setKept({ roomId, kept: view.tier !== 'off' });
      });
    };
    check();
    const timer = setInterval(check, CLOUD_RECHECK_MS);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [roomId]);
  return roomId && kept?.roomId === roomId ? kept.kept : null;
}

/**
 * The known folder levels before the name, the project folder included. A lone folder with the project's own name is
 * shown once (as the name): "Frida Trailer / Frida Trailer" looks like a mistake. With levels above it, it stays.
 */
function folderLevels(place: ProjectPlace | null, projectName: string): string[] {
  if (place?.kind !== 'folder') return [];
  return place.segments.length === 1 && place.segments[0] === projectName ? [] : place.segments;
}

function folderWhere(place: ProjectPlace): string {
  if (place.source === 'entered-path') return t('Folder: {path} (path as you entered it)', { path: place.fullPath ?? '' });
  if (place.source === 'folder-file') return t('Folder: {path} (path as last recorded in this folder)', { path: place.fullPath ?? '' });
  if (place.fullPath) return t('Folder: {path}', { path: place.fullPath });
  return t('Folder: {path} (names only, the browser never shows the full path)', { path: place.segments.join(' / ') });
}

function describePlace(place: ProjectPlace | null, name: string, cloud: boolean | null): string {
  const where = !place
    ? t('Not saved yet')
    : place.kind === 'folder'
      ? folderWhere(place)
      : place.source === 'browser-recovery'
        ? t('Recovery copy in this browser')
        : place.source === 'browser-temporary'
          ? t('Temporary storage of this browser window')
          : t('Browser storage of this device');
  const cloudLine = cloud === true ? `\n${t('Kept in the cloud')}` : cloud === false ? `\n${t('Shared, not kept in the cloud')}` : '';
  return `${name}\n${where}${cloudLine}\n${t('Click to see where it is saved')}`;
}

/** Middle of the toolbar: the open project's name, the folders above it where known, and where it lives. */
export function ToolbarProjectPath({ isProjectOpen, projectName }: { isProjectOpen: boolean; projectName: string }) {
  const place = useProjectPlace();
  const roomId = useCollabStore((state) => state.roomId);
  const inCloud = useKeptInCloud(roomId);
  if (!isProjectOpen) return null;

  const parents = folderLevels(place, projectName);
  return (
    <span className="toolbar-project-path-group">
    <button
      aria-haspopup="dialog"
      aria-label={t('{name}. Where this project is saved', { name: projectName })}
      className="toolbar-project-path"
      data-save-locations-anchor="path"
      onClick={(event) => {
        if (event.detail > 0) event.currentTarget.blur();
        togglePinned('path');
      }}
      onPointerEnter={(event) => hoverEnter('path', event.pointerType)}
      onPointerLeave={(event) => hoverLeave(event.pointerType)}
      title={describePlace(place, projectName, inCloud)}
      type="button"
    >
      <span className="toolbar-project-path-icons" aria-hidden="true">
        {place?.kind === 'folder' && <IconFolder size={13} stroke={1.9} />}
        {place?.kind === 'browser' && <IconBrowser size={13} stroke={1.9} />}
        {inCloud && <IconCloud size={13} stroke={1.9} />}
      </span>
      {parents.length > 0 && (
        <span className="toolbar-project-path-parents" aria-hidden="true">
          {parents.map((level) => middleEllipsis(level, FOLDER_MAX)).join(' / ')}
          {' / '}
        </span>
      )}
      <span className="toolbar-project-path-name" aria-hidden="true">{middleEllipsis(projectName, NAME_MAX)}</span>
    </button>
    <ToolbarAddPath place={place} />
    </span>
  );
}
