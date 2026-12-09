import type { TimelineClip } from '../../types/timeline';
import { Logger } from '../logger';

const log = Logger.create('LayerBuilderNestedLayers');

/** The clip a nested track shows at a composition time. */
export function findActiveNestedClip(clips: readonly TimelineClip[], trackId: string, clipTime: number): TimelineClip | undefined {
  const active = clips.find(nc => nc.trackId === trackId && clipTime >= nc.startTime && clipTime < nc.startTime + nc.duration);
  if (active) return active;
  const clipsOnTrack = clips.filter(nc => nc.trackId === trackId);
  if (clipsOnTrack.length > 0) {
    log.debug('No active clip on track at time', {
      trackId,
      clipTime,
      clipsOnTrack: clipsOnTrack.map(nc => ({ name: nc.name, startTime: nc.startTime, endTime: nc.startTime + nc.duration })),
    });
  }
  return undefined;
}
