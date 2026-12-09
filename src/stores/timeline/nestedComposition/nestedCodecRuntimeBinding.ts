import type { TimelineClip } from '../../../types/timeline';
import { flags } from '../../../engine/featureFlags';
import { bindSourceRuntimeToClip } from '../../../services/mediaRuntime/clipBindings';
import { isCodecProviderPlan, selectRuntimeFrameProviderPlan } from '../../../services/mediaRuntime/providerSelection';

interface NestedCodecMediaFile {
  id: string;
  file?: File;
  videoCodecId?: string;
  absolutePath?: string;
}

/** True when only a codec provider can decode this media (HAP, ProRes, HEVC, MXF), never an HTML video element. */
export function isCodecProviderMedia(mediaFile: Pick<NestedCodecMediaFile, 'videoCodecId'>): boolean {
  return isCodecProviderPlan(selectRuntimeFrameProviderPlan({
    videoCodecId: mediaFile.videoCodecId,
    turboResEnabled: flags.turboResProRes,
  }));
}

/**
 * Nested clips are restored with a data-only source. A top-level clip gets its media runtime when it
 * is added (addClipAction); a nested one never did, so a nested HAP or ProRes clip was not
 * provider-backed: no decoder started and the preview drew its lazy HTML element, which cannot
 * decode the codec (black). Bind the runtime here, as at the top level. Media an HTML element can
 * play keeps the data-only source and its lazy element.
 */
export function bindNestedCodecProviderSource(
  clipId: string,
  source: TimelineClip['source'],
  mediaFile: NestedCodecMediaFile,
): TimelineClip['source'] {
  if (source?.type !== 'video' || !mediaFile.file || !isCodecProviderMedia(mediaFile)) return source;
  return bindSourceRuntimeToClip({
    clipId,
    source,
    file: mediaFile.file,
    mediaFileId: mediaFile.id,
    filePath: mediaFile.absolutePath,
  });
}
