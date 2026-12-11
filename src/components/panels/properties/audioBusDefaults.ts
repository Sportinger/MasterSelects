import type { MasterAudioState } from '../../../types';

export const DEFAULT_MASTER_AUDIO_STATE: MasterAudioState = {
  volumeDb: 0,
  limiterEnabled: false,
  truePeakCeilingDb: -1,
  // No loudness target until one is set: the export then applies none, so the panels must not show one (A2).
  effectStack: [],
};
