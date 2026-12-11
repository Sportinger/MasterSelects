import { MediaAddItemsMenu, type MediaAddItemsMenuProps } from '../import/MediaAddItemsMenu';
import { MediaPanelSearch } from './MediaPanelSearch';
import { MediaViewModeControls } from './MediaViewModeControls';
import type { MediaImportAnchor, MediaPanelViewMode } from './types';
import { plural, t } from '../../../../i18n';

type MediaPanelAddItemHandlers = Omit<MediaAddItemsMenuProps, 'variant' | 'onClose' | 'onImport'>;

export interface MediaPanelHeaderProps extends MediaPanelAddItemHandlers {
  query: string;
  onQueryChange: (value: string) => void;
  isSearchActive: boolean;
  searchResultCount: number;
  totalItems: number;
  filesNeedReload: boolean;
  filesNeedReloadCount: number;
  onOpenRelinkDialog: () => void;
  viewMode: MediaPanelViewMode;
  onViewModeChange: (mode: MediaPanelViewMode) => void;
  onImport: (anchor?: MediaImportAnchor) => void;
  importInputId: string;
  addDropdownOpen: boolean;
  onAddDropdownOpenChange: (open: boolean) => void;
}

export function MediaPanelHeader({
  query,
  onQueryChange,
  isSearchActive,
  searchResultCount,
  totalItems,
  filesNeedReload,
  filesNeedReloadCount,
  onOpenRelinkDialog,
  viewMode,
  onViewModeChange,
  onImport,
  importInputId,
  addDropdownOpen,
  onAddDropdownOpenChange,
  onNewComposition,
  onNewFolder,
  onNewLiveInput,
  onImportGaussianSplat,
}: MediaPanelHeaderProps) {
  const countLabel = isSearchActive
    ? plural(totalItems, '{shown} of {count} item', '{shown} of {count} items', { shown: searchResultCount })
    : plural(totalItems, '{count} item', '{count} items');

  return (
    <div className="media-panel-header">
      <MediaPanelSearch
        query={query}
        onQueryChange={onQueryChange}
      />
      <span className="media-panel-count">{countLabel}</span>
      <div className="media-panel-actions">
        {filesNeedReload && (
          <button
            className="btn btn-sm btn-reload-all"
            onClick={onOpenRelinkDialog}
            title={plural(filesNeedReloadCount, 'Restore access to {count} file', 'Restore access to {count} files')}
          >
            {t('Relink ({count})', { count: filesNeedReloadCount })}
          </button>
        )}
        <MediaViewModeControls
          viewMode={viewMode}
          onViewModeChange={onViewModeChange}
        />
        <button
          aria-controls={importInputId}
          className="btn btn-sm media-panel-import-button"
          onClick={(event) => onImport({ x: event.clientX, y: event.clientY })}
          title={t('Import Media')}
          type="button"
        >
          {t('Import')}
        </button>
        <div className="add-dropdown-container">
          <button
            className={`btn btn-sm add-dropdown-trigger ${addDropdownOpen ? 'active' : ''}`}
            onClick={() => onAddDropdownOpenChange(!addDropdownOpen)}
            title={t('Add New Item')}
          >
            {t('+ Add')} &#9662;
          </button>
          {addDropdownOpen && (
            <div className="add-dropdown-menu">
              <MediaAddItemsMenu
                variant="dropdown"
                onClose={() => onAddDropdownOpenChange(false)}
                onImport={onImport}
                onNewComposition={onNewComposition}
                onNewFolder={onNewFolder}
                onNewLiveInput={onNewLiveInput}
                onImportGaussianSplat={onImportGaussianSplat}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
