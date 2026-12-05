import type { LayerRenderData } from '../../core/types';
import type { NestedCompositionData } from '../../../types/layers';

/**
 * Nested compositions shown as 3D scene planes.
 *
 * The shared scene pass submits its own command buffer, so a plane's composition frame must be
 * rendered and submitted before it: the regular nested pre-render (batched with the 2D composite)
 * runs too late. Planes that show the same frame of the same composition share one render; eight
 * planes that crop eight regions of one composition cost one child render per frame.
 */

/** Frame identity under which planes of one composition share a render; null = never shared. */
export function sceneNestedShareKey(nested: NestedCompositionData): string | null {
  // A transition's partial layer set is not the composition's frame.
  if (nested.partial === true) return null;
  const currentTime = nested.currentTime;
  if (typeof currentTime !== 'number' || !Number.isFinite(currentTime)) return null;
  const frameRate = typeof nested.frameRate === 'number' && Number.isFinite(nested.frameRate) && nested.frameRate > 0
    ? nested.frameRate
    : 30;
  return JSON.stringify([
    nested.compositionId,
    nested.width,
    nested.height,
    frameRate,
    Math.round(currentTime * frameRate),
  ]);
}

/** One frame's shared renders: the first plane of a composition frame renders it, the rest reuse it. */
export class SceneNestedRenderShare {
  private readonly views = new Map<string, GPUTextureView | null>();
  rendered = 0;
  shared = 0;

  resolve(nested: NestedCompositionData, render: () => GPUTextureView | null): GPUTextureView | null {
    const key = sceneNestedShareKey(nested);
    if (key !== null && this.views.has(key)) {
      this.shared += 1;
      return this.views.get(key) ?? null;
    }
    const view = render();
    this.rendered += 1;
    if (key !== null) this.views.set(key, view);
    return view;
  }
}

/** Identity of one plane's composition render: the composition and the plane layer that renders it. */
export function sceneNestedOccurrenceKey(compositionId: string, layerId: string): string {
  return JSON.stringify([compositionId, layerId]);
}

/**
 * Content epoch at which each plane occurrence last rendered its composition frame. While the
 * epoch stands (only the scene camera moved, see RenderLoop.requestCameraRender), the plane can
 * show that frame again instead of rendering the composition: an orbit around eight stage
 * screens costs no child render per frame.
 */
export class SceneNestedFrameEpochs {
  private readonly epochs = new Map<string, number>();
  private readonly limit: number;

  constructor(limit = 64) {
    this.limit = limit;
  }

  canReuse(occurrence: string, epoch: number | null): boolean {
    return epoch !== null && this.epochs.get(occurrence) === epoch;
  }

  record(occurrence: string, epoch: number | null, rendered: boolean): void {
    this.epochs.delete(occurrence);
    if (!rendered || epoch === null) return;
    this.epochs.set(occurrence, epoch);
    if (this.epochs.size > this.limit) this.epochs.delete(this.epochs.keys().next().value!);
  }
}

export function isSceneNestedCompositionLayer(data: LayerRenderData): boolean {
  return data.layer.is3D === true && !!data.layer.source?.nestedComposition;
}

export interface SceneNestedPreRenderResult {
  /** Child renders issued (at most one per composition frame). */
  rendered: number;
  /** Planes that reused another plane's render. */
  shared: number;
  /** Planes whose composition frame was not available; the caller drops them. */
  failed: LayerRenderData[];
}

/**
 * Renders the composition frame of every 3D nested-composition entry and assigns it as the
 * entry's texture. `render` records into the caller's encoder, which the caller submits before
 * the scene pass.
 */
export function preRenderSceneNestedCompositions(
  entries: readonly LayerRenderData[],
  render: (data: LayerRenderData, nested: NestedCompositionData) => GPUTextureView | null,
): SceneNestedPreRenderResult {
  const share = new SceneNestedRenderShare();
  const failed: LayerRenderData[] = [];
  for (const data of entries) {
    const nested = data.layer.source?.nestedComposition;
    if (!nested || data.layer.is3D !== true) continue;
    const view = share.resolve(nested, () => render(data, nested));
    if (view) {
      data.textureView = view;
    } else {
      data.textureView = null;
      failed.push(data);
    }
  }
  return { rendered: share.rendered, shared: share.shared, failed };
}
