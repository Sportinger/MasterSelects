// Post-fader audio of one timeline track as a MediaStreamTrack, for analysis
// consumers such as Live Notes. Mirrors masterTap: a tap is a
// MediaStreamAudioDestinationNode in the shared routing context that every
// route currently bound to the track feeds from its meter node (after volume,
// FX, EQ and pan). The audible path is untouched.
//
// Routes learn their track through AudioRoute.tapTrackId (node routes from
// their key, media routes from AudioSyncHandler's per-frame binding);
// reconnectAudioRoute re-attaches them after every graph rebuild.

import type { AudioRoute } from './routeGraphTypes';

interface TrackTapRouteSource {
  ensureContext(): AudioContext;
  forEachRoute(visit: (route: AudioRoute) => void): void;
}

interface ActiveTrackTap {
  context: AudioContext;
  node: MediaStreamAudioDestinationNode;
  refCount: number;
}

const activeTaps = new Map<string, ActiveTrackTap>();
let routeSource: TrackTapRouteSource | null = null;

export function setTrackTapRouteSource(source: TrackTapRouteSource): void {
  routeSource = source;
}

function tapFor(route: AudioRoute): ActiveTrackTap | null {
  if (!route.tapTrackId) return null;
  const tap = activeTaps.get(route.tapTrackId);
  return tap && tap.context === route.analyserNode.context ? tap : null;
}

/** Feed the route's tap if its track has one (after a (re)connect of the route). */
export function attachRouteToTrackTap(route: AudioRoute): void {
  const tap = tapFor(route);
  if (!tap || !route.isConnected) return;
  route.analyserNode.connect(tap.node);
}

function detachRouteFromTrackTap(route: AudioRoute): void {
  const tap = tapFor(route);
  if (!tap) return;
  try {
    route.analyserNode.disconnect(tap.node);
  } catch {
    // Not connected (route rebuilt or never attached).
  }
}

/** Bind a route to a track (or none); moves its tap connection when the track changes. */
export function bindRouteToTrack(route: AudioRoute, trackId: string | undefined): void {
  if (route.tapTrackId === trackId) return;
  detachRouteFromTrackTap(route);
  route.tapTrackId = trackId;
  attachRouteToTrackTap(route);
}

export function hasTrackTap(trackId: string): boolean {
  return activeTaps.has(trackId);
}

export function acquireTrackTapTrack(trackId: string): { track: MediaStreamTrack; release(): void } | null {
  if (!routeSource) return null;
  const context = routeSource.ensureContext();
  let tap = activeTaps.get(trackId);
  if (tap && tap.context !== context) {
    tap.node.stream.getTracks().forEach((track) => track.stop());
    activeTaps.delete(trackId);
    tap = undefined;
  }
  if (!tap) {
    const created: ActiveTrackTap = { context, node: context.createMediaStreamDestination(), refCount: 0 };
    activeTaps.set(trackId, created);
    routeSource.forEachRoute((route) => {
      if (route.tapTrackId === trackId) attachRouteToTrackTap(route);
    });
    tap = created;
  }
  const active = tap;
  const track = active.node.stream.getAudioTracks()[0];
  if (!track) {
    activeTaps.delete(trackId);
    throw new Error('Track audio tap did not expose an audio track.');
  }
  active.refCount += 1;
  let released = false;
  return {
    track,
    release: () => {
      if (released) return;
      released = true;
      if (activeTaps.get(trackId) !== active) return;
      active.refCount -= 1;
      if (active.refCount > 0) return;
      routeSource?.forEachRoute((route) => {
        if (route.tapTrackId === trackId) detachRouteFromTrackTap(route);
      });
      active.node.stream.getTracks().forEach((t) => t.stop());
      activeTaps.delete(trackId);
    },
  };
}

/** Test-only: forget all taps and the route source. */
export function resetTrackTapsForTest(): void {
  activeTaps.clear();
  routeSource = null;
}
