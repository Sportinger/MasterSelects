import type { RefObject } from 'react';

import type { PanelType } from '../../../types/dock';
import {
  MULTI_INSTANCE_PANEL_TYPES,
  PANEL_CONFIGS,
  PANEL_PICKER_HIDDEN_TYPES,
  WIP_PANEL_TYPES,
} from '../../../types/dock';
import {
  getAddPanelSubmenuMode,
  getPanelMenuCascadeMode,
  sortAddMenuPanelTypes,
} from './layoutMath';
import { getPanelMenuGroups } from './panelMenuGroups';
import type { DockTabContextMenuState } from './useTabPaneMenus';
import { t } from '../../../i18n';

const CHANGE_TO_PANEL_TYPES = (Object.keys(PANEL_CONFIGS) as PanelType[]).filter(
  type => !PANEL_PICKER_HIDDEN_TYPES.includes(type),
);
const ADD_MENU_PANEL_TYPES = sortAddMenuPanelTypes(CHANGE_TO_PANEL_TYPES, MULTI_INSTANCE_PANEL_TYPES);
const CHANGE_TO_PANEL_GROUPS = getPanelMenuGroups(CHANGE_TO_PANEL_TYPES);
const ADD_PANEL_GROUPS = getPanelMenuGroups(ADD_MENU_PANEL_TYPES);

interface DockTabMenusProps {
  addMenuRef: RefObject<HTMLDivElement | null>;
  contextMenuRef: RefObject<HTMLDivElement | null>;
  addMenu: { x: number; y: number } | null;
  tabContextMenu: DockTabContextMenuState | null;
  getVisiblePanelTypes: () => PanelType[];
  onAddPanelType: (type: PanelType) => void;
  onHideContextPanel: () => void;
  onFloatContextPanel: () => void;
  onDetachContextPanelToWindow: () => void;
  onChangeContextPanelType: (type: PanelType) => void;
}

