import { create } from 'zustand';
import { persist, subscribeWithSelector } from 'zustand/middleware';
import {
  getPreviewOverlayItems,
  PREVIEW_OVERLAY_ITEMS,
  type PreviewOverlayId,
  type PreviewOverlayMode,
  type PreviewOverlayOverrides,
} from '../services/previewOverlayCatalog';

interface PreviewOverlayState {
  /** Only choices that differ from the defaults, so a new default reaches everyone who never changed it. */
  overrides: PreviewOverlayOverrides;
  /** The Playback settings also apply while playing in Edit mode. */
  playbackInEdit: boolean;
  setOverlay: (mode: PreviewOverlayMode, id: PreviewOverlayId, visible: boolean) => void;
  setAllOverlays: (mode: PreviewOverlayMode, visible: boolean) => void;
  resetOverlays: (mode?: PreviewOverlayMode) => void;
  setPlaybackInEdit: (value: boolean) => void;
}

function withOverlay(
  overrides: PreviewOverlayOverrides,
  mode: PreviewOverlayMode,
  ids: readonly PreviewOverlayId[],
  visible: boolean,
): PreviewOverlayOverrides {
  const next = { ...overrides[mode] };
  for (const item of PREVIEW_OVERLAY_ITEMS) {
    if (!ids.includes(item.id)) continue;
    if (item.on.includes(mode) === visible) delete next[item.id];
    else next[item.id] = visible;
  }
  return { ...overrides, [mode]: next };
}

/**
 * Which overlays the previews draw, per preview mode. A preference of this browser: it is neither
 * part of the project nor of the undo history, and it stays the same across workspaces.
 */
export const usePreviewOverlayStore = create<PreviewOverlayState>()(
  subscribeWithSelector(
    persist(
      (set) => ({
        overrides: {},
        playbackInEdit: false,
        setOverlay: (mode, id, visible) => set((state) => ({
          overrides: withOverlay(state.overrides, mode, [id], visible),
        })),
        setAllOverlays: (mode, visible) => set((state) => ({
          overrides: withOverlay(
            state.overrides, mode, getPreviewOverlayItems(mode, state.playbackInEdit).map((item) => item.id), visible,
          ),
        })),
        resetOverlays: (mode) => set((state) => (mode
          ? { overrides: { ...state.overrides, [mode]: {} } }
          : { overrides: {}, playbackInEdit: false })),
        setPlaybackInEdit: (playbackInEdit) => set({ playbackInEdit }),
      }),
      { name: 'masterselects-preview-overlays' },
    ),
  ),
);
