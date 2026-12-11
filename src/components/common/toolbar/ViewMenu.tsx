import {
  SCOPE_PANEL_TYPES,
  WIP_PANEL_TYPES,
  type PanelType,
  type SavedDockLayout,
} from '../../../types/dock';
import type { ToolbarMenuController } from './menuTypes';
import {
  getViewPanelConfig,
  VIEW_AI_PANEL_TYPES,
  VIEW_CORE_PANEL_TYPES,
  VIEW_WIP_ONLY_PANEL_TYPES,
} from './viewPanelConfig';
import { t } from '../../../i18n';
import { dockLayoutDisplayName } from '../../../stores/dockStore/panelRegistry';

interface ViewMenuProps extends ToolbarMenuController {
  activeSavedLayout: SavedDockLayout | null;
  activeSavedLayoutId: string | null;
  activeSavedLayoutProtected: boolean;
  canEditFactoryDockLayouts: boolean;
  defaultSavedLayoutId: string | null;
  isPanelTypeVisible: (type: PanelType) => boolean;
  sortedSavedLayouts: SavedDockLayout[];
  onLoadDefaultLayout: () => void;
  onLoadSavedLayout: (layoutId: string) => void;
  onSaveCurrentLayout: () => void;
  onSaveCurrentNamedLayout: () => void;
  onSaveNamedLayout: () => void;
  onSetDefaultSavedLayout: (layoutId: string) => void;
  onToggleFavoriteSavedLayout: (layoutId: string) => void;
  onToggleViewPanelType: (type: PanelType) => void;
}

function getLayoutHint(
  savedLayout: SavedDockLayout,
  activeSavedLayoutId: string | null,
  defaultSavedLayoutId: string | null,
  canEditFactoryDockLayouts: boolean,
): string {
  const isActiveLayout = savedLayout.id === activeSavedLayoutId;
  const isDefaultLayout = savedLayout.id === defaultSavedLayoutId;
  const isBuiltInLayout = savedLayout.factory === true;

  return [
    isActiveLayout ? t('Current') : null,
    isDefaultLayout ? t('Default') : null,
    isBuiltInLayout && !canEditFactoryDockLayouts ? t('Built-in') : null,
  ].filter(Boolean).join(' / ');
}

interface PanelOptionProps {
  type: PanelType;
  checked?: boolean;
  disabled?: boolean;
  wip?: boolean;
  onToggle?: (type: PanelType) => void;
}

function PanelOption({
  checked = false,
  disabled = false,
  onToggle,
  type,
  wip = false,
}: PanelOptionProps) {
  const config = getViewPanelConfig(type);
  return (
    <button
      className={`menu-option ${wip ? 'menu-option-wip' : ''} ${checked ? 'checked' : ''}`}
      onClick={disabled ? undefined : () => onToggle?.(type)}
      disabled={disabled}
    >
      <span>{checked ? '\u2713 ' : '   '}{t(config.title)}</span>
      {wip && <span className="menu-wip-badge">{'\u{1f41b}'}</span>}
    </button>
  );
}

