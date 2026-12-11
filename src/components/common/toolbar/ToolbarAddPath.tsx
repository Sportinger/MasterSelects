import { useEffect, useRef, useState } from 'react';
import { IconFolderPlus } from '@tabler/icons-react';
import { projectPathFromPaste, saveEnteredPath } from '../../../services/project/enteredProjectPath';
import { canAddPath, type ProjectPlace } from '../../../services/project/saveLocations';
import { openProjectFolderName, openProjectPathKey } from './parentFolderChoice';
import { PathField } from './ProjectPathEntry';
import './ToolbarSaveLocations.css';
import { t } from '../../../i18n';
import { tr } from '../../../i18n/rich';

function isEditable(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element || typeof element.closest !== 'function') return false;
  return Boolean(element.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]'));
}

/**
 * "Add path" in the middle of the toolbar while no full path of the picked project folder is known: a readable button
 * that opens the path field right below it (Enter saves and closes). A path pasted anywhere in the editor outside a
 * text field that fits the project folder is offered there too: "Use … as the project path?".
 */
export function ToolbarAddPath({ place }: { place: ProjectPlace | null }) {
  const [open, setOpen] = useState(false);
  const [offer, setOffer] = useState<string | null>(null);
  // A copied folder itself arrives without its path (Chrome hands the page only a File): say how to copy the path.
  const [copiedFolder, setCopiedFolder] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const show = canAddPath(place);

  useEffect(() => {
    if (!show) return undefined;
    const onPaste = (event: ClipboardEvent) => {
      if (isEditable(document.activeElement) || isEditable(event.target)) return;
      const folderName = openProjectFolderName();
      const path = projectPathFromPaste(event.clipboardData, folderName);
      if (path) {
        setOffer(path);
        return;
      }
      const files = Array.from(event.clipboardData?.files ?? []);
      if (files.some(file => file.name === folderName)) {
        setCopiedFolder(true);
        setOpen(true);
      }
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [show]);

  useEffect(() => {
    if (!open && !offer) return undefined;
    const close = (refocus: boolean) => {
      setOpen(false);
      setOffer(null);
      setCopiedFolder(false);
      if (refocus) buttonRef.current?.focus();
    };
    const onPointer = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) close(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close(wrapRef.current?.contains(document.activeElement) ?? false);
    };
    document.addEventListener('pointerdown', onPointer, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, offer]);

  if (!show) return null;
  const folderName = openProjectFolderName();
  const use = (path: string) => {
    const key = openProjectPathKey();
    if (key) saveEnteredPath(key, path);
    setOffer(null);
  };
  return (
    <span className="toolbar-add-path" ref={wrapRef}>
      <button
        ref={buttonRef}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={t('Add path')}
        className="toolbar-add-path-button"
        onClick={(event) => {
          if (event.detail > 0) event.currentTarget.blur();
          setOffer(null);
          setCopiedFolder(false);
          setOpen(!open);
        }}
        title={t('Add the path of the project folder: copy it in your file manager and paste it here. The browser never tells it.')}
        type="button"
      >
        <IconFolderPlus size={13} stroke={1.9} aria-hidden="true" />
        <span>{t('Add path')}</span>
      </button>
      {open && (
        <div className="toolbar-add-path-pop" role="dialog" aria-label={t('Add the path of the project folder')}>
          {copiedFolder && (
            <span className="save-locations-sub" role="status">
              {t('A copied folder reaches the browser without its path. Copy the path as text instead (Windows: Shift+right-click, Copy as path; Mac: Option+Cmd+C; Linux: Ctrl+L in Files, then copy) and paste it here.')}
            </span>
          )}
          <PathField folderName={folderName} initial="" onDone={() => { setOpen(false); setCopiedFolder(false); }} />
        </div>
      )}
      {!open && offer && (
        <div className="toolbar-add-path-pop" role="dialog" aria-label={t('Use the pasted path')}>
          <span className="save-locations-sub">
            {tr('Use {path} as the project path?', { path: <span className="save-locations-path-full">{offer}</span> })}
          </span>
          <div className="save-locations-parent-actions">
            <button type="button" className="save-locations-small" onClick={(event) => { if (event.detail > 0) event.currentTarget.blur(); use(offer); }}>
              {t('Use')}
            </button>
            <button type="button" className="save-locations-small" onClick={() => setOffer(null)}>{t('Dismiss')}</button>
          </div>
        </div>
      )}
    </span>
  );
}
