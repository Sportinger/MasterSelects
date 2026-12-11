import { IconDeviceMobile, IconDeviceTablet, IconLayoutGrid } from '@tabler/icons-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';

import {
  FACTORY_START_LAYOUT_ID,
  getVisibleSubLayoutId,
  getWorkspaceOverLayout,
  isWorkspaceOverLayoutId,
  useDockStore,
} from '../../stores/dockStore';
import type { SavedDockLayout } from '../../types/dock';
import { WorkspaceBarBrand } from './WorkspaceBarBrand';
import { WorkspacePageIcon } from './WorkspacePageIcon';
import { openPhoneEditor } from './openPhoneEditor';
import { useBottomSpace } from '../../hooks/useBottomSpace';
import './WorkspaceBar.css';
import { t } from '../../i18n';
import { dockLayoutDisplayName } from '../../stores/dockStore/panelRegistry';

function getVisibleLayouts(layouts: SavedDockLayout[]): SavedDockLayout[] {
  return layouts.filter((layout) => !isWorkspaceOverLayoutId(layout.id));
}

interface WorkspaceButtonProps {
  active: boolean;
  layout: SavedDockLayout;
  onSelect: (layoutId: string) => void;
}

function WorkspaceButton({ active, layout, onSelect }: WorkspaceButtonProps) {
  return (
    <button
      aria-current={active ? 'page' : undefined}
      className={`workspace-bar-mode toolbar-layout-switch${active ? ' active' : ''}`}
      data-layout-id={layout.id}
      onClick={() => onSelect(layout.id)}
      onPointerUp={(event) => event.currentTarget.blur()}
      title={t('Load {name}', { name: dockLayoutDisplayName(layout) })}
      type="button"
    >
      <WorkspacePageIcon layoutId={layout.id} size={20} />
      <span>{dockLayoutDisplayName(layout)}</span>
    </button>
  );
}

