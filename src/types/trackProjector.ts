/** A video track that is a projector: its clips form one picture that lights models with baked light paths. */
export interface TrackProjectorSettings {
  /** Projector brightness in lumens. */
  lumens: number;
  /** Share of the picture a veil at the glass holds, 0 to 1. */
  gauze: number;
  /** Soft room light while a clip plays, 0 to 2. */
  roomLight: number;
  /** Soft room light where the track has no clip, 0 to 2. */
  gapLight: number;
  exposure: number;
  contrast: number;
}

export const DEFAULT_TRACK_PROJECTOR: TrackProjectorSettings = {
  lumens: 12000, gauze: 0.15, roomLight: 0, gapLight: 0.5, exposure: -2.2, contrast: 1.3,
};
