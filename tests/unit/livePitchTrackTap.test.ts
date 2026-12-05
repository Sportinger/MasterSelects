import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  acquireTrackTapTrack,
  attachRouteToTrackTap,
  bindRouteToTrack,
  hasTrackTap,
  resetTrackTapsForTest,
  setTrackTapRouteSource,
} from '../../src/services/audio/routing/trackTap';
import type { AudioRoute } from '../../src/services/audio/routing/routeGraphTypes';

function createContext() {
  return {
    createMediaStreamDestination: vi.fn(() => {
      const track = { stop: vi.fn() };
      return { stream: { getAudioTracks: () => [track], getTracks: () => [track] }, track };
    }),
  } as unknown as AudioContext;
}

function createRoute(context: AudioContext, trackId?: string): AudioRoute {
  return {
    analyserNode: { context, connect: vi.fn(), disconnect: vi.fn() },
    isConnected: true,
    tapTrackId: trackId,
  } as unknown as AudioRoute;
}

describe('track analysis tap', () => {
  let context: AudioContext;
  let routes: AudioRoute[];

  beforeEach(() => {
    resetTrackTapsForTest();
    context = createContext();
    routes = [];
    setTrackTapRouteSource({ ensureContext: () => context, forEachRoute: (visit) => routes.forEach(visit) });
  });

  it('feeds the post-fader meter node of every route bound to the track', () => {
    const a = createRoute(context, 'track-a');
    const b = createRoute(context, 'track-b');
    routes.push(a, b);
    const tap = acquireTrackTapTrack('track-a')!;
    expect(tap.track).toBeTruthy();
    expect(a.analyserNode.connect).toHaveBeenCalledTimes(1);
    expect(b.analyserNode.connect).not.toHaveBeenCalled();
    // A rebuilt route re-attaches; a route moving to another track detaches.
    attachRouteToTrackTap(a);
    expect(a.analyserNode.connect).toHaveBeenCalledTimes(2);
    bindRouteToTrack(a, 'track-b');
    expect(a.analyserNode.disconnect).toHaveBeenCalledTimes(1);
    bindRouteToTrack(b, 'track-a');
    expect(b.analyserNode.connect).toHaveBeenCalledTimes(1);
  });

  it('shares one tap per track and stops it after the last release', () => {
    routes.push(createRoute(context, 'track-a'));
    const first = acquireTrackTapTrack('track-a')!;
    const second = acquireTrackTapTrack('track-a')!;
    expect(first.track).toBe(second.track);
    first.release();
    expect(hasTrackTap('track-a')).toBe(true);
    second.release();
    expect(hasTrackTap('track-a')).toBe(false);
    expect((first.track.stop as ReturnType<typeof vi.fn>)).toHaveBeenCalled();
  });
});
