import { afterEach, describe, expect, it } from 'vitest';

import { flags } from '../../src/engine/featureFlags';
import { mediaRuntimeRegistry } from '../../src/services/mediaRuntime/registry';
import { shouldMonitorHtmlVideoHealth } from '../../src/services/playbackHealth/visibleClips';

function runtimeBackedClip(videoCodecId: string) {
  const runtime = mediaRuntimeRegistry.retainRuntime(
    { kind: 'video', mediaFileId: `media-${videoCodecId}`, file: new File(['x'], `${videoCodecId}.mov`) },
    `clip-${videoCodecId}`,
  )!;
  runtime.updateMetadata({ videoCodecId });
  return {
    id: `clip-${videoCodecId}`,
    trackId: 'track-v1',
    source: {
      videoElement: document.createElement('video'),
      runtimeSourceId: runtime.sourceId,
      runtimeSessionKey: `interactive:clip-${videoCodecId}`,
    },
  };
}

describe('shouldMonitorHtmlVideoHealth', () => {
  const turboResDefault = flags.turboResProRes;

  afterEach(() => {
    flags.turboResProRes = turboResDefault;
    mediaRuntimeRegistry.clear();
  });

  it('does not treat the undecodable element of a ProRes provider clip as stalled', () => {
    // Regression: paused ProRes steps logged READYSTATE_DROP/FRAME_STALL for the
    // <video> element although TurboRes owns the picture.
    flags.turboResProRes = true;
    expect(shouldMonitorHtmlVideoHealth(runtimeBackedClip('apch'))).toBe(false);
    expect(shouldMonitorHtmlVideoHealth(runtimeBackedClip('Hap1'))).toBe(false);
  });

  it('keeps monitoring element-presented clips', () => {
    expect(shouldMonitorHtmlVideoHealth(runtimeBackedClip('avc1'))).toBe(true);
    flags.turboResProRes = false;
    expect(shouldMonitorHtmlVideoHealth(runtimeBackedClip('apcn'))).toBe(true);
    expect(shouldMonitorHtmlVideoHealth({
      id: 'clip-full-webcodecs',
      source: { videoElement: document.createElement('video'), webCodecsPlayer: { isFullMode: () => true } },
    })).toBe(false);
  });
});
