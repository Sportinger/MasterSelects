import { useEffect, useState } from 'react';
import type { OpenPreviousVersion } from '../../../services/project/repository/RepositorySession';
import {
  keepPreviousProjectVersion,
  openPreviousProjectVersion,
  readOpenPreviousVersion,
  returnToLatestProjectVersion,
} from '../../../services/project/repository/lifecycle/previousVersion';
import './ToolbarSaveStatus.css';
import { t, plural } from '../../../i18n';

function describe(open: OpenPreviousVersion): { text: string; detail: string } {
  if (open.readOnly) {
    return {
      text: plural(open.steps, 'Older version, {count} step back, only on this device', 'Older version, {count} steps back, only on this device'),
      detail: open.newerAvailable
        ? t('You are looking at an older version of this shared project. The others keep working on the newest one, and sharing is paused here. A newer version is available. Keep this version makes it the newest one for everyone, as one edit that Undo takes back. Back to latest opens the newest version again.')
        : t('You are looking at an older version of this shared project. The others keep working on the newest one, and sharing is paused here. Keep this version makes it the newest one for everyone, as one edit that Undo takes back. Back to latest opens the newest version again.'),
    };
  }
  return {
    text: plural(open.steps, 'Older version, {count} step back', 'Older version, {count} steps back'),
    detail: t('An older version of this project is open. Nothing newer was deleted: Back to latest opens the newest version again, and Redo goes forward step by step. Editing here continues from this version.'),
  };
}

const sameOpen = (a: OpenPreviousVersion | null, b: OpenPreviousVersion | null) =>
  a === b ||
  (!!a && !!b && a.revisionId === b.revisionId && a.steps === b.steps && a.newerAvailable === b.newerAvailable);

/** Says that an older version is open (after "Open previous version") and leads back to the newest one. */
export function ToolbarPreviousVersion() {
  const [open, setOpen] = useState<OpenPreviousVersion | null>(() => readOpenPreviousVersion());
  const [noOlder, setNoOlder] = useState(false);
  useEffect(() => {
    const timer = setInterval(() => {
      const next = readOpenPreviousVersion();
      setOpen(previous => (sameOpen(previous, next) ? previous : next));
    }, 500);
    return () => clearInterval(timer);
  }, []);
  if (!open) return null;
  const { text, detail } = describe(open);
  const older = () => {
    void openPreviousProjectVersion().then(result => setNoOlder(result === 'no-older-version'));
  };
  return (
    <div className="toolbar-write-access" role="status">
      <span className="toolbar-write-access-notice" title={detail}>
        {noOlder ? t('No older version') : open.newerAvailable ? t('{version}, newer version available', { version: text }) : text}
      </span>
      <button
        type="button"
        className="toolbar-write-access-button"
        title={t('Open the version one step before this one')}
        onPointerUp={event => event.currentTarget.blur()}
        onClick={older}
      >
        {t('Older')}
      </button>
      {open.readOnly && (
        <button
          type="button"
          className="toolbar-write-access-button"
          title={t('Make this version the newest one for everyone. It is sent as one edit; Undo takes it back.')}
          onPointerUp={event => event.currentTarget.blur()}
          onClick={() => keepPreviousProjectVersion()}
        >
          {t('Keep this version')}
        </button>
      )}
      <button
        type="button"
        className="toolbar-write-access-button"
        title={t('Open the newest version again')}
        onPointerUp={event => event.currentTarget.blur()}
        onClick={() => returnToLatestProjectVersion()}
      >
        {t('Back to latest')}
      </button>
    </div>
  );
}
