import { useEffect, useId } from 'react';
import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import { renderHostPort } from '../../../services/render/renderHostPort';
import { useEngineStore } from '../../../stores/engineStore';

interface SharedSceneGizmoState {
  /** Previews that show the main picture, and whether each one wants the gizmo in it. */
  previews: ReadonlyMap<string, boolean>;
}

const useSharedSceneGizmoStore = create<SharedSceneGizmoState>()(
  subscribeWithSelector((): SharedSceneGizmoState => ({ previews: new Map() })),
);

function updatePreviews(change: (previews: Map<string, boolean>) => void): void {
  const previews = new Map(useSharedSceneGizmoStore.getState().previews);
  change(previews);
  useSharedSceneGizmoStore.setState({ previews });
  useEngineStore.getState().setSceneGizmoVisible(previews.size === 0 || [...previews.values()].includes(true));
  renderHostPort.requestRender();
}

/**
 * The engine draws the visible gizmo into the picture, and all previews of the main picture share
 * it. The gizmo is in there while one of them wants it. Returns true for a preview that hides the
 * gizmo meanwhile: it needs a picture of its own (`viewportOverride`).
 */
export function useSharedSceneGizmo(showsSharedPicture: boolean, visible: boolean): boolean {
  const previewKey = useId();
  useEffect(() => {
    if (!showsSharedPicture) return undefined;
    updatePreviews((previews) => previews.set(previewKey, visible));
    return () => updatePreviews((previews) => previews.delete(previewKey));
  }, [previewKey, showsSharedPicture, visible]);
  const sharedVisible = useSharedSceneGizmoStore((state) => [...state.previews.values()].includes(true));
  return showsSharedPicture && !visible && sharedVisible;
}
