import { expect, it } from 'vitest';
import { TIMELINE_VIEW_FIELDS, restoredTrackFocus } from '../../src/services/project/repository/transaction/timelineViewFields';

it('saves the split, the section scroll and the camera view per composition', () => {
  expect(TIMELINE_VIEW_FIELDS).toEqual(expect.arrayContaining(['playheadPosition', 'zoom', 'scrollX', 'timelineSplitRatio', 'videoScrollY', 'audioScrollY']));
});

it('restores the divider focus only from a known mode', () => {
  expect(restoredTrackFocus('audio')).toEqual({ trackFocusMode: 'audio', audioFocusMode: true });
  expect(restoredTrackFocus('video')).toEqual({ trackFocusMode: 'video', audioFocusMode: false });
  expect(restoredTrackFocus('sideways')).toBeNull();
  expect(restoredTrackFocus(undefined)).toBeNull();
});
