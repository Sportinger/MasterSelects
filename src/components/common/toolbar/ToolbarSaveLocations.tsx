import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { IconBrowser, IconCloud, IconFolder } from '@tabler/icons-react';
import { useShallow } from 'zustand/react/shallow';
import { fetchCloudView, type CloudView } from '../../../services/collab/cloudStorage';
import { getActiveRepositorySession } from '../../../services/project/repository/lifecycle/activeRepositorySession';
import { formatSavedAgo, readLastSavedAt } from '../../../services/project/saveLocations';
import { useAccountStore } from '../../../stores/accountStore';
import { useCollabStore } from '../../../stores/collabStore';
import { FolderParentControls } from './FolderParentControls';
import { ProjectPathEntry } from './ProjectPathEntry';
import { clearParentFolderNotice, setPathEntryOpen } from './parentFolderChoice';
import { buildSaveLocationRows, type SaveLocationRow } from './saveLocationRows';
import { closeSaveLocations as close, hoverKeep, hoverLeave, useSaveLocationsPopover } from './saveLocationsPopover';
import type { SaveStatus } from './saveStatusModel';
import { useProjectPlace } from './useProjectPlace';
import './ToolbarSaveLocations.css';
import { t } from '../../../i18n';

export interface SaveLocationsAction {
  label: string;
  run: () => void;
  disabled: boolean;
}

const ICONS = { browser: IconBrowser, cloud: IconCloud, folder: IconFolder } as const;
const WIDTH = 360;

function anchorElement(anchor: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-save-locations-anchor="${anchor}"]`);
}

/** Under its opener: right-aligned under the Saved chip, centred under the path; always inside the window. */
function positionUnder(anchor: string): CSSProperties {
  const rect = anchorElement(anchor)?.getBoundingClientRect();
  if (!rect) return {};
  const width = Math.min(WIDTH, window.innerWidth - 24);
  const left = anchor === 'path' ? rect.left + rect.width / 2 - width / 2 : rect.right - width;
  return { left: Math.max(12, Math.min(left, window.innerWidth - width - 12)), top: rect.bottom + 6, width };
}

function LocationRow({ row, children }: { row: SaveLocationRow; children?: ReactNode }) {
  const Icon = ICONS[row.kind];
  return (
    <li className="save-locations-row" data-state={row.state}>
      <Icon className="save-locations-icon" size={18} stroke={1.8} aria-hidden="true" />
      <div className="save-locations-copy">
        <div className="save-locations-line">
          <strong>{row.title}</strong>
          <span className="save-locations-state">
            <span className="save-locations-dot" aria-hidden="true" />
            {row.stateLabel}
          </span>
        </div>
        {row.where && <span className="save-locations-where" title={row.where}>{row.where}</span>}
        {row.savedAt !== null && row.state !== 'not-here' && (
          <span className="save-locations-sub">{t('Last saved {when}', { when: formatSavedAgo(row.savedAt) })}</span>
        )}
        {row.detail && <span className="save-locations-sub">{row.detail}</span>}
        {children}
      </div>
    </li>
  );
}

/** "Where this project is saved": opens from the Saved chip or the project path in the toolbar. */
export function ToolbarSaveLocations({ action, status }: { action: SaveLocationsAction | null; status: SaveStatus }) {
  const { anchor, pinned } = useSaveLocationsPopover();
  const { connection, roomId, waiting } = useCollabStore(useShallow((state) => ({
    connection: state.connection, roomId: state.roomId, waiting: state.waiting,
  })));
  const signedIn = useAccountStore((state) => state.session?.authenticated === true);
  const place = useProjectPlace();
  const [savedAt, setSavedAt] = useState<number | null>(null);
  // Kept per room, so another project's answer is never shown.
  const [cloudAnswer, setCloudAnswer] = useState<{ roomId: string; view: CloudView | null } | null>(null);
  const view = roomId && cloudAnswer?.roomId === roomId ? cloudAnswer.view : undefined;
  const frameRef = useRef<HTMLDivElement>(null);
  const isOpen = anchor !== null;

  // When it was last saved: read again whenever the chip settles on a new state.
  useEffect(() => {
    if (!isOpen) return undefined;
    const session = getActiveRepositorySession();
    if (!session) return undefined;
    const controller = new AbortController();
    void readLastSavedAt(session, controller.signal).then(setSavedAt);
    return () => controller.abort();
  }, [isOpen, status.phase, status.label]);

  useEffect(() => {
    if (!isOpen || !roomId) return undefined;
    let current = true;
    void fetchCloudView(roomId).then((next) => {
      if (current) setCloudAnswer({ roomId, view: next });
    });
    return () => {
      current = false;
    };
  }, [isOpen, roomId]);

  // A pinned window takes the keyboard; Esc and a click elsewhere close it.
  useEffect(() => {
    if (!anchor || !pinned) return undefined;
    const opener = anchorElement(anchor);
    if (!frameRef.current?.contains(document.activeElement)) frameRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      close();
      opener?.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (frameRef.current?.contains(target) || opener?.contains(target)) return;
      close();
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [anchor, pinned]);

  // A sentence about a parent folder belongs to this opening of the window only.
  useEffect(() => {
    if (isOpen) return;
    clearParentFolderNotice();
    setPathEntryOpen(false);
  }, [isOpen]);

  if (!anchor) return null;
  const rows = buildSaveLocationRows({
    cloud: { connection, roomId, signedIn, view, waiting },
    place,
    savedAt,
    status: getActiveRepositorySession() ? status : null,
  });

  return (
    <div
      ref={frameRef}
      aria-label={t('Where this project is saved')}
      className="save-locations"
      onPointerEnter={hoverKeep}
      onPointerLeave={(event) => hoverLeave(event.pointerType)}
      role="dialog"
      style={positionUnder(anchor)}
      tabIndex={-1}
    >
      <div className="save-locations-head">
        <span className="save-locations-kicker">{t('Where this project is saved')}</span>
        {pinned && (
          <button className="save-locations-close" onClick={close} type="button">{t('Close')}</button>
        )}
      </div>
      <ul className="save-locations-list">
        {rows.map((row) => (
          <LocationRow key={row.kind} row={row}>
            {row.kind === 'folder' && (
              <>
                <ProjectPathEntry place={place} />
                <FolderParentControls place={place} />
              </>
            )}
          </LocationRow>
        ))}
      </ul>
      {action && (
        <button
          className="save-locations-action"
          disabled={action.disabled}
          onClick={(event) => {
            if (event.detail > 0) event.currentTarget.blur();
            action.run();
          }}
          type="button"
        >
          {action.label}
        </button>
      )}
    </div>
  );
}
