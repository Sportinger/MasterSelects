import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { useContextMenuPosition } from '../../../hooks/useContextMenuPosition';
import { withShortcutHint } from '../../../services/shortcutRegistry';
import {
  getPreviewOverlayItems,
  PREVIEW_OVERLAY_MODES,
  PREVIEW_OVERLAY_SECTIONS,
  resolvePreviewOverlayFlags,
  type PreviewOverlayMode,
} from '../../../services/previewOverlayCatalog';
import { usePreviewOverlayStore } from '../../../stores/previewOverlayStore';
import { InspectorSelect } from '../../inspector/InspectorSelect';
import {
  ResolveInspectorRow,
  ResolveInspectorSection,
} from '../../panels/properties/resolveInspector/ResolveInspectorPrimitives';
import './PreviewOverlayMenu.css';
import { t } from '../../../i18n';

export interface PreviewOverlayMenuAnchor {
  x: number;
  y: number;
  /** Opened with the keyboard: focus starts on the first control and returns to the button. */
  keyboard: boolean;
  trigger: HTMLElement;
}

interface PreviewOverlayMenuProps {
  anchor: PreviewOverlayMenuAnchor;
  currentMode: PreviewOverlayMode;
  enabled: boolean;
  onClose: () => void;
  onEnabledChange: (enabled: boolean) => void;
  onToggleRulers: () => void;
  onToggleTransparency: () => void;
  showRulers: boolean;
  showTransparencyGrid: boolean;
}

interface OverlayCheckboxProps {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange: (checked: boolean) => void;
  title?: string;
}

function OverlayCheckbox({ checked, disabled = false, label, onChange, title }: OverlayCheckboxProps) {
  const id = useId();
  return (
    <ResolveInspectorRow className="preview-overlay-menu-row" disabled={disabled} label={label} labelFor={id} title={title}>
      <input
        checked={checked}
        disabled={disabled}
        id={id}
        onChange={(event) => onChange(event.target.checked)}
        type="checkbox"
      />
    </ResolveInspectorRow>
  );
}

