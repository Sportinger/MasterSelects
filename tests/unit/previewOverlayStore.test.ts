import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getPreviewOverlayItems,
  hasVisibleSceneOverlay,
  PREVIEW_OVERLAY_ITEMS,
  PREVIEW_OVERLAY_MODES,
  resolvePreviewOverlayFlags,
  resolvePreviewOverlayMode,
} from '../../src/services/previewOverlayCatalog';
import { usePreviewOverlayStore } from '../../src/stores/previewOverlayStore';
import { togglePreviewPanelOverlay } from '../../src/components/preview/overlayMenu/usePreviewOverlayVisibility';

const idle = {
  editCameraModeActive: false, editMode: false, isPlaying: false, maskPanelActive: false,
  playbackInEdit: false, sceneNavEnabled: false, textClipEditMode: false,
};
const store = () => usePreviewOverlayStore.getState();

describe('preview overlay modes', () => {
  it('resolves every mode', () => {
    expect(resolvePreviewOverlayMode(idle)).toBe('preview');
    expect(resolvePreviewOverlayMode({ ...idle, isPlaying: true })).toBe('playback');
    expect(resolvePreviewOverlayMode({ ...idle, sceneNavEnabled: true })).toBe('navigate');
    expect(resolvePreviewOverlayMode({ ...idle, editMode: true, editCameraModeActive: true, sceneNavEnabled: true })).toBe('view3d');
    expect(resolvePreviewOverlayMode({ ...idle, editMode: true })).toBe('edit');
    expect(resolvePreviewOverlayMode({ ...idle, editMode: true, textClipEditMode: true })).toBe('text');
    expect(resolvePreviewOverlayMode({ ...idle, maskPanelActive: true })).toBe('mask');
  });

  it('keeps the Edit settings while playing in Edit mode unless playback is extended to it', () => {
    const editing = { ...idle, editMode: true, isPlaying: true };
    expect(resolvePreviewOverlayMode(editing)).toBe('edit');
    expect(resolvePreviewOverlayMode({ ...editing, playbackInEdit: true })).toBe('playback');
  });
});

describe('preview overlay settings', () => {
  beforeEach(() => store().resetOverlays());

  it('starts with a clean 3D scene during playback and the grid only in edit views', () => {
    expect(hasVisibleSceneOverlay(resolvePreviewOverlayFlags('playback', {}))).toBe(false);
    expect(resolvePreviewOverlayFlags('preview', {})).toMatchObject({ gizmo: true, models: true, floorGrid: false });
    expect(resolvePreviewOverlayFlags('view3d', {})).toMatchObject({ floorGrid: true, cameras: true });
  });

  it('changes one mode only and keeps the choices while the main switch is off', () => {
    store().setOverlay('edit', 'thirds', true);
    const { overrides } = store();
    expect(resolvePreviewOverlayFlags('edit', overrides).thirds).toBe(true);
    expect(resolvePreviewOverlayFlags('preview', overrides).thirds).toBe(false);
    expect(Object.values(resolvePreviewOverlayFlags('edit', overrides, false)).some(Boolean)).toBe(false);
    expect(store().overrides).toBe(overrides);
  });

  it('switches everything a mode lists on and off, and resets one or all modes', () => {
    for (const { id: mode } of PREVIEW_OVERLAY_MODES) {
      store().setAllOverlays(mode, true);
      const on = resolvePreviewOverlayFlags(mode, store().overrides);
      expect(getPreviewOverlayItems(mode, false).every((item) => on[item.id])).toBe(true);
      store().setAllOverlays(mode, false);
      expect(Object.entries(resolvePreviewOverlayFlags(mode, store().overrides))
        .filter(([id, visible]) => visible && getPreviewOverlayItems(mode, false).some((item) => item.id === id))).toEqual([]);
    }
    store().resetOverlays('edit');
    expect(resolvePreviewOverlayFlags('edit', store().overrides)).toEqual(resolvePreviewOverlayFlags('edit', {}));
    expect(resolvePreviewOverlayFlags('view3d', store().overrides).floorGrid).toBe(false);
    store().resetOverlays();
    expect(store().overrides).toEqual({});
  });

  it('never turns on an overlay the mode cannot draw', () => {
    expect(resolvePreviewOverlayFlags('view3d', { view3d: { rulers: true } }).rulers).toBe(false);
    expect(PREVIEW_OVERLAY_ITEMS.every((item) => item.on.every((mode) => !item.off.includes(mode)))).toBe(true);
  });

  it('lists the layer frames for playback only when playback covers Edit mode', () => {
    const lists = (extended: boolean) => getPreviewOverlayItems('playback', extended).some((item) => item.id === 'selectedFrame');
    expect([lists(false), lists(true)]).toEqual([false, true]);
  });

  it('shows rulers again when the shortcut is used in a mode that hides them', () => {
    const togglePanel = vi.fn();
    store().setOverlay('edit', 'rulers', false);
    togglePreviewPanelOverlay('rulers', 'edit', true, togglePanel);
    expect(togglePanel).not.toHaveBeenCalled();
    expect(resolvePreviewOverlayFlags('edit', store().overrides).rulers).toBe(true);
    togglePreviewPanelOverlay('rulers', 'edit', true, togglePanel);
    expect(togglePanel).toHaveBeenCalledOnce();
  });
});