export function DockTabMenus({
  addMenuRef,
  contextMenuRef,
  addMenu,
  tabContextMenu,
  getVisiblePanelTypes,
  onAddPanelType,
  onHideContextPanel,
  onFloatContextPanel,
  onDetachContextPanelToWindow,
  onChangeContextPanelType,
}: DockTabMenusProps) {
  const panelMenuCascadeMode = tabContextMenu
    ? getPanelMenuCascadeMode(tabContextMenu.x, window.innerWidth)
    : 'cascade-right';
  const addPanelSubmenuMode = addMenu
    ? getAddPanelSubmenuMode(addMenu.x, window.innerWidth)
    : 'cascade-right';

  return (
    <>
      {addMenu && (
        <div
          ref={addMenuRef}
          className={`dock-tab-add-menu dock-tab-add-menu--${addPanelSubmenuMode}`}
          style={{ left: addMenu.x, top: addMenu.y }}
          onContextMenu={(event) => event.preventDefault()}
          role="menu"
          aria-label={t('Add panel category')}
        >
          {(() => {
            const visibleTypes = new Set(getVisiblePanelTypes());
            return ADD_PANEL_GROUPS.map((group) => {
              if (group.direct) {
                const type = group.types[0];
                // A multi-instance panel (Nodes) always adds another copy, so it
                // carries the same +1 hint and title as the submenu entries.
                const isMulti = MULTI_INSTANCE_PANEL_TYPES.includes(type);
                const isCurrent = !isMulti && visibleTypes.has(type);
                const label = t(group.label);
                const title = isMulti
                  ? t('Add another {panel}', { panel: label })
                  : (isCurrent ? t('{panel} (focus existing)', { panel: label }) : t('Add {panel}', { panel: label }));
                return <button key={type} type="button" role="menuitem"
                  className={`dock-tab-add-menu-item ${isCurrent ? 'is-current' : ''}`}
                  title={title}
                  onClick={event => { if (event.detail > 0) event.currentTarget.blur(); onAddPanelType(type); }}>
                  <span>{label}</span>
                  {isMulti && <span className="dock-tab-context-menu-hint">+1</span>}
                  {isCurrent && <span className="dock-tab-context-menu-hint">{t('open')}</span>}
                </button>;
              }
              return (
                <div
                  key={group.label}
                  className="dock-tab-add-menu-submenu-trigger"
                  role="none"
                >
                  <button
                    className="dock-tab-add-menu-item"
                    type="button"
                    role="menuitem"
                    aria-haspopup="menu"
                  >
                    <span>{t(group.label)}</span>
                    <span className="dock-tab-context-menu-chevron" aria-hidden="true">{'>'}</span>
                  </button>
                  <div
                    className="dock-tab-add-submenu"
                    role="menu"
                    aria-label={t('{group} panels to add', { group: t(group.label) })}
                  >
                    {group.types.map((type) => {
                      const config = PANEL_CONFIGS[type];
                      const isMulti = MULTI_INSTANCE_PANEL_TYPES.includes(type);
                      const isVisible = visibleTypes.has(type);
                      const isWip = WIP_PANEL_TYPES.includes(type);
                      const panelTitle = t(config.title);
                      const title = isMulti
                        ? t('Add another {panel}', { panel: panelTitle })
                        : (isVisible ? t('{panel} (focus existing)', { panel: panelTitle }) : t('Add {panel}', { panel: panelTitle }));
                      return (
                        <button
                          key={type}
                          className={`dock-tab-add-menu-item ${(!isMulti && isVisible) ? 'is-current' : ''}`}
                          type="button"
                          role="menuitem"
                          onClick={() => onAddPanelType(type)}
                          title={title}
                        >
                          <span>{panelTitle}</span>
                          {isWip && <span className="dock-tab-context-menu-hint">{t('WIP')}</span>}
                          {isMulti && <span className="dock-tab-context-menu-hint">+1</span>}
                          {!isMulti && isVisible && <span className="dock-tab-context-menu-hint">{t('open')}</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            });
          })()}
        </div>
      )}

      {tabContextMenu && (
        <div
          ref={contextMenuRef}
          className={`dock-tab-context-menu dock-tab-context-menu--${panelMenuCascadeMode}`}
          style={{
            left: tabContextMenu.x,
            top: tabContextMenu.y,
          }}
          onContextMenu={(event) => event.preventDefault()}
        >
          <button
            className="dock-tab-context-menu-item"
            type="button"
            onClick={onHideContextPanel}
          >
            <span>{t('Hide')}</span>
          </button>
          <div className="dock-tab-context-menu-submenu-trigger">
            <button
              className="dock-tab-context-menu-item"
              type="button"
              aria-haspopup="menu"
            >
              <span>{t('Change to')}</span>
              <span className="dock-tab-context-menu-chevron" aria-hidden="true">{'>'}</span>
            </button>
            <div
              className="dock-tab-context-submenu dock-tab-context-submenu--categories"
              role="menu"
              aria-label={t('Change panel category')}
            >
              {CHANGE_TO_PANEL_GROUPS.map((group) => {
                const containsCurrentType = group.types.includes(tabContextMenu.panel.type);
                if (group.direct) {
                  const type = group.types[0];
                  return <button key={type} type="button" role="menuitem" disabled={containsCurrentType}
                    className={`dock-tab-context-menu-item ${containsCurrentType ? 'is-current' : ''}`}
                    onClick={event => { if (event.detail > 0) event.currentTarget.blur(); onChangeContextPanelType(type); }}>
                    <span>{t(group.label)}</span>
                  </button>;
                }
                return (
                  <div
                    key={group.label}
                    className="dock-tab-context-menu-submenu-trigger"
                    role="none"
                  >
                    <button
                      className={`dock-tab-context-menu-item ${containsCurrentType ? 'is-current' : ''}`}
                      type="button"
                      role="menuitem"
                      aria-haspopup="menu"
                    >
                      <span>{t(group.label)}</span>
                      <span className="dock-tab-context-menu-chevron" aria-hidden="true">{'>'}</span>
                    </button>
                    <div
                      className="dock-tab-context-submenu dock-tab-context-submenu--panels"
                      role="menu"
                      aria-label={t('{group} panels', { group: t(group.label) })}
                    >
                      {group.types.map((type) => {
                        const config = PANEL_CONFIGS[type];
                        const isCurrentType = tabContextMenu.panel.type === type;
                        const isWip = WIP_PANEL_TYPES.includes(type);
                        return (
                          <button
                            key={type}
                            className={`dock-tab-context-menu-item ${isCurrentType ? 'is-current' : ''}`}
                            type="button"
                            role="menuitem"
                            disabled={isCurrentType || isWip}
                            onClick={() => onChangeContextPanelType(type)}
                          >
                            <span>{t(config.title)}</span>
                            {isWip && <span className="dock-tab-context-menu-hint">{t('WIP')}</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <button
            className="dock-tab-context-menu-item"
            type="button"
            onClick={onFloatContextPanel}
          >
            <span>{t('Undock')}</span>
          </button>
          <button
            className="dock-tab-context-menu-item"
            type="button"
            onClick={onDetachContextPanelToWindow}
          >
            <span>{t('Undock to Window')}</span>
          </button>
        </div>
      )}
    </>
  );
}
