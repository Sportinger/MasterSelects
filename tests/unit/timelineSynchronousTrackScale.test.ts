import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TimelineTrack } from '../../src/types/timeline';
import { useTimelineSectionLayout } from '../../src/components/timeline/hooks/useTimelineSectionLayout';
import { useSynchronousTrackScale } from '../../src/components/timeline/hooks/useSynchronousTrackScale';

function useLayoutForTest(section: 'video' | 'audio' | null, video: number, audio: number, ratio: number | null) {
  return useTimelineSectionLayout({
    timelineViewTracks: [
      { id: 'v', type: 'video', height: video },
      { id: 'a', type: 'audio', height: audio },
      { id: 'b', type: 'audio', height: audio },
    ] as TimelineTrack[],
    trackFocusMode: 'balanced', activeTrackScaleSection: section, timelineSplitRatio: ratio,
    splitDragVideoHeight: null, splitViewportHeight: 402, videoViewportHeight: 160, audioViewportHeight: 240,
    audioDisplayMode: 'compact', audioFocusMode: false, clipDragNewTrackType: null,
    keyframeLayoutInputs: null, getRenderedTrackBaseHeight: track => track.height,
    getExpandedTrackHeight: (_, height) => height, isTrackExpandedForRender: () => false,
  });
}

describe('synchronous timeline track scaling', () => {
  it('moves the divider with the complete video stack while room remains', () => {
    const { result } = renderHook(() => useLayoutForTest('video', 260, 50, null));
    expect(result.current.videoSectionHeight).toBe(260);
  });

  it('keeps the other section touchable when the scaled stack exceeds the viewport', () => {
    const { result } = renderHook(() => useLayoutForTest('video', 600, 50, null));
    expect(result.current.videoSectionHeight).toBe(368);
  });

  it('does not reserve extra space above a single short video track before scaling audio', () => {
    const { result, rerender } = renderHook(
      (ratio: number | null) => useLayoutForTest(ratio === null ? null : 'audio', 40, 260, ratio),
      { initialProps: null as number | null },
    );
    const initialHeight = result.current.videoSectionHeight;
    rerender(initialHeight / 400);
    expect(result.current.videoSectionHeight).toBe(initialHeight);
  });

  it('keeps the divider at the chosen split when audio shrinks, overflows and settles', () => {
    const { result, rerender } = renderHook(
      ({ audio, active }) => useLayoutForTest(active ? 'audio' : null, 320, audio, 0.4),
      { initialProps: { audio: 120, active: false } },
    );
    for (const [audio, active] of [[40, true], [260, true], [260, false]] as const) {
      rerender({ audio, active });
      expect(result.current.videoSectionHeight).toBe(160);
      expect(result.current.audioSectionHeight).toBe(240);
    }
  });
});

it('captures the automatic divider before the first audio resize only', () => {
  const setTimelineSplitRatio = vi.fn();
  const { result, rerender } = renderHook((ratio: number | null) => useSynchronousTrackScale({
    activeTrackScaleSection: null,
    setActiveTrackScaleSection: vi.fn(),
    trackFocusMode: 'balanced',
    timelineSplitRatio: ratio,
    setTimelineSplitRatio,
    audioSectionHeight: 240,
    videoSectionHeight: 160,
  }), { initialProps: null as number | null });
  act(() => result.current.handleSynchronousTrackScaleStep('audio'));
  expect(setTimelineSplitRatio).toHaveBeenCalledWith(0.4);
  rerender(0.4);
  act(() => result.current.handleSynchronousTrackScaleStep('audio'));
  expect(setTimelineSplitRatio).toHaveBeenCalledTimes(1);
});