export function ViewMenu({
  activeSavedLayout,
  activeSavedLayoutId,
  activeSavedLayoutProtected,
  canEditFactoryDockLayouts,
  defaultSavedLayoutId,
  isPanelTypeVisible,
  onLoadDefaultLayout,
  onLoadSavedLayout,
  onMenuClick,
  onMenuHover,
  onSaveCurrentLayout,
  onSaveCurrentNamedLayout,
  onSaveNamedLayout,
  onSetDefaultSavedLayout,
  onToggleFavoriteSavedLayout,
  onToggleViewPanelType,
  openMenu,
  sortedSavedLayouts,
}: ViewMenuProps) {
  return (
    <div className="menu-item">
      <button
        className={`menu-trigger ${openMenu === 'view' ? 'active' : ''}`}
        onClick={() => onMenuClick('view')}
        onMouseEnter={() => onMenuHover('view')}
      >
        {t('View')}
      </button>
      {openMenu === 'view' && (
        <div className="menu-dropdown menu-dropdown-wide">
          <div className="menu-item-with-submenu">
            <button className="menu-option">
              <span>{t('Panels')}</span>
            </button>
            <div className="menu-nested-submenu menu-nested-submenu-panels">
              <span className="menu-sublabel">{t('Core')}</span>
              {VIEW_CORE_PANEL_TYPES.map((type) => (
                <PanelOption
                  key={type}
                  type={type}
                  checked={isPanelTypeVisible(type)}
                  onToggle={onToggleViewPanelType}
                />
              ))}

              <div className="menu-separator" />
              <span className="menu-sublabel">{t('AI')}</span>
              {VIEW_AI_PANEL_TYPES.map((type) => {
                const isWip = WIP_PANEL_TYPES.includes(type);
                return (
                  <PanelOption
                    key={type}
                    type={type}
                    checked={isPanelTypeVisible(type)}
                    disabled={isWip}
                    wip={isWip}
                    onToggle={onToggleViewPanelType}
                  />
                );
              })}

              <div className="menu-separator" />
              <span className="menu-sublabel">{t('Scopes')}</span>
              {SCOPE_PANEL_TYPES.map((type) => (
                <PanelOption
                  key={type}
                  type={type}
                  checked={isPanelTypeVisible(type)}
                  onToggle={onToggleViewPanelType}
                />
              ))}

              {VIEW_WIP_ONLY_PANEL_TYPES.length > 0 && (
                <>
                  <div className="menu-separator" />
                  <span className="menu-sublabel">{t('Work in Progress')}</span>
                  {VIEW_WIP_ONLY_PANEL_TYPES.map((type) => (
                    <PanelOption key={type} type={type} disabled wip />
                  ))}
                </>
              )}
            </div>
          </div>
          <div className="menu-separator" />
          <div className="menu-item-with-submenu">
            <button className="menu-option">
              <span>{t('Layouts')}</span>
            </button>
            <div className="menu-nested-submenu menu-nested-submenu-layouts">
              <button className="menu-option" onClick={onSaveNamedLayout}>
                <span>{t('Save Current Layout...')}</span>
              </button>
              <button
                className="menu-option"
                onClick={onSaveCurrentNamedLayout}
                disabled={!activeSavedLayout || activeSavedLayoutProtected}
                title={
                  activeSavedLayoutProtected
                    ? t('Built-in layouts can only be edited on the dev server')
                    : activeSavedLayout
                      ? t('Overwrite {name}', { name: dockLayoutDisplayName(activeSavedLayout) })
                      : t('Load or save a named layout first')
                }
              >
                <span>{t('Save to Current Layout')}</span>
                {activeSavedLayout && <span className="menu-hint">{dockLayoutDisplayName(activeSavedLayout)}</span>}
              </button>
              <button className="menu-option" onClick={onSaveCurrentLayout}>
                <span>{t('Set Current as Default')}</span>
              </button>
              <button className="menu-option" onClick={onLoadDefaultLayout}>
                <span>{t('Load Default Layout')}</span>
              </button>
              <div className="menu-separator" />
              <span className="menu-sublabel">{t('Saved Layouts')}</span>
              {sortedSavedLayouts.length === 0 ? (
                <span className="menu-empty">{t('No saved layouts')}</span>
              ) : (
                sortedSavedLayouts.map((savedLayout) => {
                  const isDefaultLayout = savedLayout.id === defaultSavedLayoutId;
                  const isActiveLayout = savedLayout.id === activeSavedLayoutId;
                  const isFavoriteLayout = savedLayout.favorite === true;
                  const layoutHint = getLayoutHint(
                    savedLayout,
                    activeSavedLayoutId,
                    defaultSavedLayoutId,
                    canEditFactoryDockLayouts,
                  );
                  return (
                    <div key={savedLayout.id} className="menu-layout-row">
                      <button
                        className={`menu-layout-favorite-btn ${isFavoriteLayout ? 'active' : ''}`}
                        onClick={() => onToggleFavoriteSavedLayout(savedLayout.id)}
                        title={isFavoriteLayout ? t('Remove from header switcher') : t('Show in header switcher')}
                        type="button"
                        aria-label={isFavoriteLayout ? t('Unfavorite {name}', { name: dockLayoutDisplayName(savedLayout) }) : t('Favorite {name}', { name: dockLayoutDisplayName(savedLayout) })}
                      >
                        {isFavoriteLayout ? '\u2605' : '\u2606'}
                      </button>
                      <button
                        className={`menu-option menu-layout-load ${isDefaultLayout ? 'checked' : ''} ${isActiveLayout ? 'current' : ''}`}
                        onClick={() => onLoadSavedLayout(savedLayout.id)}
                        title={dockLayoutDisplayName(savedLayout)}
                      >
                        <span className="menu-layout-name">{dockLayoutDisplayName(savedLayout)}</span>
                        {layoutHint && <span className="menu-hint">{layoutHint}</span>}
                      </button>
                      <button
                        className={`menu-layout-default-btn ${isDefaultLayout ? 'active' : ''}`}
                        onClick={() => onSetDefaultSavedLayout(savedLayout.id)}
                        title={isDefaultLayout ? t('Default layout') : t('Set as default')}
                        type="button"
                      >
                        {isDefaultLayout ? t('Default') : t('Set')}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
