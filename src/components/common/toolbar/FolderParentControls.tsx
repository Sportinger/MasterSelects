import { canChooseParent, type ProjectPlace } from '../../../services/project/saveLocations';
import { chooseParentForOpenProject, forgetParentFolder, useParentFolderNotice } from './parentFolderChoice';
import { t } from '../../../i18n';

function pointerBlur(event: React.MouseEvent<HTMLButtonElement>): void {
  if (event.detail > 0) event.currentTarget.blur();
}

/**
 * Under the folder row of "Where this project is saved": why only names are shown, "Choose parent folder" while
 * more levels could be known, and "Forget parent folder" for a chosen one. Says what happened after a choice.
 */
export function FolderParentControls({ place }: { place: ProjectPlace | null }) {
  const notice = useParentFolderNotice();
  if (place?.kind !== 'folder' || place.source === 'native-path' || place.source === 'entered-path' || place.source === 'folder-file') return null;
  if (place.source === 'helper-path') {
    return <span className="save-locations-sub">{t('The path comes from the MasterSelects helper on this computer.')}</span>;
  }
  const choose = canChooseParent(place);
  const why = place.source === 'picked-folder-in-parent'
    ? t('Folder names start at “{folder}”, a folder you chose. The browser never shows the full path.', { folder: place.segments[0] ?? '' })
    : t('The browser only tells the folder’s name. Add its path once, or choose the folder above it.');
  return (
    <div className="save-locations-parent">
      <span className="save-locations-sub">{why}</span>
      {(choose || place.parentKey) && (
        <div className="save-locations-parent-actions">
          {choose && (
            <button
              type="button"
              className="save-locations-small"
              onClick={(event) => {
                pointerBlur(event);
                void chooseParentForOpenProject();
              }}
            >
              {t('Choose parent folder')}
            </button>
          )}
          {place.parentKey && (
            <button
              type="button"
              className="save-locations-small"
              onClick={(event) => {
                pointerBlur(event);
                void forgetParentFolder(place.parentKey!);
              }}
            >
              {t('Forget parent folder')}
            </button>
          )}
        </div>
      )}
      {notice && (
        <span className={notice.error ? 'save-locations-notice is-error' : 'save-locations-notice'} role={notice.error ? 'alert' : 'status'}>
          {notice.text}
        </span>
      )}
    </div>
  );
}
