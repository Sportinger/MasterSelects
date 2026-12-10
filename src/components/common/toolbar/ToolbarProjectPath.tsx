import { useEffect, useState } from 'react';
import { IconBrowser, IconCloud, IconFolder, IconFolderPlus } from '@tabler/icons-react';
import { fetchCloudView } from '../../../services/collab/cloudStorage';
import { useCollabStore } from '../../../stores/collabStore';
import { canAddPath, middleEllipsis, type ProjectPlace } from '../../../services/project/saveLocations';
import { setPathEntryOpen } from './parentFolderChoice';
import { hoverEnter, hoverLeave, openPinned, togglePinned } from './saveLocationsPopover';
import { useProjectPlace } from './useProjectPlace';
import './ToolbarProjectPath.css';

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

/** The known folder levels, the project folder included (also when it has the project's name): the way, before the name. */
function folderLevels(place: ProjectPlace | null): string[] {
  return place?.kind === 'folder' ? place.segments : [];
}

function folderWhere(place: ProjectPlace): string {
  if (place.source === 'entered-path') return `Folder: ${place.fullPath} (path as you entered it)`;
  if (place.fullPath) return `Folder: ${place.fullPath}`;
  return `Folder: ${place.segments.join(' / ')} (names only, the browser never shows the full path)`;
}

function describePlace(place: ProjectPlace | null, name: string, cloud: boolean | null): string {
  const where = !place
    ? 'Not saved yet'
    : place.kind === 'folder'
      ? folderWhere(place)
      : place.source === 'browser-recovery'
        ? 'Recovery copy in this browser'
        : place.source === 'browser-temporary'
          ? 'Temporary storage of this browser window'
          : 'Browser storage of this device';
  const cloudLine = cloud === true ? '\nKept in the cloud' : cloud === false ? '\nShared, not kept in the cloud' : '';
  return `${name}\n${where}${cloudLine}\nClick to see where it is saved`;
}

/** Middle of the toolbar: the open project's name, the folders above it where known, and where it lives. */
export function ToolbarProjectPath({ isProjectOpen, projectName }: { isProjectOpen: boolean; projectName: string }) {
  const place = useProjectPlace();
  const roomId = useCollabStore((state) => state.roomId);
  const inCloud = useKeptInCloud(roomId);
  if (!isProjectOpen) return null;

  const parents = folderLevels(place);
  return (
    <span className="toolbar-project-path-group">
    <button
      aria-haspopup="dialog"
      aria-label={`${projectName}. Where this project is saved`}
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
    {canAddPath(place) && (
      <button
        aria-label="Add the path"
        className="toolbar-project-path-parent"
        onClick={(event) => {
          if (event.detail > 0) event.currentTarget.blur();
          // The window opens with the path field; "Choose parent folder" sits there too.
          setPathEntryOpen(true);
          openPinned('path');
        }}
        title="Add the path: paste the folder's path once, or choose the folder above it"
        type="button"
      >
        <IconFolderPlus size={13} stroke={1.9} aria-hidden="true" />
      </button>
    )}
    </span>
  );
}
