import { useCallback, useEffect, useMemo } from 'react';
import { renderHostPort } from '../../../services/render/renderHostPort';
import {
  getPreviewOverlayItems,
  hasVisibleSceneOverlay,
  resolvePreviewOverlayFlags,
  resolvePreviewOverlayMode,
  type PreviewOverlayFlags,
  type PreviewOverlayMode,
  type PreviewOverlayModeInput,
} from '../../../services/previewOverlayCatalog';
import { useEngineStore } from '../../../stores/engineStore';
import { usePreviewOverlayStore } from '../../../stores/previewOverlayStore';

interface UsePreviewOverlayVisibilityOptions {
  /** The preview's main switch. */
  enabled: boolean;
  input: Omit<PreviewOverlayModeInput, 'playbackInEdit'>;
  showRulers: boolean;
  /** This preview shows the main picture, not one rendered for its own edit camera. */
  showsSharedPicture: boolean;
  showTransparencyGrid: boolean;
  toggleRulers: () => void;
  toggleTransparency: () => void;
}

interface PreviewOverlayVisibility {
  mode: PreviewOverlayMode;
  overlays: PreviewOverlayFlags;
  toggleVisibleRulers: () => void;
  toggleVisibleTransparency: () => void;
  transparencyVisible: boolean;
}

/** Whether the Playback settings show anything of the 3D scene. */
export function useSceneOverlayDuringPlayback(): boolean {
  return usePreviewOverlayStore((state) => hasVisibleSceneOverlay(resolvePreviewOverlayFlags('playback', state.overrides)));
}

/**
 * Switches rulers or the transparency grid from a button or shortcut. Both are a setting of the
 * preview panel that a mode can hide: switching on what this mode hides shows it here, too.
 */
export function togglePreviewPanelOverlay(
  id: 'rulers' | 'transparency',
  mode: PreviewOverlayMode,
  panelOn: boolean,
  togglePanel: () => void,
): void {
  const store = usePreviewOverlayStore.getState();
  const available = getPreviewOverlayItems(mode, store.playbackInEdit).some((item) => item.id === id);
  const hiddenByMode = available && !resolvePreviewOverlayFlags(mode, store.overrides)[id];
  if (hiddenByMode) store.setOverlay(mode, id, true);
  if (!panelOn || !hiddenByMode) togglePanel();
}

/**
 * The engine draws the visible gizmo into the picture. Previews that show the shared main picture
 * switch it here; a preview with its own edit camera carries the choice in its viewport override.
 */
function useSharedSceneGizmoVisibility(showsSharedPicture: boolean, visible: boolean): void {
  const setSceneGizmoVisible = useEngineStore((state) => state.setSceneGizmoVisible);
  useEffect(() => {
    if (!showsSharedPicture) return undefined;
    setSceneGizmoVisible(visible);
    renderHostPort.requestRender();
    return () => setSceneGizmoVisible(true);
  }, [setSceneGizmoVisible, showsSharedPicture, visible]);
}

/** The overlay mode of one preview and what it shows there. */
export function usePreviewOverlayVisibility({
  enabled,
  input,
  showRulers,
  showsSharedPicture,
  showTransparencyGrid,
  toggleRulers,
  toggleTransparency,
}: UsePreviewOverlayVisibilityOptions): PreviewOverlayVisibility {
  const overrides = usePreviewOverlayStore((state) => state.overrides);
  const playbackInEdit = usePreviewOverlayStore((state) => state.playbackInEdit);
  const mode = resolvePreviewOverlayMode({ ...input, playbackInEdit });
  const overlays = useMemo(() => resolvePreviewOverlayFlags(mode, overrides, enabled), [enabled, mode, overrides]);
  const toggleVisibleRulers = useCallback(
    () => togglePreviewPanelOverlay('rulers', mode, showRulers, toggleRulers),
    [mode, showRulers, toggleRulers],
  );
  const toggleVisibleTransparency = useCallback(
    () => togglePreviewPanelOverlay('transparency', mode, showTransparencyGrid, toggleTransparency),
    [mode, showTransparencyGrid, toggleTransparency],
  );
  useSharedSceneGizmoVisibility(showsSharedPicture, overlays.gizmo);
  return {
    mode,
    overlays,
    toggleVisibleRulers,
    toggleVisibleTransparency,
    transparencyVisible: showTransparencyGrid && overlays.transparency,
  };
}
