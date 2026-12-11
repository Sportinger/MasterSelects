import { getEffectDisplayName } from '../../../effects';
import { t } from '../../../i18n';
import type { AdjustmentEffectUnavailableCode } from './adjustmentEffectClassification';

/** What a classification or a bypassed effect knows about why an effect stays off an adjustment layer. */
export interface AdjustmentReasonSource {
  readonly effectType: string;
  readonly unavailableCode?: AdjustmentEffectUnavailableCode;
  readonly reason?: string;
}

/**
 * The reason, shown in the interface language. `reason` itself stays English: logs and tool results use it.
 * Reasons without a code (a duplicate effect id, a thrown error) carry their own values and are shown as they are.
 */
export function adjustmentReasonText(source: AdjustmentReasonSource): string {
  const name = getEffectDisplayName({ name: source.effectType, type: source.effectType });
  switch (source.unavailableCode) {
    case 'unknown-effect':
      return t('{name} cannot run on an adjustment layer: it is not an effect of this editor version.', { name });
    case 'audio-effect':
      return t('{name} cannot run on an adjustment layer: it is an audio effect, and an adjustment layer only processes the picture.', { name });
    case 'source-history':
      return t('{name} cannot run on an adjustment layer: it samples earlier frames of the clip\'s own source video, and an adjustment layer has no source video (only the composite below it).', { name });
    case 'tracked-source':
      return t('{name} cannot run on an adjustment layer: it follows landmarks tracked in the clip\'s own video, and an adjustment layer has no tracked video of its own.', { name });
    case 'scene-only':
      return t('{name} cannot run on an adjustment layer: it draws into the 3D scene of a 3D or splat layer and leaves the picture unchanged, so on an adjustment layer it would do nothing.', { name });
    case 'source-artifact':
      return t('{name} cannot run on an adjustment layer: it extends the clip\'s own source image with a generated fill, and an adjustment layer has no source image.', { name });
    default:
      return source.reason ?? '';
  }
}
