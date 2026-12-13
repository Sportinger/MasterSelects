import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type { TimelineTrackFocusMode } from '../../../stores/timeline/types';
import type { TrackSectionKind } from '../utils/timelineHostTypes';

interface TrackScaleProps {
  activeTrackScaleSection: TrackSectionKind | null;
  setActiveTrackScaleSection: (section: TrackSectionKind | null) => void;
  trackFocusMode: TimelineTrackFocusMode;
  timelineSplitRatio: number | null;
  setTimelineSplitRatio: (ratio: number) => void;
  audioSectionHeight: number;
  videoSectionHeight: number;
}

export function useSynchronousTrackScale({
  activeTrackScaleSection,
  setActiveTrackScaleSection,
  trackFocusMode,
  timelineSplitRatio,
  setTimelineSplitRatio,
  audioSectionHeight,
  videoSectionHeight,
}: TrackScaleProps) {
  const trackScaleReleaseTimerRef = useRef<number | null>(null);

  const clearTrackScaleReleaseTimer = useCallback(() => {
    if (trackScaleReleaseTimerRef.current === null) return;
    window.clearTimeout(trackScaleReleaseTimerRef.current);
    trackScaleReleaseTimerRef.current = null;
  }, []);

  const automaticSplitRatio = useRef<number | null>(null);
  const handleSynchronousTrackScaleStart = useCallback((sectionKind: 'video' | 'audio') => {
    clearTrackScaleReleaseTimer();
    // Audio grows down from the divider. Capture the automatic split before
    // the first height change, and leave an existing manual ratio untouched.
    if (sectionKind === 'audio' && automaticSplitRatio.current !== null) {
      setTimelineSplitRatio(automaticSplitRatio.current);
    }
    setActiveTrackScaleSection(sectionKind);
  }, [clearTrackScaleReleaseTimer, setActiveTrackScaleSection, setTimelineSplitRatio]);

  const handleSynchronousTrackScaleEnd = useCallback(() => {
    clearTrackScaleReleaseTimer();
    setActiveTrackScaleSection(null);
  }, [clearTrackScaleReleaseTimer, setActiveTrackScaleSection]);

  const handleSynchronousTrackScaleStep = useCallback((sectionKind: 'video' | 'audio') => {
    handleSynchronousTrackScaleStart(sectionKind);
    trackScaleReleaseTimerRef.current = window.setTimeout(() => {
      trackScaleReleaseTimerRef.current = null;
      setActiveTrackScaleSection(null);
    }, 140);
  }, [handleSynchronousTrackScaleStart, setActiveTrackScaleSection]);

  useEffect(() => () => clearTrackScaleReleaseTimer(), [clearTrackScaleReleaseTimer]);

  useLayoutEffect(() => {
    const total = videoSectionHeight + audioSectionHeight;
    automaticSplitRatio.current = trackFocusMode === 'balanced' && timelineSplitRatio === null && total > 0
      ? videoSectionHeight / total
      : null;
  }, [audioSectionHeight, timelineSplitRatio, trackFocusMode, videoSectionHeight]);

  useEffect(() => {
    if (activeTrackScaleSection !== 'video' || trackFocusMode !== 'balanced') return;
    const availableHeight = videoSectionHeight + audioSectionHeight;
    if (availableHeight <= 0) return;
    const nextRatio = videoSectionHeight / availableHeight;
    if (timelineSplitRatio !== null && Math.abs(timelineSplitRatio - nextRatio) < 0.0005) return;
    setTimelineSplitRatio(nextRatio);
  }, [
    activeTrackScaleSection,
    audioSectionHeight,
    setTimelineSplitRatio,
    timelineSplitRatio,
    trackFocusMode,
    videoSectionHeight,
  ]);

  return {
    handleSynchronousTrackScaleStart,
    handleSynchronousTrackScaleStep,
    handleSynchronousTrackScaleEnd,
  };
}
