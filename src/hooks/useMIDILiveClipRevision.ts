import { useEffect, useState } from 'react';
import { getMIDILiveClipRevision, subscribeMIDILiveValues } from '../services/midi/midiLiveValues';

/** Panels follow live MIDI values about ten times per second; the preview follows every frame. */
const MIDI_LIVE_PANEL_REFRESH_MS = 100;

/**
 * Re-renders the caller when live MIDI values of this clip change (midiLiveValues.ts), at most
 * once per `minIntervalMs`. The interpolated values the caller reads then include them. A null
 * clip id subscribes to nothing.
 */
export function useMIDILiveClipRevision(clipId: string | null | undefined, minIntervalMs = MIDI_LIVE_PANEL_REFRESH_MS): number {
  const [revision, setRevision] = useState(() => (clipId ? getMIDILiveClipRevision(clipId) : 0));

  useEffect(() => {
    if (!clipId) return undefined;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let lastSync = 0;
    const sync = () => {
      timer = null;
      lastSync = performance.now();
      setRevision(getMIDILiveClipRevision(clipId));
    };
    sync();
    const unsubscribe = subscribeMIDILiveValues(() => {
      if (timer !== null) return;
      timer = setTimeout(sync, Math.max(0, lastSync + minIntervalMs - performance.now()));
    });
    return () => {
      unsubscribe();
      if (timer !== null) clearTimeout(timer);
    };
  }, [clipId, minIntervalMs]);

  return clipId ? revision : 0;
}
