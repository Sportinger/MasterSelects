export interface RenderReferenceSize {
  width: number;
  height: number;
}

interface StoredRenderReferenceSize extends RenderReferenceSize {
  renderWidth: number;
  renderHeight: number;
}

const RENDER_REFERENCE_STATE_KEY = Symbol.for('masterselects.renderReferenceState');

function readStoredRenderReference(): StoredRenderReferenceSize | undefined {
  return (globalThis as typeof globalThis & {
    [RENDER_REFERENCE_STATE_KEY]?: StoredRenderReferenceSize;
  })[RENDER_REFERENCE_STATE_KEY];
}

/**
 * The composition-space frame the preview composites in (the active composition, or the
 * output resolution without one), as set with the preview resolution
 * (useEngineResolutionSync), or null before the first resolution.
 */
export function getPreviewRenderReferenceSize(): RenderReferenceSize | null {
  const stored = readStoredRenderReference();
  return stored && stored.width > 0 && stored.height > 0
    ? { width: stored.width, height: stored.height }
    : null;
}

export function resolveRenderReferenceSize(
  renderWidth: number,
  renderHeight: number,
  isExporting: boolean,
  exportCompositionSize?: RenderReferenceSize,
): RenderReferenceSize {
  if (isExporting) {
    return exportCompositionSize ?? { width: renderWidth, height: renderHeight };
  }

  const stored = readStoredRenderReference();
  return stored?.renderWidth === renderWidth && stored.renderHeight === renderHeight
    ? { width: stored.width, height: stored.height }
    : { width: renderWidth, height: renderHeight };
}
