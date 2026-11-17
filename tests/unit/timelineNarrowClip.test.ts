import { expect, it } from 'vitest';
import { NARROW_CLIP_PX, narrowClipFadeHandleSize, narrowClipTrimHandleWidth } from '../../src/components/timeline/utils/timelineNarrowClip';

it('keeps full handles on wide clips and leaves narrow clips to moving', () => {
  expect(narrowClipFadeHandleSize(NARROW_CLIP_PX, 12)).toBe(12);
  expect(narrowClipFadeHandleSize(50, 12)).toBe(0);
  expect(narrowClipTrimHandleWidth(NARROW_CLIP_PX, 8)).toBe(8);
  expect(narrowClipTrimHandleWidth(50, 8)).toBe(4);
  expect(narrowClipTrimHandleWidth(20, 8)).toBe(3);
});
