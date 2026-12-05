import { useEffect } from 'react';
import { useLivePitchStore } from '../stores/livePitchStore';

/**
 * Registers saved Live Notes analyses as virtual MIDI devices at start-up, so
 * MIDI settings list them before the Live Notes panel is opened. The runtime
 * (worker, audio graph) loads only when analyses exist.
 */
export function useLivePitchRuntime(): void {
  const hasAnalyses = useLivePitchStore((state) => state.analyses.length > 0);
  useEffect(() => {
    if (!hasAnalyses) return;
    void import('../services/livePitch/livePitchManager').then(({ livePitchManager }) => livePitchManager.init());
  }, [hasAnalyses]);
}
