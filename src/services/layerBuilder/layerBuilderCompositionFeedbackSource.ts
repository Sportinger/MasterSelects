import type { MediaFile } from '../../stores/mediaStore/types';
import type { FrameContext } from './types';
import type { LayerBuilderVideoSourceResolution } from './layerBuilderVideoSources';

/**
 * Preview source of a composition-feedback clip. The main preview and export fill the layer with the
 * composition's previous rendered output (see CompositionFeedbackMemory), laid out at the composition size.
 * The preview stream of the same Live Input stays on the source for the renderers that do not keep that
 * memory (separate preview targets, worker render modes); they show the stream as before.
 */
export function withCompositionFeedbackSource(
  ctx: Pick<FrameContext, 'compositionById'>,
  mediaFile: Pick<MediaFile, 'liveInput'> | undefined,
  streamSource: LayerBuilderVideoSourceResolution | null,
): LayerBuilderVideoSourceResolution | null {
  const liveInput = mediaFile?.liveInput;
  if (liveInput?.kind !== 'composition-feedback') return streamSource;
  const composition = ctx.compositionById.get(liveInput.compositionId);
  return {
    source: { ...(streamSource?.source ?? { type: 'video' }), compositionFeedbackId: liveInput.compositionId },
    intrinsicSize: { width: composition?.width, height: composition?.height },
  };
}