/** Per-mode settings for everything the preview draws over the picture, like Blender's Viewport Overlays. */
export function PreviewOverlayMenu({
  anchor,
  currentMode,
  enabled,
  onClose,
  onEnabledChange,
  onToggleRulers,
  onToggleTransparency,
  showRulers,
  showTransparencyGrid,
}: PreviewOverlayMenuProps) {
  const { menuRef, adjustedPosition } = useContextMenuPosition(anchor);
  const { overrides, playbackInEdit, resetOverlays, setAllOverlays, setOverlay, setPlaybackInEdit } = usePreviewOverlayStore();
  // Until a mode is picked here, the menu follows the preview.
  const [pickedMode, setPickedMode] = useState<PreviewOverlayMode | null>(null);
  const mode = pickedMode ?? currentMode;
  const flags = resolvePreviewOverlayFlags(mode, overrides);
  const items = getPreviewOverlayItems(mode, playbackInEdit);
  const panelSwitches = { rulers: showRulers, transparency: showTransparencyGrid };
  const modeEntry = PREVIEW_OVERLAY_MODES.find((candidate) => candidate.id === mode);
  const modeLabel = modeEntry ? t(modeEntry.label) : mode;
  const openedWith = useRef(anchor);

  useEffect(() => {
    const menu = menuRef.current;
    const { keyboard, trigger } = openedWith.current;
    if (keyboard) menu?.querySelector<HTMLElement>('input, button')?.focus({ preventScroll: true });
    else menu?.focus({ preventScroll: true });
    return () => {
      if (keyboard) trigger.focus({ preventScroll: true });
    };
  }, [menuRef]);

  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (menuRef.current?.contains(target) || target.closest('.inspector-select-touch-layer')) return;
      // The button handles its own clicks: it switches all overlays or closes this menu.
      if (openedWith.current.trigger.contains(target)) return;
      onClose();
    };
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('pointerdown', closeOutside, true);
    window.addEventListener('keydown', closeOnEscape);
    window.addEventListener('resize', onClose);
    return () => {
      window.removeEventListener('pointerdown', closeOutside, true);
      window.removeEventListener('keydown', closeOnEscape);
      window.removeEventListener('resize', onClose);
    };
  }, [menuRef, onClose]);

  const releasePointerFocus = (event: ReactPointerEvent<HTMLDivElement>) => {
    const control = event.target instanceof Element ? event.target.closest<HTMLElement>('label, input, button') : null;
    if (!control || control.closest('.inspector-select')) return;
    // After the click, so a label still reaches its checkbox; Escape and the next Tab stay in the menu.
    window.setTimeout(() => menuRef.current?.focus({ preventScroll: true }), 0);
  };

  const keepKeysInMenu = (event: KeyboardEvent<HTMLDivElement>) => {
    // Space, arrows and letters must not reach playback and tool shortcuts.
    if (event.key === 'Escape') return;
    event.stopPropagation();
  };

  return createPortal(
    <div
      ref={menuRef}
      aria-label={t('Preview overlays')}
      className="preview-overlay-menu"
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={keepKeysInMenu}
      onPointerUp={releasePointerFocus}
      role="dialog"
      style={{ left: adjustedPosition?.x ?? anchor.x, top: adjustedPosition?.y ?? anchor.y }}
      tabIndex={-1}
    >
      <div className="preview-overlay-menu-head">
        <OverlayCheckbox
          checked={enabled}
          label={t('Show overlays')}
          onChange={onEnabledChange}
          title={t('Main switch of this preview; keeps the settings below')}
        />
        <div className="preview-overlay-menu-mode">
          <span>{t('Mode')}</span>
          <InspectorSelect
            ariaLabel={t('Overlay mode')}
            onChange={setPickedMode}
            options={PREVIEW_OVERLAY_MODES.map(({ id, label }) => ({
              value: id, label: id === currentMode ? t('{mode} · now', { mode: t(label) }) : t(label),
            }))}
            value={mode}
          />
        </div>
        <div className="preview-overlay-menu-actions">
          <button type="button" onClick={() => setAllOverlays(mode, true)}>{t('All on')}</button>
          <button type="button" onClick={() => setAllOverlays(mode, false)}>{t('All off')}</button>
          <button type="button" onClick={() => resetOverlays(mode)} title={t('Defaults for {mode}', { mode: modeLabel })}>{t('Reset')}</button>
          <button type="button" onClick={() => resetOverlays()} title={t('Defaults for every mode')}>{t('Reset all modes')}</button>
        </div>
      </div>

      <div className={`preview-overlay-menu-body${enabled ? '' : ' is-off'}`}>
        {mode === 'playback' && (
          <div className="preview-overlay-menu-wide">
            <OverlayCheckbox
              checked={playbackInEdit}
              label={t('Use in Edit mode too')}
              onChange={setPlaybackInEdit}
              title={t('On: these settings also apply while playing in Edit mode. Off: Edit mode keeps its own overlays during playback.')}
            />
          </div>
        )}
        {PREVIEW_OVERLAY_SECTIONS.map((section) => {
          const sectionItems = items.filter((item) => item.section === section.id);
          if (sectionItems.length === 0) return null;
          return (
            <ResolveInspectorSection key={section.id} title={t(section.label)}>
              {sectionItems.map((item) => {
                const waitsForPanel = (item.id === 'rulers' || item.id === 'transparency') && !panelSwitches[item.id];
                return (
                  <OverlayCheckbox
                    key={item.id}
                    checked={flags[item.id]}
                    disabled={waitsForPanel}
                    label={t(item.label)}
                    onChange={(visible) => setOverlay(mode, item.id, visible)}
                    title={waitsForPanel ? t('Off for this preview: turn it on under This Preview') : t(item.title)}
                  />
                );
              })}
            </ResolveInspectorSection>
          );
        })}
        <ResolveInspectorSection title={t('This Preview')}>
          <OverlayCheckbox
            checked={showRulers}
            label={t('Rulers')}
            onChange={onToggleRulers}
            title={withShortcutHint(t('Rulers of this preview, in every mode'), 'preview.toggleRulers')}
          />
          <OverlayCheckbox
            checked={showTransparencyGrid}
            label={t('Transparency grid')}
            onChange={onToggleTransparency}
            title={t('Checkerboard of this preview, in every mode')}
          />
        </ResolveInspectorSection>
      </div>
    </div>,
    document.body,
  );
}
