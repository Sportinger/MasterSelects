import { expect, it } from 'vitest';
import { NARROW_CLIP_PX, narrowClipFadeHandleSize } from '../../src/components/timeline/utils/timelineNarrowClip';

it('keeps full fade handles on wide clips and corner-sized ones on narrow clips', () => {
  expect(narrowClipFadeHandleSize(NARROW_CLIP_PX, 12)).toBe(12);
  expect(narrowClipFadeHandleSize(50, 12)).toBe(6);
  expect(narrowClipFadeHandleSize(20, 12)).toBe(5);
});
