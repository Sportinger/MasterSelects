import { useMemo, useSyncExternalStore } from 'react';
import type { TimelineClip } from '../../types/timeline';
import { useMediaStore } from '../../stores/mediaStore';
import { getSourceLoudnessChanges, subscribeSourceLoudness } from '../../services/audio/sourceLoudness';
import { adjustmentLayerExportNotes } from '../../services/motionDesign/adjustment/adjustmentLayerExportNotes';
import { audioDrivenExportNotes } from '../../services/parameterSources/audioDrivenExport';

/** What clips export without, for the desktop panel and the phone sheets; follows loudness analyses and relinks. */
export function useExportLayerNotes(clips: readonly TimelineClip[]) {
  const files = useMediaStore(state => state.files);
  const loudness = useSyncExternalStore(subscribeSourceLoudness, getSourceLoudnessChanges, getSourceLoudnessChanges);
  return useMemo(() => {
    void files; void loudness;
    return [...adjustmentLayerExportNotes(clips), ...audioDrivenExportNotes(clips)];
  }, [clips, files, loudness]);
}
