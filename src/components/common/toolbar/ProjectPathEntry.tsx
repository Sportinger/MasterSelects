import { useId, useState } from 'react';
import { checkEnteredPath, saveEnteredPath } from '../../../services/project/enteredProjectPath';
import { canAddPath, type ProjectPlace } from '../../../services/project/saveLocations';
import { openProjectFolderName, openProjectPathKey, removeOpenProjectPath, sayInPlaceWindow, setPathEntryOpen, usePathEntryOpen } from './parentFolderChoice';
import { t } from '../../../i18n';

function pointerBlur(event: React.MouseEvent<HTMLButtonElement>): void {
  if (event.detail > 0) event.currentTarget.blur();
}

/**
 * The field for the path, pasted from the file manager; checked as far as it can be, saved in this browser only.
 * Enter saves; `onDone` closes the field after saving or cancelling.
 */
export function PathField({ folderName, initial, onDone }: { folderName: string; initial: string; onDone: () => void }) {
  const inputId = useId();
  const [text, setText] = useState(initial);
  const [problem, setProblem] = useState<{ message: string; anyway: boolean } | null>(null);
  const save = (anyway: boolean) => {
    const key = openProjectPathKey();
    if (!key) return;
    const check = checkEnteredPath(text, folderName);
    if (!check.ok && !(anyway && check.reason === 'other-name')) {
      setProblem({ message: check.message, anyway: check.reason === 'other-name' });
      return;
    }
    saveEnteredPath(key, check.path);
    onDone();
    sayInPlaceWindow(t('Path saved in this browser. It is not part of the project.'));
  };
  return (
    <form
      className="save-locations-path-form"
      onSubmit={(event) => {
        event.preventDefault();
        save(false);
      }}
    >
      <label className="save-locations-sub" htmlFor={inputId}>
        {t('Path of the project folder, copied from your file manager')}
      </label>
      <input
        id={inputId}
        className="save-locations-path-input"
        autoFocus
        spellCheck={false}
        autoComplete="off"
        placeholder={`/…/${folderName}`}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setProblem(null);
        }}
      />
      {problem && <span className="save-locations-notice is-error" role="alert">{t(problem.message)}</span>}
      <div className="save-locations-parent-actions">
        <button type="submit" className="save-locations-small">{t('Save')}</button>
        {problem?.anyway && (
          <button type="button" className="save-locations-small" onClick={(event) => { pointerBlur(event); save(true); }}>
            {t('Use anyway')}
          </button>
        )}
        <button type="button" className="save-locations-small" onClick={(event) => { pointerBlur(event); onDone(); }}>
          {t('Cancel')}
        </button>
      </div>
    </form>
  );
}

/**
 * Under the folder row: the path as the user entered it (shown whole, with Copy path, Change and Remove), or "Add the
 * path" for a picked folder. MasterSelects cannot check a typed path, so it says so.
 */
export function ProjectPathEntry({ place }: { place: ProjectPlace | null }) {
  const open = usePathEntryOpen();
  const folderName = openProjectFolderName();
  if (place?.kind !== 'folder') return null;
  // A path entered here, or recorded in the folder: both can be changed and removed.
  const entered = place.source === 'entered-path' || place.source === 'folder-file' ? place.fullPath ?? '' : null;
  if (open && (entered !== null || canAddPath(place))) return <PathField folderName={folderName} initial={entered ?? ''} onDone={() => setPathEntryOpen(false)} />;
  const copy = place.fullPath && (
    <button
      type="button"
      className="save-locations-small"
      onClick={(event) => {
        pointerBlur(event);
        void navigator.clipboard?.writeText(place.fullPath!)
          .then(() => sayInPlaceWindow(t('Path copied.')), () => sayInPlaceWindow(t('The browser did not allow copying.'), true));
      }}
    >
      {t('Copy path')}
    </button>
  );
  if (entered !== null) {
    return (
      <div className="save-locations-parent">
        <span className="save-locations-sub">
          {place.source === 'folder-file'
            ? t('Path as last recorded in this folder (it may be out of date if the folder was moved or copied):')
            : t('Path as you entered it (MasterSelects cannot check it):')}
        </span>
        <span className="save-locations-path-full">{entered}</span>
        <div className="save-locations-parent-actions">
          {copy}
          <button type="button" className="save-locations-small" onClick={(event) => { pointerBlur(event); setPathEntryOpen(true); }}>{t('Change')}</button>
          <button
            type="button"
            className="save-locations-small"
            onClick={(event) => {
              pointerBlur(event);
              void removeOpenProjectPath();
            }}
          >
            {t('Remove')}
          </button>
        </div>
      </div>
    );
  }
  if (place.source === 'native-path' || place.source === 'helper-path') {
    return place.fullPath ? (
      <div className="save-locations-parent">
        <span className="save-locations-path-full">{place.fullPath}</span>
        <div className="save-locations-parent-actions">{copy}</div>
      </div>
    ) : null;
  }
  if (!canAddPath(place)) return null;
  return (
    <div className="save-locations-parent-actions save-locations-parent">
      <button type="button" className="save-locations-small" onClick={(event) => { pointerBlur(event); setPathEntryOpen(true); }}>
        {t('Add the path')}
      </button>
    </div>
  );
}
