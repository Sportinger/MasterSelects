// Projector switch and light settings of a video track (see services/projectorTrack).
import type { TimelineTrack } from '../../../types';
import { DEFAULT_TRACK_PROJECTOR } from '../../../types/trackProjector';
import type { SliceCreator, TrackActions } from '../types';

export const createTrackProjectorActions: SliceCreator<Pick<TrackActions, 'setTrackProjector'>> = (set, get) => ({
  setTrackProjector: (id, patch) => {
    const { tracks, clips, invalidateCache } = get();
    const track = tracks.find(t => t.id === id);
    if (track?.type !== 'video') return;
    const { projector: current, ...plain } = track;
    let next: TimelineTrack = plain;
    if (patch) {
      // A track that already holds Projector clips starts with their look.
      const used = current ? undefined : clips.filter(clip => clip.trackId === id)
        .flatMap(clip => clip.effects ?? []).find(effect => effect.type === 'projector-light')?.params;
      const projector = { ...(current ?? DEFAULT_TRACK_PROJECTOR) };
      for (const key of ['lumens', 'gauze', 'exposure', 'contrast'] as const) {
        const value = used?.[key];
        if (typeof value === 'number' && Number.isFinite(value)) projector[key] = value;
      }
      next = { ...plain, projector: { ...projector, ...patch } };
    }
    set({ tracks: tracks.map(t => t.id === id ? next : t) });
    invalidateCache();
  },
});