export function WorkspaceBar() {
  const {
    activeSavedLayoutId,
    loadSavedLayout,
    mediumLayoutOverride,
    overLayoutBaseId,
    savedLayouts,
    setMediumLayoutOverride,
  } = useDockStore(useShallow((state) => ({
    activeSavedLayoutId: state.activeSavedLayoutId,
    loadSavedLayout: state.loadSavedLayout,
    mediumLayoutOverride: state.mediumLayoutOverride,
    overLayoutBaseId: state.overLayoutBaseId,
    savedLayouts: state.savedLayouts,
    setMediumLayoutOverride: state.setMediumLayoutOverride,
  })));
  const [menuOpen, setMenuOpen] = useState(false);
  const [phoneEditorOpening, setPhoneEditorOpening] = useState(false);
  const [phoneEditorError, setPhoneEditorError] = useState<string | null>(null);
  const menuRootRef = useRef<HTMLDivElement>(null);
  const activeOverLayout = getWorkspaceOverLayout(activeSavedLayoutId);
  const mediumLayoutEnabled = mediumLayoutOverride ?? (activeOverLayout === 'medium');
  const overLayoutsAvailable = activeSavedLayoutId !== FACTORY_START_LAYOUT_ID;
  const visibleActiveLayoutId = getVisibleSubLayoutId(activeSavedLayoutId, overLayoutBaseId);
  const visibleLayouts = useMemo(() => getVisibleLayouts(savedLayouts), [savedLayouts]);
  const favoriteLayouts = useMemo(
    () => visibleLayouts.filter((layout) => layout.favorite === true),
    [visibleLayouts],
  );

  useEffect(() => {
    if (!menuOpen) return undefined;

    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!menuRootRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };

    document.addEventListener('pointerdown', closeOnOutsidePointer);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [menuOpen]);

  const openPhone = async () => {
    if (phoneEditorOpening) return;
    setPhoneEditorOpening(true);
    setPhoneEditorError(null);
    const result = await openPhoneEditor();
    if (!result.ok) setPhoneEditorError(result.message);
    // Normally the page is gone by now; if the user stayed (a cancelled leave prompt), the controls work again.
    window.setTimeout(() => setPhoneEditorOpening(false), result.ok ? 4000 : 0);
  };

  const bottomSpace = useBottomSpace('--workspace-bar-space');

  const selectLayout = (layoutId: string) => {
    loadSavedLayout(layoutId);
    setMenuOpen(false);
  };

  return (
    <nav aria-label={t('Workspaces')} className="workspace-bar" ref={bottomSpace}>
      <WorkspaceBarBrand />

      <div aria-label={t('Favorite workspaces')} className="workspace-bar-modes" role="group">
        {favoriteLayouts.map((layout) => (
          <WorkspaceButton
            active={layout.id === visibleActiveLayoutId}
            key={layout.id}
            layout={layout}
            onSelect={selectLayout}
          />
        ))}
      </div>

      <div className="workspace-bar-layouts" ref={menuRootRef}>
        <button
          aria-label={t('Medium mode')}
          aria-pressed={mediumLayoutEnabled}
          className="workspace-bar-over-layout-toggle workspace-bar-medium-toggle"
          disabled={!overLayoutsAvailable}
          onClick={() => setMediumLayoutOverride(!mediumLayoutEnabled)}
          onPointerUp={(event) => event.currentTarget.blur()}
          title={mediumLayoutEnabled ? t('Disable Medium design') : t('Enable Medium design')}
          type="button"
        >
          <IconDeviceTablet aria-hidden="true" size={17} stroke={1.7} />
          <span>{t('Medium')}</span>
        </button>

        {/* Mobile is the phone editor at /m on every device (owner decision 2026-10-27). It navigates,
            so it is not a pressed toggle; the legacy Mobile dock layout is off (legacyMobileLayout.ts). */}
        <button
          aria-label={t('Mobile mode')}
          className="workspace-bar-over-layout-toggle workspace-bar-mobile-toggle"
          disabled={phoneEditorOpening}
          onClick={() => void openPhone()}
          onPointerUp={(event) => event.currentTarget.blur()}
          title={phoneEditorError ?? t('Open the phone editor')}
          type="button"
        >
          <IconDeviceMobile aria-hidden="true" size={17} stroke={1.7} />
          <span>{t('Mobile')}</span>
        </button>
        {phoneEditorError ? (
          <span className="workspace-bar-mobile-error" role="alert">{phoneEditorError}</span>
        ) : null}

        <button
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          className={`workspace-bar-layouts-trigger${menuOpen ? ' active' : ''}`}
          onClick={() => setMenuOpen((open) => !open)}
          onPointerUp={(event) => event.currentTarget.blur()}
          title={t('All layouts')}
          type="button"
        >
          <IconLayoutGrid aria-hidden="true" size={16} stroke={1.7} />
          <span>{t('Layouts')}</span>
        </button>

        {menuOpen && (
          <div aria-label={t('All layouts')} className="workspace-bar-layouts-menu" role="menu">
            {visibleLayouts.map((layout) => {
              const active = layout.id === visibleActiveLayoutId;
              return (
                <button
                  aria-checked={active}
                  className={active ? 'active' : undefined}
                  key={layout.id}
                  onClick={() => selectLayout(layout.id)}
                  onPointerUp={(event) => event.currentTarget.blur()}
                  role="menuitemradio"
                  type="button"
                >
                  <WorkspacePageIcon layoutId={layout.id} size={16} />
                  <span>{dockLayoutDisplayName(layout)}</span>
                  {layout.favorite && (
                    <span aria-hidden="true" className="workspace-bar-favorite" title={t('Favorite')}>★</span>
                  )}
                </button>
              );
            })}
            <div aria-hidden="true" className="workspace-bar-layouts-separator" />
            <button
              aria-disabled={phoneEditorOpening}
              className="workspace-bar-phone-editor"
              onClick={() => {
                setMenuOpen(false);
                void openPhone();
              }}
              onPointerUp={(event) => event.currentTarget.blur()}
              role="menuitem"
              type="button"
            >
              <IconDeviceMobile aria-hidden="true" size={16} stroke={1.7} />
              <span>{t('Phone editor')}</span>
            </button>
          </div>
        )}
      </div>
    </nav>
  );
}
