import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getPreviewOverlayItems,
  hasVisibleSceneOverlay,
  resolvePreviewOverlayFlags,
  resolvePreviewOverlayMode,
  type PreviewOverlayFlags,
  type PreviewOverlayMode,
  type PreviewOverlayModeInput,
} from '../../../services/previewOverlayCatalog';
import { usePreviewOverlayStore } from '../../../stores/previewOverlayStore';
import { useSharedSceneGizmo } from './useSharedSceneGizmo';
import { t } from '../../../i18n';

const RULERS_NOTICE_MS = 5000;
const RULERS_BLOCKED_NOTICE = {
  overlays: t('Rulers are hidden with all overlays. Turn overlays on with the button at the top left.'),
  camera: t('Rulers do not show in a 3D camera view. They appear in the other views of this preview.'),
  source: t('Rulers do not show in the Source Monitor. They appear when the composition is back.'),
} as const;

interface UsePreviewOverlayVisibilityOptions {
  /** The preview's main switch. */
  enabled: boolean;
  input: Omit<PreviewOverlayModeInput, 'playbackInEdit'>;
  /** What this preview shows instead of a picture with composition pixels to measure. */
  rulersBlockedBy: 'camera' | 'source' | null;
  showRulers: boolean;
  /** This preview shows the main picture, not one rendered for its own edit camera. */
  showsSharedPicture: boolean;
  showTransparencyGrid: boolean;
  toggleRulers: () => void;
  toggleTransparency: () => void;
}

interface PreviewOverlayVisibility {
  mode: PreviewOverlayMode;
  /** Another preview shows the gizmo in the shared main picture, this one hides it. */
  needsOwnPicture: boolean;
  overlays: PreviewOverlayFlags;
  /** Why the rulers just switched on do not appear. */
  rulersNotice: string | null;
  rulersVisible: boolean;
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

/** The overlay mode of one preview and what it shows there. */
export function usePreviewOverlayVisibility({
  enabled,
  input,
  rulersBlockedBy,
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
  const [rulersNotice, setRulersNotice] = useState<string | null>(null);
  const toggleVisibleRulers = useCallback(() => {
    // With the main switch off nothing would change on screen: explain it and keep the setting.
    if (!enabled) {
      setRulersNotice(RULERS_BLOCKED_NOTICE.overlays);
      return;
    }
    setRulersNotice(rulersBlockedBy && !showRulers ? RULERS_BLOCKED_NOTICE[rulersBlockedBy] : null);
    togglePreviewPanelOverlay('rulers', mode, showRulers, toggleRulers);
  }, [enabled, mode, rulersBlockedBy, showRulers, toggleRulers]);
  useEffect(() => {
    if (!rulersNotice) return undefined;
    const timer = window.setTimeout(() => setRulersNotice(null), RULERS_NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [rulersNotice]);
  // Reason gone (overlays back on, other view): the notice would be wrong now.
  useEffect(() => setRulersNotice(null), [enabled, rulersBlockedBy]);
  const toggleVisibleTransparency = useCallback(
    () => togglePreviewPanelOverlay('transparency', mode, showTransparencyGrid, toggleTransparency),
    [mode, showTransparencyGrid, toggleTransparency],
  );
  const needsOwnPicture = useSharedSceneGizmo(showsSharedPicture, overlays.gizmo);
  return {
    mode,
    needsOwnPicture,
    overlays,
    rulersNotice,
    rulersVisible: showRulers && overlays.rulers && !rulersBlockedBy,
    toggleVisibleRulers,
    toggleVisibleTransparency,
    transparencyVisible: showTransparencyGrid && overlays.transparency,
  };
}
