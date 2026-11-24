import { providerHasTargetFrame, sameProviderSeekFrame } from './videoSyncFrameSelection';
import { scrubSettleState } from '../scrubSettleState';
import {
  videoSyncProviderHasFrame,
  type VideoSyncFrameProviderPolicyTarget,
} from './videoSyncWebCodecsPolicy';

/**
 * While a settle is pending the layer builder presents the clip's scrub session
 * (it holds the frame where a drag was released). Paused frame steps and seeks
 * only move the paused playback provider, so the settle must end as soon as
 * that provider shows the target frame, the playhead has moved to another frame
 * (the scrub picture is then stale), or the settle deadline passed. Otherwise
 * the preview keeps the release frame, or black when the scrub session has no
 * provider, until playback starts.
 */
export function shouldResolvePausedSettlePolicy(
  clipId: string,
  provider: VideoSyncFrameProviderPolicyTarget | null | undefined,
  targetTime: number,
  now: number = performance.now()
): boolean {
  const settle = scrubSettleState.get(clipId);
  if (!settle) {
    return false;
  }
  if (now >= settle.deadlineAt) {
    return true;
  }
  if (!provider || !sameProviderSeekFrame(provider, settle.targetTime, targetTime)) {
    return true;
  }
  return (
    videoSyncProviderHasFrame(provider) &&
    !(provider.isDecodePending?.() ?? false) &&
    providerHasTargetFrame(provider, targetTime)
  );
}
