import type { MediaFile } from '../../stores/mediaStore/types';
import type { FrameContext } from './types';
import type { LayerBuilderVideoSourceResolution } from './layerBuilderVideoSources';

/**
 * Preview source of a composition-feedback clip: the renderer fills the layer with the composition's
 * previous rendered output (see CompositionFeedbackMemory), sized like the composition.
 */
export function resolveLayerBuilderCompositionFeedbackSource(
  ctx: Pick<FrameContext, 'compositionById'>,
  mediaFile?: Pick<MediaFile, 'liveInput'>,
): LayerBuilderVideoSourceResolution | null {
  const liveInput = mediaFile?.liveInput;
  if (liveInput?.kind !== 'composition-feedback') return null;
  const composition = ctx.compositionById.get(liveInput.compositionId);
  return {
    source: { type: 'video', compositionFeedbackId: liveInput.compositionId },
    intrinsicSize: { width: composition?.width, height: composition?.height },
  };
}
